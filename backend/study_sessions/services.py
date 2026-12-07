"""Study session (Study Circles) rules: lifecycle, hosting, joining, and leaving.

Proposed for team review in this PR (see docs/database.md, "Study Circles"):
- Status follows the clock: upcoming -> in_progress at starts_at, then
  completed at ends_at. There is no background job; statuses are brought up
  to date whenever the Study Circles API is used (sync_session_statuses).
- A user may host one upcoming or in-progress session at a time; joining
  other sessions is not limited.
- The host is automatically "going" and takes one capacity slot.
- Cancelled, completed, and no-show sessions cannot be joined, left, or
  cancelled again.
"""

import re

from django.contrib.auth import get_user_model
from django.db import IntegrityError, transaction
from django.shortcuts import get_object_or_404
from django.utils import timezone
from rest_framework import status
from rest_framework.exceptions import APIException, PermissionDenied

from accounts.models import Course
from moderation.models import SessionCreationRestriction
from .models import RSVP, StudySession

ACTIVE_STATUSES = (StudySession.Status.UPCOMING, StudySession.Status.IN_PROGRESS)
HOST_CANCELLED = "host_cancelled"

COURSE_CODE_PATTERN = re.compile(r"^([A-Z]{2,6})\s*(\d{1,3}[A-Z]{0,2})$")


class Conflict(APIException):
    status_code = status.HTTP_409_CONFLICT
    default_detail = "This change conflicts with the session's current state."
    default_code = "conflict"


def sync_session_statuses(now=None):
    """Move sessions along the clock: upcoming -> in_progress -> completed."""
    now = now or timezone.now()
    StudySession.objects.filter(status__in=ACTIVE_STATUSES, ends_at__lte=now).update(
        status=StudySession.Status.COMPLETED, updated_at=now,
    )
    StudySession.objects.filter(
        status=StudySession.Status.UPCOMING, starts_at__lte=now, ends_at__gt=now,
    ).update(status=StudySession.Status.IN_PROGRESS, updated_at=now)


def normalize_course_code(raw):
    """'cs180' or ' CS  180 ' -> 'CS 180'. Returns None if it is not a course code."""
    match = COURSE_CODE_PATTERN.match(" ".join(raw.split()).upper())
    return f"{match.group(1)} {match.group(2)}" if match else None


def course_for_code(code):
    """Reuse the course with this normalized code, or create it."""
    try:
        course, _ = Course.objects.get_or_create(code=code, defaults={"name": code})
    except IntegrityError:
        # A concurrent request created it first.
        course = Course.objects.get(code=code)
    return course


def has_active_creation_restriction(user, now=None):
    now = now or timezone.now()
    return SessionCreationRestriction.objects.filter(
        user=user, starts_at__lte=now, ends_at__gt=now, lifted_at__isnull=True,
    ).exists()


@transaction.atomic
def create_session(*, host, spot, course_code, starts_at, ends_at, capacity):
    """Create a session hosted by `host`, who is automatically going."""
    now = timezone.now()
    # Lock the host so two simultaneous requests cannot both pass the one-session check.
    get_user_model().objects.select_for_update().get(pk=host.pk)
    if has_active_creation_restriction(host, now):
        raise PermissionDenied("You can't host study sessions right now.")
    sync_session_statuses(now)
    if StudySession.objects.filter(creator=host, status__in=ACTIVE_STATUSES).exists():
        raise Conflict("You are already hosting a session. Cancel it or wait for it to end before hosting another.")
    session = StudySession.objects.create(
        creator=host, spot=spot, course=course_for_code(course_code),
        starts_at=starts_at, ends_at=ends_at, capacity=capacity,
        status=StudySession.Status.IN_PROGRESS if starts_at <= now else StudySession.Status.UPCOMING,
    )
    RSVP.objects.create(session=session, user=host, status=RSVP.Status.GOING)
    return session


def _lock_active_session(session_id, action):
    """Lock a session that can still change, after syncing its status."""
    sync_session_statuses()
    session = get_object_or_404(StudySession.objects.select_for_update(), pk=session_id)
    if session.status not in ACTIVE_STATUSES:
        raise Conflict(f"You can't {action} a session that is {session.get_status_display().lower()}.")
    return session


@transaction.atomic
def join_session(*, session_id, user):
    """RSVP as going. Idempotent; rejoining after leaving is allowed while there is room.

    Returns True when the RSVP changed (created or reactivated).
    """
    session = _lock_active_session(session_id, "join")
    rsvp = RSVP.objects.filter(session=session, user=user).first()
    if rsvp and rsvp.status == RSVP.Status.GOING:
        return False
    # The session row lock serializes joins, so this count cannot be overtaken.
    going = RSVP.objects.filter(session=session, status=RSVP.Status.GOING).count()
    if going >= session.capacity:
        raise Conflict("This session is full.")
    if rsvp:
        rsvp.status = RSVP.Status.GOING
        rsvp.save(update_fields=["status", "updated_at"])
    else:
        RSVP.objects.create(session=session, user=user, status=RSVP.Status.GOING)
    return True


@transaction.atomic
def leave_session(*, session_id, user):
    """Cancel the caller's RSVP. Idempotent. The host cancels the session instead."""
    session = _lock_active_session(session_id, "leave")
    if session.creator_id == user.pk:
        raise Conflict("Hosts can't leave their own session. Cancel the session instead.")
    RSVP.objects.filter(session=session, user=user, status=RSVP.Status.GOING).update(
        status=RSVP.Status.CANCELLED, updated_at=timezone.now(),
    )


@transaction.atomic
def cancel_session(*, session_id, user):
    """Host cancels their own session. RSVPs are kept for the record."""
    session = _lock_active_session(session_id, "cancel")
    if session.creator_id != user.pk:
        raise PermissionDenied("Only the host can cancel this session.")
    session.status = StudySession.Status.CANCELLED
    session.cancellation_reason = HOST_CANCELLED
    session.save(update_fields=["status", "cancellation_reason", "updated_at"])
