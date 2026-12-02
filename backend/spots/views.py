from django.db.models import Count
from django.shortcuts import get_object_or_404
from rest_framework import generics, status
from rest_framework.parsers import JSONParser
from rest_framework.response import Response

from moderation.permissions import IsUnrestrictedUser
from .models import Review, Spot
from .serializers import ReviewSerializer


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
