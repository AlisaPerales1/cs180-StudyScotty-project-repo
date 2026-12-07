from datetime import timedelta

from django.contrib.auth import get_user_model
from django.test import TestCase
from django.utils import timezone
from rest_framework.test import APIClient

from accounts.models import Course
from moderation.models import AccountModerationAction, SessionCreationRestriction
from spots.models import Spot
from .models import RSVP, StudySession
from .services import normalize_course_code

LIST_URL = "/api/v1/study-sessions/"


class StudyCirclesTestCase(TestCase):
    @classmethod
    def setUpTestData(cls):
        users = get_user_model().objects
        cls.host = users.create_user(username="host", email="host@ucr.edu")
        cls.member = users.create_user(username="member", email="member@ucr.edu")
        cls.third = users.create_user(username="third", email="third@ucr.edu")
        cls.spot = Spot.objects.create(creator=cls.host, name="Rivera Library", latitude="33.974100", longitude="-117.328200")
        cls.other_spot = Spot.objects.create(creator=cls.host, name="Orbach Science Library", latitude="33.974500", longitude="-117.325600")
        cls.course = Course.objects.create(code="CS 180", name="Software Construction")

    def setUp(self):
        self.client = APIClient()
        self.client.force_authenticate(self.host)

    def as_user(self, user):
        self.client.force_authenticate(user)

    def make_session(self, *, host=None, spot=None, starts_in=timedelta(hours=1), length=timedelta(hours=1),
                     capacity=4, status=StudySession.Status.UPCOMING):
        start = timezone.now() + starts_in
        session = StudySession.objects.create(
            creator=host or self.host, spot=spot or self.spot, course=self.course,
            starts_at=start, ends_at=start + length, capacity=capacity, status=status,
        )
        RSVP.objects.create(session=session, user=session.creator)
        return session

    def payload(self, **changes):
        start = timezone.now() + timedelta(minutes=30)
        data = {
            "spot": self.spot.pk, "course_code": "cs180",
            "starts_at": start.isoformat(), "ends_at": (start + timedelta(hours=1)).isoformat(),
            "capacity": 4,
        }
        data.update(changes)
        return data

    def action(self, session, name):
        return self.client.post(f"{LIST_URL}{session.pk}/{name}/", {}, format="json")


class CourseCodeTests(TestCase):
    def test_normalizes_common_spellings(self):
        for raw, expected in [("cs180", "CS 180"), (" CS  180 ", "CS 180"), ("math009a", "MATH 009A"), ("Cs 10", "CS 10")]:
            with self.subTest(raw=raw):
                self.assertEqual(normalize_course_code(raw), expected)

    def test_rejects_things_that_are_not_course_codes(self):
        for raw in ["", "180", "computer science", "CS", "CS 18000", "C 180"]:
            with self.subTest(raw=raw):
                self.assertIsNone(normalize_course_code(raw))


class CreateSessionTests(StudyCirclesTestCase):
    def test_host_creates_a_session_and_is_going(self):
        response = self.client.post(LIST_URL, self.payload(), format="json")

        self.assertEqual(response.status_code, 201, response.json())
        body = response.json()
        self.assertEqual(body["title"], "CS 180 at Rivera Library")
        self.assertEqual(body["course"], {"code": "CS 180"})
        self.assertEqual(body["spot"], {"id": self.spot.pk, "name": "Rivera Library"})
        self.assertEqual(body["host"], {"username": "host"})
        self.assertEqual(body["status"], "upcoming")
        self.assertEqual(body["going_count"], 1)
        self.assertTrue(body["is_host"])
        self.assertEqual(body["my_rsvp"], "going")
        self.assertEqual(body["attendees"], [{"username": "host"}])
        self.assertEqual(Course.objects.filter(code="CS 180").count(), 1)

    def test_unknown_course_codes_create_the_course(self):
        response = self.client.post(LIST_URL, self.payload(course_code="Math 9a"), format="json")

        self.assertEqual(response.status_code, 201, response.json())
        self.assertTrue(Course.objects.filter(code="MATH 9A").exists())

    def test_starting_now_is_in_progress_immediately(self):
        start = timezone.now() - timedelta(minutes=1)
        response = self.client.post(LIST_URL, self.payload(
            starts_at=start.isoformat(), ends_at=(start + timedelta(hours=1)).isoformat(),
        ), format="json")

        self.assertEqual(response.status_code, 201, response.json())
        self.assertEqual(response.json()["status"], "in_progress")

    def test_validation(self):
        now = timezone.now()
        cases = {
            "spot": {"spot": 9999},
            "course_code": {"course_code": "computer science"},
            "capacity": {"capacity": 1},
            "unknown": {"unknown": True},
        }
        for field, changes in cases.items():
            with self.subTest(field=field):
                response = self.client.post(LIST_URL, self.payload(**changes), format="json")
                self.assertEqual(response.status_code, 400)
                self.assertIn(field, response.json())
        for label, start, length in [
            ("past", now - timedelta(hours=1), timedelta(minutes=30)),
            ("too far ahead", now + timedelta(days=8), timedelta(hours=1)),
        ]:
            with self.subTest(label):
                response = self.client.post(LIST_URL, self.payload(
                    starts_at=start.isoformat(), ends_at=(start + length).isoformat()), format="json")
                self.assertEqual(response.status_code, 400)
                self.assertIn("starts_at", response.json())
        for label, length in [("too short", timedelta(minutes=10)), ("too long", timedelta(hours=2, minutes=1))]:
            with self.subTest(label):
                start = now + timedelta(hours=1)
                response = self.client.post(LIST_URL, self.payload(
                    starts_at=start.isoformat(), ends_at=(start + length).isoformat()), format="json")
                self.assertEqual(response.status_code, 400)
                self.assertIn("ends_at", response.json())
        self.assertFalse(StudySession.objects.exists())

    def test_a_user_can_host_only_one_active_session(self):
        self.make_session()

        response = self.client.post(LIST_URL, self.payload(), format="json")

        self.assertEqual(response.status_code, 409)
        self.assertEqual(StudySession.objects.count(), 1)

    def test_hosting_again_is_allowed_after_the_last_session_ends_or_is_cancelled(self):
        self.make_session(starts_in=-timedelta(hours=2))  # already over
        cancelled = self.make_session()
        cancelled.status = StudySession.Status.CANCELLED
        cancelled.save()

        self.assertEqual(self.client.post(LIST_URL, self.payload(), format="json").status_code, 201)

    def test_joining_other_sessions_does_not_count_toward_the_hosting_limit(self):
        other = self.make_session(host=self.member)
        self.assertEqual(self.action(other, "join").status_code, 200)

        self.assertEqual(self.client.post(LIST_URL, self.payload(), format="json").status_code, 201)

    def test_session_creation_restriction_blocks_hosting(self):
        now = timezone.now()
        SessionCreationRestriction.objects.create(
            user=self.host, reason="Spam", starts_at=now - timedelta(hours=1), ends_at=now + timedelta(days=1),
        )

        self.assertEqual(self.client.post(LIST_URL, self.payload(), format="json").status_code, 403)

    def test_lifted_or_expired_restrictions_do_not_block(self):
        now = timezone.now()
        SessionCreationRestriction.objects.create(
            user=self.host, reason="Old", starts_at=now - timedelta(days=2), ends_at=now - timedelta(days=1),
        )
        SessionCreationRestriction.objects.create(
            user=self.host, reason="Lifted", starts_at=now - timedelta(hours=1), ends_at=now + timedelta(days=1),
            lifted_by=self.third, lifted_at=now,
        )

        self.assertEqual(self.client.post(LIST_URL, self.payload(), format="json").status_code, 201)


class ListSessionTests(StudyCirclesTestCase):
    def test_lists_in_progress_then_upcoming_and_hides_finished_and_cancelled(self):
        upcoming = self.make_session(starts_in=timedelta(hours=3))
        ongoing = self.make_session(host=self.member, starts_in=-timedelta(minutes=30))
        self.make_session(host=self.third, starts_in=-timedelta(hours=3))  # over
        cancelled = self.make_session(host=self.third, starts_in=timedelta(hours=1))
        cancelled.status = StudySession.Status.CANCELLED
        cancelled.save()

        response = self.client.get(LIST_URL)

        self.assertEqual(response.status_code, 200)
        results = response.json()["results"]
        self.assertEqual([item["id"] for item in results], [ongoing.pk, upcoming.pk])
        self.assertEqual([item["status"] for item in results], ["in_progress", "upcoming"])

    def test_statuses_follow_the_clock(self):
        ongoing = self.make_session(starts_in=-timedelta(minutes=30))
        over = self.make_session(host=self.member, starts_in=-timedelta(hours=3))

        self.client.get(LIST_URL)

        ongoing.refresh_from_db()
        over.refresh_from_db()
        self.assertEqual(ongoing.status, "in_progress")
        self.assertEqual(over.status, "completed")

    def test_filters(self):
        ongoing = self.make_session(starts_in=-timedelta(minutes=30))
        upcoming = self.make_session(host=self.member, spot=self.other_spot)
        joined = self.make_session(host=self.third, starts_in=timedelta(hours=2))
        RSVP.objects.create(session=joined, user=self.host)

        def ids(query):
            response = self.client.get(f"{LIST_URL}?{query}")
            self.assertEqual(response.status_code, 200, response.json())
            return [item["id"] for item in response.json()["results"]]

        self.assertEqual(ids("status=in_progress"), [ongoing.pk])
        self.assertEqual(ids("status=upcoming"), [upcoming.pk, joined.pk])
        self.assertEqual(ids(f"spot={self.other_spot.pk}"), [upcoming.pk])
        self.assertEqual(ids("mine=true"), [ongoing.pk, joined.pk])
        for bad in ["status=completed", "spot=abc", "mine=yes"]:
            with self.subTest(bad):
                self.assertEqual(self.client.get(f"{LIST_URL}?{bad}").status_code, 400)

    def test_going_count_and_my_rsvp(self):
        session = self.make_session()
        RSVP.objects.create(session=session, user=self.member)
        RSVP.objects.create(session=session, user=self.third, status=RSVP.Status.CANCELLED)
        self.as_user(self.third)

        item = self.client.get(f"{LIST_URL}?mine=true").json()["results"]
        self.assertEqual(item, [])
        item = self.client.get(LIST_URL).json()["results"][0]
        self.assertEqual(item["going_count"], 2)
        self.assertEqual(item["my_rsvp"], "cancelled")
        self.assertFalse(item["is_host"])

    def test_detail_shows_any_state_with_attendees(self):
        session = self.make_session()
        RSVP.objects.create(session=session, user=self.member)
        session.status = StudySession.Status.CANCELLED
        session.save()

        response = self.client.get(f"{LIST_URL}{session.pk}/")

        self.assertEqual(response.status_code, 200)
        self.assertEqual(response.json()["status"], "cancelled")
        self.assertEqual(response.json()["attendees"], [{"username": "host"}, {"username": "member"}])
        self.assertEqual(self.client.get(f"{LIST_URL}9999/").status_code, 404)

    def test_requires_an_unrestricted_account(self):
        self.assertEqual(APIClient().get(LIST_URL).status_code, 401)
        AccountModerationAction.objects.create(
            user=self.member, performed_by=self.third, action=AccountModerationAction.Action.BAN, reason="Abuse",
        )
        self.as_user(self.member)
        self.assertEqual(self.client.get(LIST_URL).status_code, 403)


class JoinLeaveCancelTests(StudyCirclesTestCase):
    def test_join_is_idempotent_and_can_join_a_session_in_progress(self):
        session = self.make_session(starts_in=-timedelta(minutes=10))
        self.as_user(self.member)

        first = self.action(session, "join")
        second = self.action(session, "join")

        self.assertEqual(first.status_code, 200)
        self.assertEqual(second.json()["going_count"], 2)
        self.assertEqual(second.json()["my_rsvp"], "going")
        self.assertEqual(RSVP.objects.filter(session=session, user=self.member).count(), 1)

    def test_capacity_includes_the_host(self):
        session = self.make_session(capacity=2)
        self.as_user(self.member)
        self.assertEqual(self.action(session, "join").status_code, 200)

        self.as_user(self.third)
        response = self.action(session, "join")

        self.assertEqual(response.status_code, 409)
        self.assertEqual(response.json()["detail"], "This session is full.")

    def test_leave_frees_a_slot_and_rejoining_works(self):
        session = self.make_session(capacity=2)
        self.as_user(self.member)
        self.action(session, "join")

        left = self.action(session, "leave")
        self.assertEqual(left.status_code, 200)
        self.assertEqual(left.json()["my_rsvp"], "cancelled")
        self.assertEqual(left.json()["going_count"], 1)
        self.assertEqual(self.action(session, "leave").status_code, 200)  # idempotent

        self.as_user(self.third)
        self.assertEqual(self.action(session, "join").status_code, 200)
        self.as_user(self.member)
        self.assertEqual(self.action(session, "join").status_code, 409)  # full again

    def test_host_cannot_leave(self):
        session = self.make_session()

        self.assertEqual(self.action(session, "leave").status_code, 409)

    def test_only_the_host_can_cancel(self):
        session = self.make_session()
        RSVP.objects.create(session=session, user=self.member)
        self.as_user(self.member)
        self.assertEqual(self.action(session, "cancel").status_code, 403)

        self.as_user(self.host)
        response = self.action(session, "cancel")

        self.assertEqual(response.status_code, 200)
        self.assertEqual(response.json()["status"], "cancelled")
        session.refresh_from_db()
        self.assertEqual(session.cancellation_reason, "host_cancelled")
        self.assertEqual(session.rsvps.filter(status="going").count(), 2)  # kept for the record

    def test_finished_and_cancelled_sessions_cannot_change(self):
        over = self.make_session(starts_in=-timedelta(hours=3))
        cancelled = self.make_session(host=self.third)
        self.as_user(self.third)
        self.action(cancelled, "cancel")
        self.as_user(self.member)

        for session in [over, cancelled]:
            for name in ["join", "leave"]:
                with self.subTest(session=session.pk, action=name):
                    self.assertEqual(self.action(session, name).status_code, 409)

    def test_missing_session_is_404(self):
        for name in ["join", "leave", "cancel"]:
            with self.subTest(name):
                self.assertEqual(self.client.post(f"{LIST_URL}9999/{name}/", {}, format="json").status_code, 404)
