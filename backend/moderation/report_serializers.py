from django.contrib.auth import get_user_model
from rest_framework import serializers

from study_sessions.models import StudySession
from .models import AbuseReport
from .services import account_state


class StrictSerializer(serializers.Serializer):
    def to_internal_value(self, data):
        if isinstance(data, dict):
            unknown = set(data) - set(self.fields)
            if unknown:
                raise serializers.ValidationError({key: ["Unknown field."] for key in unknown})
            errors = {key: ["Must be a string."] for key in ["reason", "details", "note"]
                      if key in data and not isinstance(data[key], str)}
            if errors:
                raise serializers.ValidationError(errors)
        return super().to_internal_value(data)


class SubmitReportSerializer(StrictSerializer):
    target_type = serializers.ChoiceField(choices=["user", "session"])
    target_id = serializers.IntegerField(min_value=1)
    reason = serializers.CharField(max_length=100)
    details = serializers.CharField(max_length=2000, allow_blank=True, default="")

    def validate(self, data):
        if data["target_type"] == "user":
            if data["target_id"] == self.context["request"].user.pk:
                raise serializers.ValidationError({"target_id": ["You cannot report yourself."]})
            exists = get_user_model().objects.filter(pk=data["target_id"]).exists()
        else:
            exists = StudySession.objects.filter(pk=data["target_id"]).exclude(status="cancelled").exists()
        if not exists:
            raise serializers.ValidationError({"target_id": ["Target is unavailable."]})
        return data


class ReviewReportSerializer(StrictSerializer):
    action = serializers.ChoiceField(choices=AbuseReport.ReviewAction.choices)
    note = serializers.CharField(max_length=2000)
    ends_at = serializers.DateTimeField(required=False)

    def validate(self, data):
        if data["action"] == "suspend" and "ends_at" not in data:
            raise serializers.ValidationError({"ends_at": ["Required for suspension."]})
        if data["action"] != "suspend" and "ends_at" in data:
            raise serializers.ValidationError({"ends_at": ["Only suspensions can expire."]})
        return data


class ReportSerializer(serializers.ModelSerializer):
    reporter_id = serializers.IntegerField(read_only=True)
    reporter_username = serializers.CharField(source="reporter.username", read_only=True)
    target_type = serializers.SerializerMethodField()
    target_id = serializers.SerializerMethodField()
    target_name = serializers.SerializerMethodField()
    session_status = serializers.CharField(source="session.status", read_only=True, default=None)
    reviewed_by = serializers.CharField(source="reviewed_by.username", read_only=True, default=None)
    account_action_id = serializers.SerializerMethodField()

    class Meta:
        model = AbuseReport
        fields = ["id", "reporter_id", "reporter_username", "target_type", "target_id", "target_name",
                  "session_status", "reason", "details", "status", "created_at", "reviewed_at",
                  "reviewed_by", "review_action", "review_note", "account_action_id"]

    def get_target_type(self, obj):
        return "session" if obj.session_id else "user"

    def get_target_id(self, obj):
        return obj.session_id or obj.target_user_id

    def get_target_name(self, obj):
        return session_title(obj.session) if obj.session_id else f"@{obj.target_user.username}"

    def get_account_action_id(self, obj):
        return next((action.pk for action in obj.account_actions.all()), None)


def session_title(session):
    return f"{session.course.code} at {session.spot.name}"


class ReportSessionSerializer(serializers.ModelSerializer):
    title = serializers.SerializerMethodField()
    host_username = serializers.CharField(source="creator.username")

    class Meta:
        model = StudySession
        fields = ["id", "title", "host_username", "status", "starts_at", "ends_at", "cancellation_reason"]

    def get_title(self, obj):
        return session_title(obj)


class ReportUserSerializer(serializers.ModelSerializer):
    class Meta:
        model = get_user_model()
        fields = ["id", "username"]


class ModerationUserSerializer(serializers.ModelSerializer):
    user_id = serializers.IntegerField(source="pk")
    state = serializers.SerializerMethodField()
    ends_at = serializers.SerializerMethodField()
    submitted_count = serializers.IntegerField()
    received_count = serializers.IntegerField()

    class Meta:
        model = get_user_model()
        fields = ["user_id", "username", "email", "state", "ends_at", "is_staff", "is_active",
                  "submitted_count", "received_count"]

    def get_state(self, obj):
        return account_state(obj)[0]

    def get_ends_at(self, obj):
        expiry = account_state(obj)[1]
        return expiry.isoformat() if expiry else None
