from django.urls import path

from .views import SpotReviewsView

urlpatterns = [
    path("<int:spot_id>/reviews/", SpotReviewsView.as_view(), name="spot-reviews"),
]
