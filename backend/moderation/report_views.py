from django.contrib.auth import get_user_model
from django.db import transaction
from django.db.models import Count, Q
from django.shortcuts import get_object_or_404
from rest_framework import generics
from rest_framework.exceptions import ValidationError
from rest_framework.parsers import JSONParser
from rest_framework.response import Response
from rest_framework.views import APIView

from study_sessions.models import StudySession
from .models import AbuseReport
from .permissions import IsAccountAdmin, IsUnrestrictedUser
from .report_serializers import (
    ModerationUserSerializer, ReportSerializer, ReportSessionSerializer,
    ReportUserSerializer, ReviewReportSerializer, SubmitReportSerializer,
)
from .report_services import review_report


def report_queryset():
    return AbuseReport.objects.select_related(
        "reporter", "target_user", "reviewed_by", "session__course", "session__spot",
    ).prefetch_related("account_actions")


class ModerationAccessView(APIView):
    permission_classes = [IsUnrestrictedUser]

    def get(self, request):
        user = get_user_model().objects.get(pk=request.user.pk)
        return Response({"user_id": user.pk, "username": user.username, "is_staff": user.is_staff})


class ReportUserListView(generics.ListAPIView):
    permission_classes = [IsUnrestrictedUser]
    serializer_class = ReportUserSerializer

    def get_queryset(self):
        search = self.request.query_params.get("search", "").strip()
        # Do not publish an email directory to ordinary members.
        return get_user_model().objects.exclude(pk=self.request.user.pk).filter(
            username__icontains=search,
        ).order_by("username", "pk")


class ReportSessionListView(generics.ListAPIView):
    permission_classes = [IsUnrestrictedUser]
    serializer_class = ReportSessionSerializer

    def get_queryset(self):
        return StudySession.objects.select_related("creator", "course", "spot").order_by("-starts_at", "-pk")


class ReportSessionDetailView(generics.RetrieveAPIView):
    permission_classes = [IsUnrestrictedUser]
    serializer_class = ReportSessionSerializer
    queryset = StudySession.objects.select_related("creator", "course", "spot")


class ModerationUserListView(generics.ListAPIView):
    permission_classes = [IsAccountAdmin]
    serializer_class = ModerationUserSerializer

    def get_queryset(self):
        search = self.request.query_params.get("search", "").strip()
        return get_user_model().objects.filter(
            Q(username__icontains=search) | Q(email__icontains=search) | Q(pk__iexact=search),
        ).annotate(
            submitted_count=Count("abuse_reports", distinct=True),
            received_count=Count("received_abuse_reports", distinct=True),
        ).order_by("username", "pk")


class ReportListCreateView(generics.ListCreateAPIView):
    parser_classes = [JSONParser]

    def get_permissions(self):
        return [IsUnrestrictedUser()] if self.request.method == "POST" else [IsAccountAdmin()]

    def get_serializer_class(self):
        return SubmitReportSerializer if self.request.method == "POST" else ReportSerializer

    def get_queryset(self):
        queryset = report_queryset()
        status = self.request.query_params.get("status")
        target_type = self.request.query_params.get("target_type")
        if status:
            if status not in AbuseReport.Status.values:
                raise ValidationError({"status": ["Invalid status."]})
            queryset = queryset.filter(status=status)
        if target_type:
            if target_type not in ["user", "session"]:
                raise ValidationError({"target_type": ["Invalid target type."]})
            queryset = queryset.filter(session__isnull=target_type == "user")
        return queryset

    @transaction.atomic
    def create(self, request, *args, **kwargs):
        serializer = self.get_serializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        data = serializer.validated_data
        if data["target_type"] == "session":
            session = get_object_or_404(StudySession.objects.select_for_update(), pk=data["target_id"])
            if session.status == "cancelled":
                raise ValidationError({"target_id": ["Session is cancelled."]})
        else:
            get_object_or_404(get_user_model().objects.select_for_update(), pk=data["target_id"])
        report = AbuseReport.objects.create(
            reporter=request.user, reason=data["reason"], details=data["details"],
            **{("session_id" if data["target_type"] == "session" else "target_user_id"): data["target_id"]},
        )
        # Submission response deliberately excludes staff-only review data.
        return Response({"id": report.pk, "status": report.status, "created_at": report.created_at}, status=201)


class ReportDetailView(generics.RetrieveAPIView):
    permission_classes = [IsAccountAdmin]
    serializer_class = ReportSerializer

    def get_queryset(self):
        return report_queryset()


class ReportReviewView(APIView):
    permission_classes = [IsAccountAdmin]
    parser_classes = [JSONParser]

    def post(self, request, pk):
        serializer = ReviewReportSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        review_report(actor=request.user, report_id=pk, **serializer.validated_data)
        return Response(ReportSerializer(report_queryset().get(pk=pk)).data)
