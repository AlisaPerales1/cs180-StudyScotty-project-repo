from django.db.models import Count, OuterRef, Q, Subquery
from django.shortcuts import get_object_or_404
from rest_framework import generics, status
from rest_framework.exceptions import ValidationError
from rest_framework.parsers import JSONParser
from rest_framework.response import Response
from rest_framework.views import APIView

from moderation.permissions import IsUnrestrictedUser
from .models import RSVP, StudySession
from .serializers import SessionCreateSerializer, SessionDetailSerializer, SessionSerializer
from .services import (
    ACTIVE_STATUSES,
    cancel_session,
    create_session,
    join_session,
    leave_session,
    sync_session_statuses,
)


def session_queryset(user):
    """Sessions with the going count and the caller's own RSVP status."""
    return StudySession.objects.select_related("creator", "course", "spot").annotate(
        going_count=Count("rsvps", filter=Q(rsvps__status=RSVP.Status.GOING)),
        my_rsvp=Subquery(RSVP.objects.filter(session=OuterRef("pk"), user=user).values("status")[:1]),
    )


def session_detail_response(request, session_id, response_status=status.HTTP_200_OK):
    session = get_object_or_404(session_queryset(request.user), pk=session_id)
    return Response(SessionDetailSerializer(session, context={"request": request}).data, status=response_status)


class SessionListCreateView(generics.ListCreateAPIView):
    """GET in-progress and upcoming sessions (soonest first); POST hosts a new one."""

    permission_classes = [IsUnrestrictedUser]
    parser_classes = [JSONParser]
    serializer_class = SessionSerializer

    def get_queryset(self):
        sync_session_statuses()
        params = self.request.query_params
        queryset = session_queryset(self.request.user).filter(status__in=ACTIVE_STATUSES)

        wanted_status = params.get("status")
        if wanted_status is not None:
            if wanted_status not in ACTIVE_STATUSES:
                raise ValidationError({"status": ["Use in_progress or upcoming."]})
            queryset = queryset.filter(status=wanted_status)

        spot = params.get("spot")
        if spot is not None:
            if not spot.isdigit():
                raise ValidationError({"spot": ["Use a spot ID."]})
            queryset = queryset.filter(spot_id=int(spot))

        mine = params.get("mine")
        if mine is not None:
            if mine != "true":
                raise ValidationError({"mine": ["Use mine=true or leave it out."]})
            # A subquery, not a join on rsvps, so going_count is not multiplied.
            going = RSVP.objects.filter(user=self.request.user, status=RSVP.Status.GOING)
            queryset = queryset.filter(
                Q(creator=self.request.user) | Q(pk__in=going.values("session_id")),
            )

        # In-progress sessions started earlier, so they come first.
        return queryset.order_by("starts_at", "pk")

    def create(self, request, *args, **kwargs):
        serializer = SessionCreateSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        data = serializer.validated_data
        session = create_session(
            host=request.user, spot=data["spot"], course_code=data["course_code"],
            starts_at=data["starts_at"], ends_at=data["ends_at"], capacity=data["capacity"],
        )
        return session_detail_response(request, session.pk, status.HTTP_201_CREATED)


class SessionDetailView(APIView):
    """GET one session in any state, with who is going."""

    permission_classes = [IsUnrestrictedUser]

    def get(self, request, pk):
        sync_session_statuses()
        return session_detail_response(request, pk)


class SessionActionView(APIView):
    """POST join/leave/cancel; responds with the updated session."""

    permission_classes = [IsUnrestrictedUser]
    parser_classes = [JSONParser]
    action = None
    actions = {"join": join_session, "leave": leave_session, "cancel": cancel_session}

    def post(self, request, pk):
        self.actions[self.action](session_id=pk, user=request.user)
        return session_detail_response(request, pk)
