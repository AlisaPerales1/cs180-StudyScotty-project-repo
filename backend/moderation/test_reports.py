from datetime import timedelta
from unittest.mock import patch

from django.contrib.auth import get_user_model
from django.db.models.deletion import ProtectedError
from django.utils import timezone
from rest_framework.test import APIClient
from rest_framework_simplejwt.tokens import RefreshToken

from common.testing import DomainTestCase
from study_sessions.models import RSVP
from .models import AbuseReport, AccountModerationAction
from .services import account_state


class ReportFlowTests(DomainTestCase):
    @classmethod
    def setUpTestData(cls):
        super().setUpTestData()
        cls.admin = get_user_model().objects.create_user(username="moderator", is_staff=True)

    def setUp(self):
        self.client = APIClient()
        self.client.force_authenticate(self.member)

    def submit(self, target_type="user", target_id=None, **extra):
        return self.client.post("/api/v1/moderation/reports/", {
            "target_type": target_type,
            "target_id": target_id or (self.user.pk if target_type == "user" else self.session.pk),
            "reason": "Harassment", "details": "Context", **extra,
        }, format="json")

    def review(self, report, action="dismiss", **extra):
        return self.client.post(f"/api/v1/moderation/reports/{report.pk}/review/", {
            "action": action, "note": "Reviewed the evidence", **extra,
        }, format="json")

    def report(self, session=False):
        return AbuseReport.objects.create(reporter=self.member, reason="Spam", **(
            {"session": self.session} if session else {"target_user": self.user}
        ))

    def test_submission_persists_real_reporter_and_both_targets(self):
        self.client.force_authenticate(None)
        self.client.credentials(HTTP_AUTHORIZATION=f"Bearer {RefreshToken.for_user(self.member).access_token}")
        for kind in ["user", "session"]:
            response = self.submit(kind)
            self.assertEqual(response.status_code, 201, response.data)
            stored = AbuseReport.objects.get(pk=response.data["id"])
            self.assertEqual(stored.reporter, self.member)
            self.assertEqual(stored.status, "pending")
        self.assertEqual(self.submit(reporter_id=self.admin.pk).status_code, 400)
        self.assertEqual(AbuseReport.objects.count(), 2)

    def test_invalid_submissions_do_not_write(self):
        for changes in [
            {"target_id": self.member.pk}, {"target_id": 999999}, {"target_type": "spot"},
            {"reason": " "}, {"reason": "a" * 101}, {"reason": 23}, {"details": "a" * 2001},
            {"status": "reviewed"}, {"reviewed_by": self.admin.pk},
        ]:
            with self.subTest(changes=changes):
                self.assertEqual(self.submit(**changes).status_code, 400)
        self.session.status = "cancelled"
        self.session.save()
        self.assertEqual(self.submit("session").status_code, 400)
        self.assertFalse(AbuseReport.objects.exists())

    def test_private_reports_and_directory_require_unrestricted_staff(self):
        report = self.report()
        for actor, expected in [(None, 401), (self.member, 403)]:
            self.client.force_authenticate(actor)
            for path in ["reports/", f"reports/{report.pk}/", "users/"]:
                self.assertEqual(self.client.get(f"/api/v1/moderation/{path}").status_code, expected)
                self.assertEqual(self.client.head(f"/api/v1/moderation/{path}").status_code, expected)
            self.assertEqual(self.review(report).status_code, expected)
        self.client.force_authenticate(None)
        self.assertEqual(self.submit().status_code, 401)
        self.client.force_authenticate(self.admin)
        get_user_model().objects.filter(pk=self.admin.pk).update(is_staff=False)
        self.assertEqual(self.review(report).status_code, 403)
        get_user_model().objects.filter(pk=self.admin.pk).update(is_staff=True, is_active=False)
        self.assertEqual(self.review(report).status_code, 403)
        get_user_model().objects.filter(pk=self.admin.pk).update(is_active=True)
        AccountModerationAction.objects.create(user=self.admin, performed_by=self.user, action="ban", reason="Test")
        self.assertEqual(self.review(report).status_code, 403)

    def test_target_lookup_uses_real_records_without_exposing_email(self):
        result = self.client.get("/api/v1/moderation/report-targets/users/?search=host")
        self.assertEqual(result.data["results"], [{"id": self.user.pk, "username": self.user.username}])
        result = self.client.get("/api/v1/moderation/report-targets/users/?search=member")
        self.assertEqual(result.data["count"], 0)
        result = self.client.get("/api/v1/moderation/report-targets/sessions/")
        self.assertEqual(result.data["results"][0]["id"], self.session.pk)
        self.assertEqual(result.data["results"][0]["host_username"], self.user.username)

    def test_staff_filters_pagination_and_counts(self):
        self.report(session=True)
        AbuseReport.objects.bulk_create([
            AbuseReport(reporter=self.member, target_user=self.user, reason="Spam") for _ in range(21)
        ])
        self.client.force_authenticate(self.admin)
        first = self.client.get("/api/v1/moderation/reports/?target_type=user&status=pending")
        self.assertEqual(first.data["count"], 21)
        self.assertEqual(len(first.data["results"]), 20)
        second = self.client.get("/api/v1/moderation/reports/?target_type=user&status=pending&page=2")
        self.assertEqual(len(second.data["results"]), 1)
        self.assertNotEqual(first.data["results"][0]["id"], second.data["results"][0]["id"])
        accounts = self.client.get("/api/v1/moderation/users/").data["results"]
        by_id = {entry["user_id"]: entry for entry in accounts}
        self.assertEqual(by_id[self.member.pk]["submitted_count"], 22)
        self.assertEqual(by_id[self.user.pk]["received_count"], 21)
        for query in ["status=bogus", "target_type=spot"]:
            self.assertEqual(self.client.get(f"/api/v1/moderation/reports/?{query}").status_code, 400)

    def test_user_review_links_audit_and_blocks_existing_credentials(self):
        self.client.force_authenticate(self.admin)
        expiry = (timezone.now() + timedelta(hours=24)).isoformat()
        for action in ["suspend", "ban"]:
            report = self.report()
            response = self.review(report, action, **({"ends_at": expiry} if action == "suspend" else {}))
            self.assertEqual(response.status_code, 200, response.data)
            audit = AccountModerationAction.objects.get(source_report=report)
            self.assertEqual(response.data["account_action_id"], audit.pk)
            self.assertEqual(audit.user, self.user)
            self.assertEqual(audit.performed_by, self.admin)
            self.assertEqual(account_state(self.user)[0], "suspended" if action == "suspend" else "banned")
        self.client.force_authenticate(self.user)
        self.assertEqual(self.client.get("/api/v1/accounts/me/").status_code, 403)
        self.client.force_authenticate(self.admin)
        self.assertEqual(self.client.post(f"/api/v1/moderation/users/{self.user.pk}/restore/", {}, format="json").status_code, 200)
        self.assertEqual(account_state(self.user)[0], "active")

    def test_resolve_and_dismiss_record_decision_and_reject_repeat(self):
        self.client.force_authenticate(self.admin)
        for action in ["resolve", "dismiss"]:
            report = self.report()
            response = self.review(report, action)
            self.assertEqual(response.status_code, 200)
            report.refresh_from_db()
            self.assertEqual(report.reviewed_by, self.admin)
            self.assertIsNotNone(report.reviewed_at)
            self.assertEqual(report.review_note, "Reviewed the evidence")
            self.assertEqual(report.status, "dismissed" if action == "dismiss" else "reviewed")
            self.assertEqual(self.review(report, "ban").status_code, 409)
        self.assertFalse(AccountModerationAction.objects.exists())

    def test_session_cancellation_preserves_reports_and_rsvps(self):
        report, other = self.report(session=True), self.report(session=True)
        RSVP.objects.create(session=self.session, user=self.member)
        self.client.force_authenticate(self.admin)
        result = self.review(report, "cancel_session")
        self.assertEqual(result.status_code, 200, result.data)
        self.session.refresh_from_db()
        other.refresh_from_db()
        self.assertEqual(self.session.status, "cancelled")
        self.assertEqual(result.data["session_status"], "cancelled")
        self.assertEqual(self.session.cancellation_reason, "admin_report")
        self.assertEqual(other.status, "pending")
        self.assertEqual(self.session.rsvps.count(), 1)
        self.assertEqual(self.review(other, "cancel_session").status_code, 409)
        self.assertEqual(self.review(other, "dismiss").status_code, 200)
        with self.assertRaises(ProtectedError):
            self.session.delete()

    def test_invalid_reviews_leave_report_and_account_unchanged(self):
        self.client.force_authenticate(self.admin)
        report = self.report()
        for action, fields in [
            ("cancel_session", {}), ("suspend", {}),
            ("suspend", {"ends_at": (timezone.now() - timedelta(hours=1)).isoformat()}),
            ("ban", {"ends_at": timezone.now().isoformat()}),
            ("dismiss", {"note": " "}), ("ban", {"reporter": self.member.pk}),
        ]:
            with self.subTest(action=action, fields=fields):
                self.assertEqual(self.review(report, action, **fields).status_code, 400)
        staff_report = AbuseReport.objects.create(reporter=self.member, target_user=self.admin, reason="Spam")
        self.assertEqual(self.review(staff_report, "ban").status_code, 403)
        self.assertEqual(self.review(self.report(session=True), "ban").status_code, 400)
        self.assertFalse(AccountModerationAction.objects.exists())
        self.assertFalse(AbuseReport.objects.exclude(status="pending").exists())

    def test_report_save_failure_rolls_back_account_action(self):
        report = self.report()
        self.client.force_authenticate(self.admin)
        with patch.object(AbuseReport, "save", side_effect=RuntimeError("Storage failed")):
            with self.assertRaises(RuntimeError):
                self.review(report, "ban")
        self.assertFalse(AccountModerationAction.objects.exists())
        self.assertEqual(account_state(self.user)[0], "active")
        report.refresh_from_db()
        self.assertEqual(report.status, "pending")

    def test_exactly_one_target_database_constraint(self):
        for targets in [{}, {"session": self.session, "target_user": self.user}]:
            self.assert_database_rejects(lambda: AbuseReport.objects.create(
                reporter=self.member, reason="Spam", **targets,
            ))
        report = self.report()
        self.assert_database_rejects(lambda: AbuseReport.objects.filter(pk=report.pk).update(review_action="invalid"))
