from django.urls import path

from .views import (
    FavoriteListView,
    SpotBusynessView,
    SpotDetailView,
    SpotFavoriteView,
    SpotHoursView,
    SpotListView,
    SpotPhotoDetailView,
    SpotPhotosView,
    SpotReviewsView,
)

urlpatterns = [
    path("", SpotListView.as_view(), name="spot-list"),
    path("<int:spot_id>/", SpotDetailView.as_view(), name="spot-detail"),
    path("favorites/", FavoriteListView.as_view(), name="favorite-list"),
    path("<int:spot_id>/reviews/", SpotReviewsView.as_view(), name="spot-reviews"),
    path("<int:spot_id>/favorite/", SpotFavoriteView.as_view(), name="spot-favorite"),
    path("<int:spot_id>/busyness/", SpotBusynessView.as_view(), name="spot-busyness"),
    path("<int:spot_id>/hours/", SpotHoursView.as_view(), name="spot-hours"),
    path("<int:spot_id>/photos/", SpotPhotosView.as_view(), name="spot-photos"),
    path("<int:spot_id>/photos/<int:photo_id>/", SpotPhotoDetailView.as_view(), name="spot-photo-detail"),
]
