from datetime import timedelta

from django.utils import timezone
from rest_framework import serializers

from spots.models import Spot
from spots.serializers import RejectUnknownFieldsMixin, StrictIntegerField
from .models import RSVP, StudySession
from .services import normalize_course_code

# Proposed limits, documented in docs/api-contract.md ("Study Circles").
START_GRACE = timedelta(minutes=5)  # "Start now" may arrive a little after now.
MAX_START_AHEAD = timedelta(days=7)
MIN_DURATION = timedelta(minutes=15)
MAX_DURATION = timedelta(hours=2)  # Also a database constraint.
MIN_CAPACITY = 2  # The host takes one slot.
MAX_CAPACITY = 20


class SessionCreateSerializer(RejectUnknownFieldsMixin, serializers.Serializer):
    spot = StrictIntegerField()
    course_code = serializers.CharField(max_length=30)
    starts_at = serializers.DateTimeField()
    ends_at = serializers.DateTimeField()
    capacity = StrictIntegerField(min_value=MIN_CAPACITY, max_value=MAX_CAPACITY)

    def validate_spot(self, value):
        spot = Spot.objects.filter(pk=value).first()
        if spot is None:
            raise serializers.ValidationError("Spot not found.")
        return spot

    def validate_course_code(self, value):
        code = normalize_course_code(value)
        if code is None:
            raise serializers.ValidationError("Enter a course code like CS 180.")
        return code

    def validate_starts_at(self, value):
        now = timezone.now()
        if value < now - START_GRACE:
            raise serializers.ValidationError("The start time has already passed.")
        if value > now + MAX_START_AHEAD:
            raise serializers.ValidationError("Sessions can start at most 7 days from now.")
        return value

    def validate(self, attrs):
        duration = attrs["ends_at"] - attrs["starts_at"]
        if duration < MIN_DURATION:
            raise serializers.ValidationError({"ends_at": ["Sessions must last at least 15 minutes."]})
        if duration > MAX_DURATION:
            raise serializers.ValidationError({"ends_at": ["Sessions can last at most 2 hours."]})
        return attrs


class SessionSerializer(serializers.ModelSerializer):
    """List item. Expects the queryset from views.session_queryset (annotations)."""

    title = serializers.SerializerMethodField()
    course = serializers.SerializerMethodField()
    spot = serializers.SerializerMethodField()
    host = serializers.SerializerMethodField()
    going_count = serializers.IntegerField()
    is_host = serializers.SerializerMethodField()
    my_rsvp = serializers.CharField(allow_null=True)

    class Meta:
        model = StudySession
        fields = [
            "id", "title", "course", "spot", "host", "starts_at", "ends_at", "capacity",
            "going_count", "status", "cancellation_reason", "is_host", "my_rsvp",
        ]

    def get_title(self, obj):
        return f"{obj.course.code} at {obj.spot.name}"

    def get_course(self, obj):
        return {"code": obj.course.code}

    def get_spot(self, obj):
        return {"id": obj.spot_id, "name": obj.spot.name}

    def get_host(self, obj):
        return {"username": obj.creator.username}

    def get_is_host(self, obj):
        return obj.creator_id == self.context["request"].user.pk


class SessionDetailSerializer(SessionSerializer):
    attendees = serializers.SerializerMethodField()

    class Meta(SessionSerializer.Meta):
        fields = SessionSerializer.Meta.fields + ["attendees"]

    def get_attendees(self, obj):
        going = (
            RSVP.objects.filter(session=obj, status=RSVP.Status.GOING)
            .select_related("user").order_by("created_at", "pk")
        )
        return [{"username": rsvp.user.username} for rsvp in going]
