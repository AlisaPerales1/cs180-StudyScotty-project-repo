from django.contrib import admin

from .models import AbuseReport, AccountModerationAction, SessionCreationRestriction

admin.site.register(SessionCreationRestriction)


@admin.register(AbuseReport)
class AbuseReportAdmin(admin.ModelAdmin):
    list_display = ["id", "reporter", "target_user", "session", "status", "review_action", "reviewed_by"]
    list_filter = ["status", "review_action"]

    def has_add_permission(self, request):
        return False

    def has_change_permission(self, request, obj=None):
        return False

    def has_delete_permission(self, request, obj=None):
        return False


@admin.register(AccountModerationAction)
class AccountModerationActionAdmin(admin.ModelAdmin):
    list_display = ["user", "action", "performed_by", "created_at", "ends_at"]
    list_filter = ["action"]
    readonly_fields = ["user", "action", "performed_by", "reason", "created_at", "ends_at", "source_report"]

    def has_add_permission(self, request):
        return False

    def has_change_permission(self, request, obj=None):
        return False

    def has_delete_permission(self, request, obj=None):
        return False
