from django.urls import path

from .views import AccountActionView, BanAccountView, SuspendAccountView
from .report_views import (
    ModerationAccessView, ModerationUserListView, ReportDetailView, ReportListCreateView,
    ReportReviewView, ReportSessionDetailView, ReportSessionListView, ReportUserListView,
)

urlpatterns = [
    path("access/", ModerationAccessView.as_view()),
    path("users/", ModerationUserListView.as_view()),
    path("report-targets/users/", ReportUserListView.as_view()),
    path("report-targets/sessions/", ReportSessionListView.as_view()),
    path("report-targets/sessions/<int:pk>/", ReportSessionDetailView.as_view()),
    path("reports/", ReportListCreateView.as_view()),
    path("reports/<int:pk>/", ReportDetailView.as_view()),
    path("reports/<int:pk>/review/", ReportReviewView.as_view()),
    path("users/<int:user_id>/suspend/", SuspendAccountView.as_view(), name="suspend-account"),
    path("users/<int:user_id>/ban/", BanAccountView.as_view(), name="ban-account"),
    path("users/<int:user_id>/restore/", AccountActionView.as_view(), name="restore-account"),
]
