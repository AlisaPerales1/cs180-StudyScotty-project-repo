from collections.abc import Mapping

from django.contrib.auth import get_user_model
from rest_framework import serializers

from .models import Review

REVIEW_COMMENT_MAX_LENGTH = 1000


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
