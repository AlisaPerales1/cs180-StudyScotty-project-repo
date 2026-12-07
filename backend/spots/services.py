import uuid
from datetime import timedelta

from django.core.files.storage import default_storage
from django.db import transaction
from django.db.models import Count, OuterRef, Subquery
from django.utils import timezone
from rest_framework import serializers

from common.proximity import CHECK_IN_RADIUS_METERS, check_proximity
from .models import BusynessReport, SpotPhoto

# Team decision: busyness reports expire one hour after they are made. The app
# shows the server's summary, so this is the only copy of the lifetime.
BUSYNESS_REPORT_LIFETIME = timedelta(hours=1)


def current_busyness_reports(spot, *, now=None):
    now = now or timezone.now()
    return BusynessReport.objects.filter(spot=spot, reported_at__lte=now, expires_at__gt=now)


def with_current_busyness(spots, *, now=None):
    """Annotate each spot with its latest unexpired busyness level (None = Unknown), for map pins."""
    now = now or timezone.now()
    latest = (BusynessReport.objects
              .filter(spot=OuterRef("pk"), reported_at__lte=now, expires_at__gt=now)
              .order_by("-reported_at", "-id"))
    return spots.annotate(
        busyness_level=Subquery(latest.values("level")[:1]),
        busyness_reported_at=Subquery(latest.values("reported_at")[:1]),
    )


def busyness_summary(spot, *, now=None):
    """Latest unexpired level plus agreement counts; level None means Unknown."""
    reports = current_busyness_reports(spot, now=now)
    counts = {level: 0 for level in BusynessReport.Level.values}
    for row in reports.values("level").annotate(total=Count("id")):
        counts[row["level"]] = row["total"]
    latest = reports.order_by("-reported_at", "-id").first()
    return {
        "spot": spot.pk,
        "level": latest.level if latest else None,
        "reported_at": latest.reported_at if latest else None,
        "expires_at": latest.expires_at if latest else None,
        "report_count": sum(counts.values()),
        "counts": counts,
    }


def create_busyness_report(*, spot, reporter, level, latitude, longitude, accuracy=None):
    """Record a check-in after the shared proximity check; the server sets times."""
    result = check_proximity(
        latitude=latitude, longitude=longitude, accuracy=accuracy,
        target_latitude=spot.latitude, target_longitude=spot.longitude,
    )
    if not result.within:
        raise serializers.ValidationError({
            "location": [
                f"You are about {result.distance_meters} m from this spot. "
                f"Move within {CHECK_IN_RADIUS_METERS} m to report how busy it is."
            ],
        })
    reported_at = timezone.now()
    return BusynessReport.objects.create(
        spot=spot, reporter=reporter, level=level,
        reported_at=reported_at, expires_at=reported_at + BUSYNESS_REPORT_LIFETIME,
    )


# Geotagged spot photos. Files go to Django's default storage (MEDIA_ROOT in
# development); storage_key is the stored file name.
PHOTO_MAX_BYTES = 5 * 1024 * 1024
# Recognized by their first bytes so no imaging library is needed.
PHOTO_SIGNATURES = (
    (b"\xff\xd8\xff", "jpg"),
    (b"\x89PNG\r\n\x1a\n", "png"),
)


def photo_extension(upload):
    """The file extension for a JPEG or PNG upload, or a validation error."""
    if upload.size > PHOTO_MAX_BYTES:
        raise serializers.ValidationError({"photo": ["Photos must be 5 MB or smaller."]})
    upload.seek(0)
    header = upload.read(8)
    upload.seek(0)
    for signature, extension in PHOTO_SIGNATURES:
        if header.startswith(signature):
            return extension
    raise serializers.ValidationError({"photo": ["Upload a JPEG or PNG photo."]})


def create_spot_photo(*, spot, uploader, photo, caption, latitude, longitude, accuracy=None):
    """Store a photo taken at the spot, tagged with where it was taken."""
    extension = photo_extension(photo)
    result = check_proximity(
        latitude=latitude, longitude=longitude, accuracy=accuracy,
        target_latitude=spot.latitude, target_longitude=spot.longitude,
    )
    if not result.within:
        raise serializers.ValidationError({
            "location": [
                f"You are about {result.distance_meters} m from this spot. "
                f"Move within {CHECK_IN_RADIUS_METERS} m to add a photo."
            ],
        })
    storage_key = default_storage.save(f"spot_photos/{spot.pk}/{uuid.uuid4().hex}.{extension}", photo)
    try:
        return SpotPhoto.objects.create(
            spot=spot, uploader=uploader, storage_key=storage_key, caption=caption,
            latitude=round(latitude, 6), longitude=round(longitude, 6),
        )
    except Exception:
        default_storage.delete(storage_key)
        raise


def delete_spot_photo(photo):
    """Delete the record, then its file once the deletion is committed."""
    storage_key = photo.storage_key
    photo.delete()
    transaction.on_commit(lambda: default_storage.delete(storage_key))
