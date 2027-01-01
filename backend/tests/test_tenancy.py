import threading
from collections.abc import Iterator
from datetime import timedelta
from io import StringIO
from typing import Any
from uuid import uuid4

import pytest
from django.core.management import CommandError, call_command
from django.db import IntegrityError, connection
from django.test import Client
from django.urls import URLPattern, URLResolver, get_resolver
from django.utils import timezone

from apps.accounts.models import User
from apps.audit.models import AuditEvent
from apps.registry.models import AISystem
from apps.tenancy.models import Invitation, Membership, Organisation
from apps.tenancy.permissions import Role
from apps.tenancy.services import Refused, create_organisation, remove_member

from .conftest import as_server, without_number

pytestmark = pytest.mark.django_db

PASSWORD = "correct horse battery"
METHODS = ("get", "post", "put", "patch", "delete")


def person(name: str) -> User:
    return User.objects.create_user(f"{name.lower()}@example.com", name, PASSWORD)


def join(organisation: Organisation, name: str, *roles: Role) -> Membership:
    return Membership.objects.create(
        organisation=organisation, user=person(name), roles=[role.value for role in roles]
    )


def client_of(member: Membership | User) -> Client:
    client = Client()
    client.force_login(member.user if isinstance(member, Membership) else member)
    session = client.session
    session["signed_in_at"] = int(timezone.now().timestamp())
    session.save()
    return client


def send(client: Client, method: str, path: str, body: Any = None) -> Any:
    return getattr(client, method)(f"/api/v1/{path}", body or {}, content_type="application/json")


@pytest.fixture
def org() -> Organisation:
    return create_organisation("Northwind", person("Ada"))


@pytest.fixture
def admin(org: Organisation) -> Membership:
    return Membership.objects.get(organisation=org)


def routes(patterns: Any = None, start: str = "/") -> Iterator[str]:
    """Every address of the site, so that a new one can't be forgotten in the tests below."""
    for pattern in patterns or get_resolver().url_patterns:
        if isinstance(pattern, URLResolver):
            yield from routes(pattern.url_patterns, start + str(pattern.pattern))
        elif isinstance(pattern, URLPattern):
            yield start + str(pattern.pattern)


def fill(route: str, **ids: Any) -> str:
    for part in (
        "organisation_id",
        "member_id",
        "invitation_id",
        "system_id",
        "review_id",
        "risk_id",
        "condition_id",
    ):
        route = route.replace(f"<uuid:{part}>", str(ids.get(part, uuid4())))
    assert "<" not in route, f"Teach this test about the new part in {route}"
    return route


# --- isolation


def test_every_address_needs_a_session_unless_it_is_listed_here(client: Client) -> None:
    public = {
        "/api/v1/health",
        "/api/v1/session",
        "/api/v1/demo",
        "/api/v1/password-reset",
        "/api/v1/password-reset/preview",
        "/api/v1/invitations/preview",
        "/api/v1/invitations/accept",
    }
    found = set(routes())
    assert public < found
    for route in found - public:
        for method in METHODS:
            assert getattr(client, method)(fill(route)).status_code == 401, route


def test_another_organisation_looks_as_if_it_did_not_exist(
    org: Organisation, admin: Membership
) -> None:
    invitation = Invitation.objects.create(
        organisation=org,
        email="new@example.com",
        roles=[Role.REVIEWER.value],
        token_hash="x",
        expires_at=timezone.now() + timedelta(days=1),
    )
    create_organisation("Elsewhere", person("Eve"))
    eve = client_of(User.objects.get(email="eve@example.com"))
    system = AISystem.objects.create(organisation=org, name="Chatbot", stage="in_use")
    ids = {"member_id": admin.pk, "invitation_id": invitation.pk, "system_id": system.pk}
    scoped = [route for route in routes() if "<uuid:organisation_id>" in route]
    assert len(scoped) >= 4

    for route in scoped:
        for method in METHODS:
            call = getattr(eve, method)
            real = call(fill(route, organisation_id=org.pk, **ids))
            invented = call(fill(route, **ids))
            assert real.status_code == 404, (method, route)
            assert without_number(real) == without_number(invented)
    assert Membership.objects.filter(pk=admin.pk).exists()
    assert Invitation.objects.filter(pk=invitation.pk).exists()


def test_records_of_another_organisation_are_not_found_from_your_own(admin: Membership) -> None:
    """Eve is an administrator, but the record in the address belongs to someone else."""
    other = create_organisation("Elsewhere", person("Eve"))
    eve = client_of(Membership.objects.get(organisation=other))
    path = f"organisations/{other.pk}/members/{admin.pk}"
    assert send(eve, "delete", path).status_code == 404
    assert send(eve, "patch", path, {"roles": ["auditor"]}).status_code == 404
    admin.refresh_from_db()
    assert admin.roles == ["admin"]
    system = AISystem.objects.create(
        organisation=admin.organisation, name="Chatbot", stage="in_use"
    )
    path = f"organisations/{other.pk}/systems/{system.pk}"
    assert send(eve, "get", path).status_code == 404
    assert send(eve, "put", f"{path}/owner", {"owner_id": None}).status_code == 404


def test_a_person_sees_only_their_own_organisations(org: Organisation, admin: Membership) -> None:
    create_organisation("Elsewhere", person("Eve"))
    body = send(client_of(admin), "get", "organisations").json()
    assert [entry["name"] for entry in body] == ["Northwind"]
    assert body[0]["roles"] == ["admin"]
    assert "manage_members" in body[0]["allowed_actions"]
    assert "decide_review" not in body[0]["allowed_actions"]


def test_a_removed_member_loses_access_at_once(org: Organisation, admin: Membership) -> None:
    ben = join(org, "Ben", Role.REVIEWER)
    client = client_of(ben)
    path = f"organisations/{org.pk}/members"
    assert send(client, "get", path).status_code == 200
    assert send(client_of(admin), "delete", f"{path}/{ben.pk}").status_code == 204
    assert send(client, "get", path).status_code == 404


# --- members


@pytest.mark.parametrize("role", [role for role in Role if role != Role.ADMIN])
def test_only_administrators_manage_members(
    org: Organisation, admin: Membership, role: Role
) -> None:
    client = client_of(join(org, "Ben", role))
    base = f"organisations/{org.pk}"

    members = send(client, "get", f"{base}/members")
    assert [(m["name"], m["is_you"]) for m in members.json()] == [("Ada", False), ("Ben", True)]

    refused = [
        ("patch", f"{base}/members/{admin.pk}", {"roles": ["auditor"]}),
        ("delete", f"{base}/members/{admin.pk}", {}),
        ("get", f"{base}/invitations", {}),
        ("post", f"{base}/invitations", {"email": "x@example.com", "roles": ["admin"]}),
        ("delete", f"{base}/invitations/{uuid4()}", {}),
    ]
    for method, path, body in refused:
        assert send(client, method, path, body).status_code == 403, (method, path)


def test_roles_can_be_changed(org: Organisation, admin: Membership) -> None:
    ben = join(org, "Ben", Role.CONTRIBUTOR)
    path = f"organisations/{org.pk}/members/{ben.pk}"
    answer = send(client_of(admin), "patch", path, {"roles": ["approver", "reviewer", "approver"]})
    assert answer.json()["roles"] == ["reviewer", "approver"]


@pytest.mark.parametrize("roles", [[], ["auditor", "reviewer"], ["owner"], "admin", None])
def test_impossible_roles_are_refused(org: Organisation, admin: Membership, roles: Any) -> None:
    ben = join(org, "Ben", Role.CONTRIBUTOR)
    path = f"organisations/{org.pk}/members/{ben.pk}"
    assert send(client_of(admin), "patch", path, {"roles": roles}).status_code == 400
    ben.refresh_from_db()
    assert ben.roles == ["contributor"]


@pytest.mark.parametrize("roles", [[], ["auditor", "reviewer"], ["owner"]])
def test_the_database_refuses_impossible_roles_too(admin: Membership, roles: list[str]) -> None:
    with pytest.raises(IntegrityError):
        Membership.objects.filter(pk=admin.pk).update(roles=roles)


def test_nobody_changes_their_own_roles(org: Organisation, admin: Membership) -> None:
    join(org, "Ben", Role.ADMIN)
    path = f"organisations/{org.pk}/members/{admin.pk}"
    answer = send(client_of(admin), "patch", path, {"roles": ["admin", "approver"]})
    assert answer.status_code == 400
    assert "your own roles" in answer.json()["detail"]


def test_the_last_administrator_stays(org: Organisation, admin: Membership) -> None:
    ben = join(org, "Ben", Role.REVIEWER)
    path = f"organisations/{org.pk}/members"
    assert send(client_of(admin), "delete", f"{path}/{admin.pk}").status_code == 400

    # With a second one, the first may leave. Then the second is the last.
    Membership.objects.filter(pk=ben.pk).update(roles=["admin"])
    assert send(client_of(admin), "delete", f"{path}/{admin.pk}").status_code == 204
    assert send(client_of(ben), "delete", f"{path}/{ben.pk}").status_code == 400


def test_everyone_else_may_leave(org: Organisation, admin: Membership) -> None:
    ben = join(org, "Ben", Role.AUDITOR)
    path = f"organisations/{org.pk}/members/{ben.pk}"
    assert send(client_of(ben), "delete", path).status_code == 204
    assert User.objects.filter(pk=ben.user_id).exists()


@pytest.mark.django_db(transaction=True)
def test_two_administrators_cannot_both_leave_at_the_same_moment() -> None:
    org = create_organisation("Northwind", person("Ada"))
    join(org, "Ben", Role.ADMIN)
    start = threading.Barrier(2)
    outcomes: list[str] = []

    def leave(member: Membership) -> None:
        start.wait()
        try:
            remove_member(member, member.pk)
            outcomes.append("left")
        except Refused:
            outcomes.append("refused")
        finally:
            connection.close()

    threads = [
        threading.Thread(target=leave, args=(member,))
        for member in Membership.objects.filter(organisation=org)
    ]
    for thread in threads:
        thread.start()
    for thread in threads:
        thread.join(timeout=10)
    assert sorted(outcomes) == ["left", "refused"]


# --- invitations


@pytest.fixture
def token(org: Organisation, admin: Membership) -> str:
    body = {"email": "New@Example.com", "roles": ["reviewer"]}
    answer = send(client_of(admin), "post", f"organisations/{org.pk}/invitations", body)
    assert answer.status_code == 201
    return str(answer.json()["token"])


def accept(client: Client, token: str, **body: str) -> Any:
    return send(client, "post", "invitations/accept", {"token": token, **body})


def test_a_new_person_joins_and_is_signed_in(client: Client, org: Organisation, token: str) -> None:
    preview = send(client, "post", "invitations/preview", {"token": token}).json()
    assert preview == {
        "organisation": "Northwind",
        "email": "new@example.com",
        "roles": ["reviewer"],
        "has_account": False,
    }

    answer = accept(client, token, name="Nia", password=PASSWORD)

    assert answer.json() == {"organisation_id": str(org.pk)}
    assert client.get("/api/v1/session").json()["user"]["name"] == "Nia"
    assert send(client, "get", "organisations").json()[0]["roles"] == ["reviewer"]
    # The link works once.
    assert accept(Client(), token, name="Nia", password=PASSWORD).status_code == 404


def test_the_invited_person_needs_a_name_and_a_good_password(client: Client, token: str) -> None:
    assert "name" in accept(client, token, password=PASSWORD).json()["fields"]
    assert "password" in accept(client, token, name="Nia", password="short").json()["fields"]
    assert not User.objects.filter(email="new@example.com").exists()
    assert Invitation.objects.exists()


def test_someone_with_an_account_has_to_sign_in_first(client: Client, token: str) -> None:
    """Otherwise the link would be a way into an account that already exists."""
    nia = User.objects.create_user("new@example.com", "Nia", "their own long password")
    assert send(client, "post", "invitations/preview", {"token": token}).json()["has_account"]

    refused = accept(client, token, name="Mallory", password=PASSWORD)
    assert refused.status_code == 400
    assert client.get("/api/v1/session").json()["user"] is None
    nia.refresh_from_db()
    assert nia.check_password("their own long password")

    assert accept(client_of(nia), token).status_code == 200


def test_an_invitation_is_for_one_address_only(admin: Membership, token: str) -> None:
    mallory = client_of(person("Mallory"))
    answer = accept(mallory, token)
    assert answer.status_code == 400
    assert "new@example.com" in answer.json()["detail"]
    assert send(mallory, "get", "organisations").json() == []


def test_expired_withdrawn_and_invented_links_look_the_same(
    client: Client, org: Organisation, admin: Membership, token: str
) -> None:
    invented = accept(client, "invented", name="Nia", password=PASSWORD)
    Invitation.objects.update(expires_at=timezone.now() - timedelta(seconds=1))
    expired = accept(client, token, name="Nia", password=PASSWORD)
    pk = Invitation.objects.get().pk
    path = f"organisations/{org.pk}/invitations/{pk}"
    assert send(client_of(admin), "delete", path).status_code == 204
    withdrawn = accept(client, token, name="Nia", password=PASSWORD)

    assert {answer.status_code for answer in (invented, expired, withdrawn)} == {404}
    first = without_number(invented)
    assert without_number(expired) == without_number(withdrawn) == first


def test_inviting_again_replaces_the_first_link(
    client: Client, org: Organisation, admin: Membership, token: str
) -> None:
    body = {"email": "new@example.com", "roles": ["approver"]}
    path = f"organisations/{org.pk}/invitations"
    second = send(client_of(admin), "post", path, body).json()["token"]
    assert accept(client, token, name="Nia", password=PASSWORD).status_code == 404
    assert accept(client, second, name="Nia", password=PASSWORD).status_code == 200


def test_the_token_is_shown_once_and_never_stored(
    org: Organisation, admin: Membership, token: str
) -> None:
    listed = send(client_of(admin), "get", f"organisations/{org.pk}/invitations")
    assert token not in listed.content.decode()
    assert token not in str(list(Invitation.objects.values()))


def test_a_member_cannot_be_invited(org: Organisation, admin: Membership) -> None:
    body = {"email": "ADA@example.com", "roles": ["approver"]}
    answer = send(client_of(admin), "post", f"organisations/{org.pk}/invitations", body)
    assert answer.status_code == 400
    assert "already a member" in answer.json()["detail"]


# --- the command


def test_create_organisation_command() -> None:
    ada = person("Ada")
    call_command("create_organisation", "Northwind", "ADA@example.com", stdout=StringIO())
    assert Membership.objects.get(user=ada).roles == ["admin"]
    with pytest.raises(CommandError, match="create_account"):
        call_command("create_organisation", "Northwind", "nobody@example.com")
    with pytest.raises(CommandError, match="characters"):
        call_command("create_organisation", " ", "ada@example.com")


# --- an organisation whose administrator has no account yet


def test_a_command_starts_an_organisation_with_a_link_instead_of_a_password(
    client: Client,
) -> None:
    out = StringIO()
    with as_server():
        call_command(
            "start_organisation", "Northwind", "Ada@Example.com", "https://x.test/", stdout=out
        )
    link = out.getvalue().splitlines()[0]
    assert link.startswith("https://x.test/invitation#")

    token = link.partition("#")[2]
    answer = send(
        client, "post", "invitations/accept", {"token": token, "name": "Ada", "password": PASSWORD}
    )
    assert answer.status_code == 200
    member = Membership.objects.get(user__email="ada@example.com")
    assert (member.organisation.name, member.roles) == ("Northwind", [Role.ADMIN])
    events = AuditEvent.objects.filter(organisation=member.organisation).order_by("created_at")
    assert {event.event for event in events} == {
        "organisation.created",
        "invitation.created",
        "member.joined",
        "account.signed_in",
    }


@pytest.mark.parametrize(
    "arguments",
    [
        ("  ", "ada@example.com", "https://x.test"),
        ("Northwind", "ada", "https://x.test"),
        ("Northwind", "ada@example.com", "x.test"),
    ],
)
def test_that_command_checks_what_it_is_given(arguments: tuple[str, str, str]) -> None:
    with pytest.raises(CommandError):
        call_command("start_organisation", *arguments)
    assert not Organisation.objects.exists()
