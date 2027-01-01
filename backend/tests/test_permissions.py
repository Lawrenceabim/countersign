import pytest

from apps.tenancy.permissions import Action, Role, may, roles_problem

# The table from the plan. "yes" is always, "own" only for a record assigned to the person.
TABLE = """
action                  contributor reviewer approver auditor admin
view                    yes         yes      yes      yes     yes
register_system         yes         yes      no       no      yes
edit_system             own         yes      no       no      no
assign_owner            own         yes      no       no      yes
update_control          own         yes      no       no      no
submit_review           own         no       no       no      no
return_review           no          yes      yes      no      no
confirm_classification  no          yes      no       no      no
decide_review           no          no       yes      no      no
record_change           yes         yes      yes      no      yes
read_audit_log          no          yes      yes      yes     yes
manage_members          no          no       no       no      yes
"""
HEADER, *ROWS = [line.split() for line in TABLE.strip().splitlines()]
CELLS = [
    (action, role, cell)
    for action, *cells in ROWS
    for role, cell in zip(HEADER[1:], cells, strict=True)
]


@pytest.mark.parametrize(("action", "role", "cell"), CELLS)
def test_the_whole_table(action: str, role: str, cell: str) -> None:
    assert may(Action(action), [role]) is (cell == "yes")
    assert may(Action(action), [role], owns=True) is (cell in {"yes", "own"})


def test_the_table_has_every_action_and_role() -> None:
    assert [row[0] for row in ROWS] == [action.value for action in Action]
    assert HEADER[1:] == Role.values


def test_several_roles_add_up_and_no_role_allows_nothing() -> None:
    both = [Role.REVIEWER, Role.APPROVER]
    assert may(Action.CONFIRM_CLASSIFICATION, both)
    assert may(Action.DECIDE_REVIEW, both)
    assert not any(may(action, [], owns=True) for action in Action)


def test_an_auditor_stands_alone() -> None:
    assert roles_problem([Role.AUDITOR]) is None
    assert roles_problem([Role.REVIEWER, Role.APPROVER]) is None
    assert roles_problem([Role.AUDITOR, Role.ADMIN])
    assert roles_problem([])
