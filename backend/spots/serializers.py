import math
from collections.abc import Mapping

from django.contrib.auth import get_user_model
from django.core.files.storage import default_storage
from rest_framework import serializers

from common.proximity import distance_meters
from .models import BusynessReport, Favorite, OpeningHours, Review, Spot, SpotPhoto

REVIEW_COMMENT_MAX_LENGTH = 1000


class RejectUnknownFieldsMixin:
    """Reject unknown and read-only keys instead of silently ignoring them."""

    def to_internal_value(self, data):
        if isinstance(data, Mapping):
            errors = {}
            for key in data:
                if key not in self.fields:
                    errors[key] = ["Unknown field."]
                elif self.fields[key].read_only:
                    errors[key] = ["This field is read-only."]
            if errors:
                raise serializers.ValidationError(errors)
        return super().to_internal_value(data)


class ReviewAuthorSerializer(serializers.ModelSerializer):
    class Meta:
        model = get_user_model()
        fields = ("username", "first_name", "last_name")


class StrictIntegerField(serializers.IntegerField):
    """Accept only JSON integers: no booleans, numeric strings, or floats like 4.0."""

    def to_internal_value(self, data):
        if isinstance(data, bool) or not isinstance(data, int):
            self.fail("invalid")
        return super().to_internal_value(data)


class StrictFloatField(serializers.FloatField):
    """Accept only finite JSON numbers: no booleans or numeric strings."""

    def to_internal_value(self, data):
        if isinstance(data, bool) or not isinstance(data, (int, float)) or not math.isfinite(data):
            self.fail("invalid")
        return super().to_internal_value(data)


class StrictBooleanField(serializers.BooleanField):
    """Accept only JSON true/false: no "true", 1, or 0."""

    def to_internal_value(self, data):
        if not isinstance(data, bool):
            self.fail("invalid", input=data)
        return data


class ReviewSerializer(serializers.ModelSerializer):
    author = ReviewAuthorSerializer(read_only=True)
    rating = StrictIntegerField(min_value=1, max_value=5)
    comment = serializers.CharField(
        allow_blank=True, required=False, default="", max_length=REVIEW_COMMENT_MAX_LENGTH,
    )

    class Meta:
        model = Review
        fields = ("id", "spot", "author", "rating", "comment", "created_at", "updated_at")
        read_only_fields = ("id", "spot", "created_at", "updated_at")

    def to_internal_value(self, data):
        if isinstance(data, Mapping):
            errors = {}
            for key, value in data.items():
                if key not in self.fields:
                    errors[key] = ["Unknown field."]
                elif self.fields[key].read_only:
                    errors[key] = ["This field is read-only."]
                elif key == "comment" and value is not None and not isinstance(value, str):
                    errors[key] = ["Must be a string."]
            if errors:
                raise serializers.ValidationError(errors)
        return super().to_internal_value(data)


class SpotSummarySerializer(serializers.ModelSerializer):
    class Meta:
        model = Spot
        fields = ("id", "name")


class FavoriteSerializer(RejectUnknownFieldsMixin, serializers.ModelSerializer):
    spot = SpotSummarySerializer(read_only=True)
    opening_reminder_enabled = StrictBooleanField(required=False)

    class Meta:
        model = Favorite
        fields = ("spot", "opening_reminder_enabled", "created_at")
        read_only_fields = ("created_at",)


class BusynessReportSerializer(serializers.ModelSerializer):
    class Meta:
        model = BusynessReport
        fields = ("id", "spot", "level", "reported_at", "expires_at")
        read_only_fields = fields


class BusynessCheckInSerializer(RejectUnknownFieldsMixin, serializers.Serializer):
    """Check-in input. Coordinates are used for the proximity check and not stored."""

    level = serializers.ChoiceField(choices=BusynessReport.Level.choices)
    latitude = StrictFloatField(min_value=-90, max_value=90)
    longitude = StrictFloatField(min_value=-180, max_value=180)
    accuracy = StrictFloatField(min_value=0, required=False, allow_null=True)


class OpeningHoursSerializer(serializers.ModelSerializer):
    class Meta:
        model = OpeningHours
        fields = ("weekday", "opens_at", "closes_at", "closes_next_day")


class SpotHoursSerializer(serializers.ModelSerializer):
    spot = serializers.IntegerField(source="pk", read_only=True)
    opening_hours = serializers.SerializerMethodField()

    class Meta:
        model = Spot
        fields = ("spot", "hours_status", "timezone", "opening_hours")

    def get_opening_hours(self, spot):
        # Intervals only apply to scheduled spots; others report none.
        if spot.hours_status != Spot.HoursStatus.SCHEDULED:
            return []
        hours = spot.opening_hours.order_by("weekday", "opens_at", "id")
        return OpeningHoursSerializer(hours, many=True).data


SPOT_MAP_FIELDS = (
    "id", "name", "description", "latitude", "longitude",
    "noise_level", "has_outlets", "has_wifi", "is_indoor", "is_group_friendly", "hours_status",
)


class SpotMapSerializer(serializers.ModelSerializer):
    """A spot as a map pin and list row, colored by how busy it is right now.

    The queryset must come from services.with_current_busyness().
    """

    busyness_level = serializers.CharField(read_only=True, allow_null=True)
    busyness_reported_at = serializers.DateTimeField(read_only=True, allow_null=True)

    class Meta:
        model = Spot
        fields = (*SPOT_MAP_FIELDS, "busyness_level", "busyness_reported_at")
        read_only_fields = fields


class SpotDetailSerializer(SpotHoursSerializer):
    """Everything the spot page needs, including its weekly hours."""

    class Meta:
        model = Spot
        fields = (*SPOT_MAP_FIELDS, "location_details", "timezone", "opening_hours")
        read_only_fields = fields


class PhotoUploaderSerializer(serializers.ModelSerializer):
    class Meta:
        model = get_user_model()
        fields = ("username",)


class SpotPhotoSerializer(serializers.ModelSerializer):
    """A geotagged spot photo with an absolute image URL."""

    url = serializers.SerializerMethodField()
    uploader = PhotoUploaderSerializer(read_only=True)
    distance_meters = serializers.SerializerMethodField()
    is_mine = serializers.SerializerMethodField()

    class Meta:
        model = SpotPhoto
        fields = ("id", "spot", "url", "caption", "latitude", "longitude", "distance_meters",
                  "uploader", "is_mine", "created_at")
        read_only_fields = fields

    def get_url(self, photo):
        url = default_storage.url(photo.storage_key)
        request = self.context.get("request")
        return request.build_absolute_uri(url) if request else url

    def get_distance_meters(self, photo):
        """How far from the spot's pin the photo was taken; null for untagged photos."""
        if photo.latitude is None or photo.longitude is None:
            return None
        return round(distance_meters(photo.latitude, photo.longitude, photo.spot.latitude, photo.spot.longitude))

    def get_is_mine(self, photo):
        request = self.context.get("request")
        return bool(request and photo.uploader_id == request.user.pk)


class SpotPhotoUploadSerializer(RejectUnknownFieldsMixin, serializers.Serializer):
    """multipart/form-data fields, so numbers arrive as text."""

    photo = serializers.FileField(allow_empty_file=False)
    caption = serializers.CharField(max_length=250, required=False, allow_blank=True, default="")
    latitude = serializers.FloatField(min_value=-90, max_value=90)
    longitude = serializers.FloatField(min_value=-180, max_value=180)
    accuracy = serializers.FloatField(min_value=0, required=False, allow_null=True)

    def validate_caption(self, value):
        return value.strip()
