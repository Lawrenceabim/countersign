"""The second lock: what the database refuses when the application forgets to ask."""

from collections.abc import Callable
from datetime import timedelta
from io import StringIO
from typing import Any

import pytest
from django.apps import apps
from django.core.management import CommandError, call_command
from django.db import ProgrammingError, connection, transaction
from django.utils import timezone
from rest_framework.request import Request
from rest_framework.response import Response
from rest_framework.test import APIRequestFactory, force_authenticate

from apps.accounts.models import User
from apps.core import database
from apps.tenancy.context import act_for_organisation, act_for_user, show_invitation
from apps.tenancy.models import Invitation, Membership, Organisation
from apps.tenancy.permissions import Action
from apps.tenancy.services import create_organisation
from apps.tenancy.views import OrganisationScopedView

from .conftest import ACCOUNT, as_server

pytestmark = pytest.mark.django_db


def invitation_for(organisation: Organisation) -> Invitation:
    return Invitation.objects.create(
        organisation=organisation,
        email="new@example.com",
        roles=["reviewer"],
        token_hash=f"hash of {organisation.name}",
        expires_at=timezone.now() + timedelta(days=1),
    )


@pytest.fixture
def two() -> tuple[Membership, Membership]:
    """Two organisations that look the same, each with one administrator and one invitation."""
    members = []
    for name in ("Ada", "Eve"):
        user = User.objects.create_user(f"{name}@example.com", name, "correct horse battery")
        organisation = create_organisation(f"{name} Ltd", user)
        invitation_for(organisation)
        members.append(Membership.objects.get(organisation=organisation))
    return members[0], members[1]


def everything() -> tuple[set[Any], set[Any], set[Any]]:
    """Without any filter, as if a developer had forgotten it."""
    return (
        set(Organisation.objects.values_list("name", flat=True)),
        set(Membership.objects.values_list("organisation__name", flat=True)),
        set(Invitation.objects.values_list("token_hash", flat=True)),
    )


def test_a_view_without_a_filter_shows_only_its_own_organisation(
    two: tuple[Membership, Membership],
) -> None:
    class Careless(OrganisationScopedView):
        actions = {"GET": Action.VIEW}  # noqa: RUF012

        def get(self, request: Request, organisation_id: Any) -> Response:
            return Response([sorted(found) for found in everything()])

    ada, _ = two
    request = APIRequestFactory().get("/")
    force_authenticate(request, ada.user)
    with as_server():
        answer = Careless.as_view()(request, organisation_id=ada.organisation_id)
    assert answer.data == [["Ada Ltd"], ["Ada Ltd"], ["hash of Ada Ltd"]]
    # The owner of the tables does see all of it, so there was something to hide.
    assert len(everything()[0]) == 2


def test_without_a_setting_nothing_is_visible(two: tuple[Membership, Membership]) -> None:
    with as_server():
        assert everything() == (set(), set(), set())


def test_a_person_finds_their_organisations_but_no_invitations(
    two: tuple[Membership, Membership],
) -> None:
    with as_server(), transaction.atomic():
        act_for_user(two[0].user_id)
        assert everything() == ({"Ada Ltd"}, {"Ada Ltd"}, set())


def test_a_link_shows_one_invitation_and_its_organisation(
    two: tuple[Membership, Membership],
) -> None:
    with as_server(), transaction.atomic():
        show_invitation("hash of Eve Ltd")
        assert everything() == ({"Eve Ltd"}, set(), {"hash of Eve Ltd"})


def test_rows_of_another_organisation_cannot_be_changed_or_deleted(
    two: tuple[Membership, Membership],
) -> None:
    ada, eve = two
    with as_server(), transaction.atomic():
        act_for_user(ada.user_id)
        act_for_organisation(ada.organisation_id)
        assert Membership.objects.filter(pk=eve.pk).update(roles=["auditor"]) == 0
        assert Organisation.objects.filter(pk=eve.organisation_id).update(name="Taken") == 0
        assert Invitation.objects.filter(organisation=eve.organisation_id).delete()[0] == 0


def test_seeing_your_membership_does_not_let_you_change_it(
    two: tuple[Membership, Membership],
) -> None:
    """The person is known, but no organisation has been opened yet."""
    with as_server(), transaction.atomic():
        act_for_user(two[0].user_id)
        mine = Membership.objects.filter(pk=two[0].pk)
        assert mine.exists()
        assert mine.update(roles=["approver"]) == 0


@pytest.mark.parametrize("how", ["insert", "move"])
def test_nothing_can_be_put_into_another_organisation(
    two: tuple[Membership, Membership], how: str
) -> None:
    ada, eve = two
    attempts: dict[str, Callable[[], Any]] = {
        "insert": lambda: Membership.objects.create(
            organisation_id=eve.organisation_id, user=ada.user, roles=["admin"]
        ),
        "move": lambda: Membership.objects.filter(pk=ada.pk).update(
            organisation=eve.organisation_id
        ),
    }
    with as_server(), pytest.raises(ProgrammingError, match="row-level security"):
        with transaction.atomic():
            act_for_organisation(ada.organisation_id)
            attempts[how]()


@pytest.mark.django_db(transaction=True)
def test_a_connection_forgets_the_organisation_after_the_transaction() -> None:
    ada = User.objects.create_user("ada@example.com", "Ada", "correct horse battery")
    organisation = create_organisation("Ada Ltd", ada)
    with as_server():
        with transaction.atomic():
            act_for_organisation(organisation.pk)
            assert Organisation.objects.count() == 1
        assert Organisation.objects.count() == 0


@pytest.mark.django_db(transaction=True)
def test_a_setting_outside_a_transaction_is_an_error() -> None:
    with pytest.raises(RuntimeError, match="transaction"):
        show_invitation("x")


def test_every_table_with_an_organisation_has_a_policy() -> None:
    """Looks at the models and at the database, so that a new table can't be forgotten."""
    owned = {
        model._meta.db_table
        for model in apps.get_models()
        if model is Organisation
        or any(field.related_model is Organisation for field in model._meta.fields)
    }
    with connection.cursor() as cursor:
        cursor.execute(
            "SELECT table_name FROM information_schema.columns "
            "WHERE table_schema = 'public' AND column_name = 'organisation_id'"
        )
        owned |= {row[0] for row in cursor.fetchall()}
        cursor.execute(
            "SELECT c.relname FROM pg_class c JOIN pg_policy p ON p.polrelid = c.oid "
            "WHERE c.relrowsecurity"
        )
        protected = {row[0] for row in cursor.fetchall()}
    assert len(owned) >= 3
    assert owned == protected


# --- the server's account


@pytest.mark.parametrize(
    "statement",
    [
        "DELETE FROM accounts_user",
        "DELETE FROM tenancy_organisation",
        "TRUNCATE tenancy_membership",
        "ALTER TABLE tenancy_membership DISABLE ROW LEVEL SECURITY",
        "DROP POLICY own_organisation ON tenancy_membership",
        "DELETE FROM django_migrations",
        "SELECT * FROM auth_permission",
        "CREATE TABLE extra (id int)",
    ],
)
def test_the_server_cannot_do_more_than_it_needs(statement: str) -> None:
    with as_server(), pytest.raises(ProgrammingError):
        with transaction.atomic(), connection.cursor() as cursor:
            cursor.execute(statement)


def test_a_table_that_nobody_thought_about_stops_the_deployment(
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    fewer = {name: rights for name, rights in database.ACCESS.items() if name != "accounts_user"}
    monkeypatch.setattr(database, "ACCESS", fewer)
    with pytest.raises(ValueError, match="accounts_user"):
        database.prepare_server_account(ACCOUNT, "only-for-tests")


def test_the_server_does_not_start_as_the_owner() -> None:
    with pytest.raises(CommandError, match="every organisation"):
        call_command("check_database_account")
    with as_server():
        call_command("check_database_account", stdout=StringIO())


def test_the_owner_cannot_become_the_server_account() -> None:
    with pytest.raises(ValueError, match="must differ"):
        database.prepare_server_account(connection.settings_dict["USER"], "x")
