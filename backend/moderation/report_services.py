from django.db import transaction
from django.shortcuts import get_object_or_404
from django.utils import timezone
from rest_framework.exceptions import APIException, ValidationError

from study_sessions.models import StudySession
from .models import AbuseReport
from .services import moderate_account


class ReportConflict(APIException):
    status_code = 409
    default_detail = "This report has already been reviewed. Refresh the report list."


@transaction.atomic
def review_report(*, actor, report_id, action, note, ends_at=None):
    # Lock only the report table: nullable related rows cannot be FOR UPDATE
    # targets on PostgreSQL. All account transitions also lock their user row.
    report = get_object_or_404(AbuseReport.objects.select_for_update(), pk=report_id)
    if report.status != AbuseReport.Status.PENDING:
        raise ReportConflict()
    if action in ["suspend", "ban"]:
        if not report.target_user_id:
            raise ValidationError({"action": ["This action requires a user report."]})
        moderate_account(actor=actor, user_id=report.target_user_id, action=action,
                         reason=note, ends_at=ends_at, source_report=report)
    elif action == "cancel_session":
        if not report.session_id:
            raise ValidationError({"action": ["This action requires a session report."]})
        session = StudySession.objects.select_for_update().get(pk=report.session_id)
        if session.status not in [StudySession.Status.UPCOMING, StudySession.Status.IN_PROGRESS]:
            raise ReportConflict("Only upcoming or in-progress sessions can be cancelled.")
        session.status = StudySession.Status.CANCELLED
        # Full reason, actor, and timestamp live on the retained report.
        session.cancellation_reason = "admin_report"
        session.save(update_fields=["status", "cancellation_reason", "updated_at"])
    report.status = AbuseReport.Status.DISMISSED if action == "dismiss" else AbuseReport.Status.REVIEWED
    report.review_action = action
    report.review_note = note
    report.reviewed_by = actor
    report.reviewed_at = timezone.now()
    report.save(update_fields=["status", "review_action", "review_note", "reviewed_by", "reviewed_at"])
    return report
