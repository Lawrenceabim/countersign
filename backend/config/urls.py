from django.urls import include, path

from apps.accounts.views import (
    DemoView,
    OtherSessionsView,
    PasswordResetView,
    PasswordView,
    ResetPreviewView,
    SessionView,
)
from apps.core.views import HealthView

urlpatterns = [
    path("api/v1/health", HealthView.as_view(), name="health"),
    path("api/v1/session", SessionView.as_view(), name="session"),
    path("api/v1/session/others", OtherSessionsView.as_view(), name="other-sessions"),
    path("api/v1/demo", DemoView.as_view(), name="demo"),
    path("api/v1/account/password", PasswordView.as_view(), name="password"),
    path("api/v1/password-reset", PasswordResetView.as_view(), name="password-reset"),
    path("api/v1/password-reset/preview", ResetPreviewView.as_view(), name="reset-preview"),
    path("api/v1/", include("apps.tenancy.urls")),
    path("api/v1/", include("apps.audit.urls")),
    path("api/v1/", include("apps.registry.urls")),
    path("api/v1/", include("apps.reviews.urls")),
]

handler400 = "apps.core.errors.bad_request"
handler403 = "apps.core.errors.permission_denied"
handler404 = "apps.core.errors.not_found"
handler500 = "apps.core.errors.server_error"
