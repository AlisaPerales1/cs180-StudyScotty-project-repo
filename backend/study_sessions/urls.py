from django.urls import path

from .views import SessionActionView, SessionDetailView, SessionListCreateView

urlpatterns = [
    path("", SessionListCreateView.as_view(), name="session-list"),
    path("<int:pk>/", SessionDetailView.as_view(), name="session-detail"),
    path("<int:pk>/join/", SessionActionView.as_view(action="join"), name="session-join"),
    path("<int:pk>/leave/", SessionActionView.as_view(action="leave"), name="session-leave"),
    path("<int:pk>/cancel/", SessionActionView.as_view(action="cancel"), name="session-cancel"),
]
