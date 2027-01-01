"""Who may do what. Every rule is in this file, and one test covers the whole table."""

from collections.abc import Collection
from enum import StrEnum

from django.db.models import TextChoices


class Role(TextChoices):
    CONTRIBUTOR = "contributor", "Contributor"
    REVIEWER = "reviewer", "Reviewer"
    APPROVER = "approver", "Approver"
    AUDITOR = "auditor", "Auditor"
    ADMIN = "admin", "Administrator"


class Action(StrEnum):
    VIEW = "view"
    REGISTER_SYSTEM = "register_system"
    EDIT_SYSTEM = "edit_system"
    ASSIGN_OWNER = "assign_owner"
    UPDATE_CONTROL = "update_control"
    SUBMIT_REVIEW = "submit_review"
    RETURN_REVIEW = "return_review"
    CONFIRM_CLASSIFICATION = "confirm_classification"
    DECIDE_REVIEW = "decide_review"
    RECORD_CHANGE = "record_change"
    READ_AUDIT_LOG = "read_audit_log"
    MANAGE_MEMBERS = "manage_members"


# Administrators can't approve anything: managing accounts and accepting risk are different powers.
ALLOWED: dict[Action, set[Role]] = {
    Action.VIEW: set(Role),
    Action.REGISTER_SYSTEM: {Role.CONTRIBUTOR, Role.REVIEWER, Role.ADMIN},
    Action.EDIT_SYSTEM: {Role.REVIEWER},
    # Administrators too, or nobody could help when the only person in charge has left.
    Action.ASSIGN_OWNER: {Role.REVIEWER, Role.ADMIN},
    Action.UPDATE_CONTROL: {Role.REVIEWER},
    Action.SUBMIT_REVIEW: set(),
    # Approvers too. Otherwise they could only reject what is almost good enough.
    Action.RETURN_REVIEW: {Role.REVIEWER, Role.APPROVER},
    Action.CONFIRM_CLASSIFICATION: {Role.REVIEWER},
    Action.DECIDE_REVIEW: {Role.APPROVER},
    Action.RECORD_CHANGE: {Role.CONTRIBUTOR, Role.REVIEWER, Role.APPROVER, Role.ADMIN},
    Action.READ_AUDIT_LOG: {Role.REVIEWER, Role.APPROVER, Role.AUDITOR, Role.ADMIN},
    Action.MANAGE_MEMBERS: {Role.ADMIN},
}

# A contributor may also do these with a system or control that is assigned to them.
ALLOWED_TO_OWNER = {
    Action.EDIT_SYSTEM,
    Action.ASSIGN_OWNER,
    Action.UPDATE_CONTROL,
    Action.SUBMIT_REVIEW,
}


def may(action: Action, roles: Collection[str], *, owns: bool = False) -> bool:
    """`owns` says that the record in question is assigned to this person."""
    if owns and action in ALLOWED_TO_OWNER and Role.CONTRIBUTOR in roles:
        return True
    return any(role in roles for role in ALLOWED[action])


def roles_problem(roles: Collection[str]) -> str | None:
    """Why this set of roles can't be given to one person, or None if it can."""
    if not roles:
        return "Choose at least one role."
    if Role.AUDITOR in roles and len(set(roles)) > 1:
        return "An auditor can't have another role, because they check the work of the others."
    return None
