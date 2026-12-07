from django.db import transaction
from django.db.models import Count
from django.shortcuts import get_object_or_404
from rest_framework import generics, status
from rest_framework.exceptions import NotFound, ValidationError
from rest_framework.parsers import JSONParser, MultiPartParser
from rest_framework.response import Response
from rest_framework.views import APIView

from moderation.permissions import IsUnrestrictedUser
from .models import Favorite, Review, Spot, SpotPhoto
from .serializers import (
    BusynessCheckInSerializer,
    BusynessReportSerializer,
    FavoriteSerializer,
    ReviewSerializer,
    SpotDetailSerializer,
    SpotHoursSerializer,
    SpotMapSerializer,
    SpotPhotoSerializer,
    SpotPhotoUploadSerializer,
)
from .services import (
    busyness_summary,
    create_busyness_report,
    create_spot_photo,
    delete_spot_photo,
    with_current_busyness,
)


class SpotScopedMixin:
    """Load the spot from the URL after authentication and permissions pass."""

    def initial(self, request, *args, **kwargs):
        super().initial(request, *args, **kwargs)
        self.spot = get_object_or_404(Spot, pk=kwargs["spot_id"])


def rating_summary(spot):
    """Rating totals across every review of the spot, not just the current page."""
    rows = Review.objects.filter(spot=spot).values("rating").annotate(count=Count("id"))
    rating_counts = {str(star): 0 for star in range(1, 6)}
    for row in rows:
        rating_counts[str(row["rating"])] = row["count"]
    review_count = sum(rating_counts.values())
    rating_total = sum(int(star) * count for star, count in rating_counts.items())
    return {
        "review_count": review_count,
        "average_rating": round(rating_total / review_count, 2) if review_count else None,
        "rating_counts": rating_counts,
    }


class SpotReviewsView(generics.ListCreateAPIView):
    """GET lists a spot's reviews newest first; POST saves the caller's one review.

    Each user has at most one review per spot, so a repeat POST replaces it.
    """

    serializer_class = ReviewSerializer
    permission_classes = [IsUnrestrictedUser]
    parser_classes = [JSONParser]

    def initial(self, request, *args, **kwargs):
        super().initial(request, *args, **kwargs)
        # Resolve the spot after authentication so a missing spot is 404 before body validation.
        self.spot = get_object_or_404(Spot, pk=kwargs["spot_id"])

    def get_queryset(self):
        return (
            Review.objects.filter(spot=self.spot)
            .select_related("author")
            .order_by("-created_at", "-id")
        )

    def list(self, request, *args, **kwargs):
        response = super().list(request, *args, **kwargs)
        response.data["summary"] = rating_summary(self.spot)
        # The caller's review may sit on any page; return it so the form can be prefilled.
        mine = self.get_queryset().filter(author=request.user).first()
        response.data["my_review"] = self.get_serializer(mine).data if mine else None
        return response

    def create(self, request, *args, **kwargs):
        serializer = self.get_serializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        # update_or_create locks an existing row and retries the lookup if a
        # concurrent first review wins the unique constraint.
        review, created = Review.objects.update_or_create(
            spot=self.spot, author=request.user, defaults=serializer.validated_data,
        )
        return Response(
            self.get_serializer(review).data,
            status=status.HTTP_201_CREATED if created else status.HTTP_200_OK,
        )


class FavoriteListView(generics.ListAPIView):
    """GET the current user's favorite spots, newest first, paginated."""

    permission_classes = [IsUnrestrictedUser]
    serializer_class = FavoriteSerializer

    def get_queryset(self):
        return (
            Favorite.objects.filter(user=self.request.user)
            .select_related("spot")
            .order_by("-created_at", "-id")
        )


class SpotFavoriteView(SpotScopedMixin, APIView):
    """GET, PUT (create or update), or DELETE the current user's favorite for a spot."""

    permission_classes = [IsUnrestrictedUser]
    parser_classes = [JSONParser]
    http_method_names = ["get", "put", "delete", "head", "options"]

    def get(self, request, spot_id):
        favorite = Favorite.objects.filter(user=request.user, spot=self.spot).select_related("spot").first()
        if favorite is None:
            raise NotFound("This spot is not in your favorites.")
        return Response(FavoriteSerializer(favorite).data)

    def put(self, request, spot_id):
        serializer = FavoriteSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        reminder = serializer.validated_data.get("opening_reminder_enabled")
        with transaction.atomic():
            # get_or_create retries the lookup if a concurrent request wins the unique constraint.
            favorite, created = Favorite.objects.select_for_update().get_or_create(
                user=request.user, spot=self.spot,
                defaults={"opening_reminder_enabled": bool(reminder)},
            )
            if not created and reminder is not None and favorite.opening_reminder_enabled != reminder:
                favorite.opening_reminder_enabled = reminder
                favorite.save(update_fields=["opening_reminder_enabled"])
        return Response(
            FavoriteSerializer(favorite).data,
            status=status.HTTP_201_CREATED if created else status.HTTP_200_OK,
        )

    def delete(self, request, spot_id):
        Favorite.objects.filter(user=request.user, spot=self.spot).delete()
        return Response(status=status.HTTP_204_NO_CONTENT)


class SpotBusynessView(SpotScopedMixin, APIView):
    """GET the current busyness summary or POST a check-in report."""

    permission_classes = [IsUnrestrictedUser]
    parser_classes = [JSONParser]
    http_method_names = ["get", "post", "head", "options"]

    def get(self, request, spot_id):
        return Response(busyness_summary(self.spot))

    def post(self, request, spot_id):
        serializer = BusynessCheckInSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        report = create_busyness_report(spot=self.spot, reporter=request.user, **serializer.validated_data)
        return Response(BusynessReportSerializer(report).data, status=status.HTTP_201_CREATED)


class SpotHoursView(SpotScopedMixin, APIView):
    """GET a spot's hours status, timezone, and weekly opening intervals."""

    permission_classes = [IsUnrestrictedUser]
    http_method_names = ["get", "head", "options"]

    def get(self, request, spot_id):
        return Response(SpotHoursSerializer(self.spot).data)


SPOT_BOOLEAN_FILTERS = ("has_outlets", "has_wifi", "is_indoor", "is_group_friendly")
BOOLEAN_QUERY_VALUES = {"true": True, "false": False}


class SpotListView(generics.ListAPIView):
    """GET spots for the map and list, optionally filtered by their features."""

    serializer_class = SpotMapSerializer
    permission_classes = [IsUnrestrictedUser]

    def get_queryset(self):
        params = self.request.query_params
        spots = with_current_busyness(Spot.objects.order_by("name", "pk"))
        errors = {}
        noise = params.get("noise_level")
        if noise is not None:
            if noise in Spot.NoiseLevel.values:
                spots = spots.filter(noise_level=noise)
            else:
                errors["noise_level"] = ["Use quiet, moderate, or loud."]
        for field in SPOT_BOOLEAN_FILTERS:
            value = params.get(field)
            if value is None:
                continue
            if value in BOOLEAN_QUERY_VALUES:
                spots = spots.filter(**{field: BOOLEAN_QUERY_VALUES[value]})
            else:
                errors[field] = ["Use true or false."]
        if errors:
            raise ValidationError(errors)
        return spots


class SpotDetailView(generics.RetrieveAPIView):
    """GET one spot with its location, features, and weekly hours."""

    queryset = Spot.objects.all()
    serializer_class = SpotDetailSerializer
    permission_classes = [IsUnrestrictedUser]
    lookup_url_kwarg = "spot_id"


class SpotPhotosView(SpotScopedMixin, generics.ListCreateAPIView):
    """GET a spot's photos, newest first; POST a geotagged photo taken at the spot."""

    serializer_class = SpotPhotoSerializer
    permission_classes = [IsUnrestrictedUser]
    parser_classes = [MultiPartParser]

    def get_queryset(self):
        return (SpotPhoto.objects.filter(spot=self.spot)
                .select_related("spot", "uploader").order_by("-created_at", "-id"))

    def create(self, request, *args, **kwargs):
        upload = SpotPhotoUploadSerializer(data=request.data)
        upload.is_valid(raise_exception=True)
        photo = create_spot_photo(spot=self.spot, uploader=request.user, **upload.validated_data)
        data = SpotPhotoSerializer(photo, context=self.get_serializer_context()).data
        return Response(data, status=status.HTTP_201_CREATED)


class SpotPhotoDetailView(SpotScopedMixin, APIView):
    """DELETE a photo: its uploader or staff only."""

    permission_classes = [IsUnrestrictedUser]
    http_method_names = ["delete", "options"]

    @transaction.atomic
    def delete(self, request, spot_id, photo_id):
        photo = get_object_or_404(SpotPhoto.objects.select_for_update(), pk=photo_id, spot=self.spot)
        if photo.uploader_id != request.user.pk and not request.user.is_staff:
            return Response({"detail": "You can only delete your own photos."}, status=status.HTTP_403_FORBIDDEN)
        delete_spot_photo(photo)
        return Response(status=status.HTTP_204_NO_CONTENT)
