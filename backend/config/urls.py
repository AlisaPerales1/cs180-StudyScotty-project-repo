from django.conf import settings
from django.conf.urls.static import static
from django.contrib import admin
from django.urls import include, path

urlpatterns = [
    path("admin/", admin.site.urls),
    path("api/v1/", include("common.urls")),
    path("api/v1/accounts/", include("accounts.urls")),
    path("api/v1/spots/", include("spots.urls")),
    path("api/v1/study-sessions/", include("study_sessions.urls")),
    path("api/v1/moderation/", include("moderation.urls")),
]

# Uploaded spot photos. static() serves them only when DEBUG is on; a deployed
# server needs a real file host for MEDIA_URL.
urlpatterns += static(settings.MEDIA_URL, document_root=settings.MEDIA_ROOT)
