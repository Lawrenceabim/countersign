from django.urls import path

from .views import SystemOwnerView, SystemsView, SystemVersionsView, SystemView

_ALL = "organisations/<uuid:organisation_id>/systems"
_ONE = f"{_ALL}/<uuid:system_id>"

urlpatterns = [
    path(_ALL, SystemsView.as_view(), name="systems"),
    path(_ONE, SystemView.as_view(), name="system"),
    path(f"{_ONE}/owner", SystemOwnerView.as_view(), name="system-owner"),
    path(f"{_ONE}/versions", SystemVersionsView.as_view(), name="system-versions"),
]
