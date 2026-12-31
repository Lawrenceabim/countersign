from django.urls import path

from .views import (
    InvitationAcceptView,
    InvitationPreviewView,
    InvitationsView,
    InvitationView,
    MembersView,
    MemberView,
    OrganisationsView,
)

_ONE = "organisations/<uuid:organisation_id>"

urlpatterns = [
    path("organisations", OrganisationsView.as_view(), name="organisations"),
    path(f"{_ONE}/members", MembersView.as_view(), name="members"),
    path(f"{_ONE}/members/<uuid:member_id>", MemberView.as_view(), name="member"),
    path(f"{_ONE}/invitations", InvitationsView.as_view(), name="invitations"),
    path(f"{_ONE}/invitations/<uuid:invitation_id>", InvitationView.as_view(), name="invitation"),
    path("invitations/preview", InvitationPreviewView.as_view(), name="invitation-preview"),
    path("invitations/accept", InvitationAcceptView.as_view(), name="invitation-accept"),
]
