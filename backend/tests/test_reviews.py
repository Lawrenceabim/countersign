import threading
from datetime import timedelta
from typing import Any

import pytest
from django.db import IntegrityError, ProgrammingError, connection, transaction
from django.test import Client
from django.utils import timezone

from apps.audit.models import AuditEvent
from apps.registry.models import AISystem
from apps.registry.services import Outdated, describe_system
from apps.reviews.models import Kind, Review, Risk, State, Step
from apps.reviews.services import MOVES, start_review, submit_review
from apps.tenancy.models import Membership, Organisation
from apps.tenancy.permissions import Role
from apps.tenancy.services import Refused, create_organisation

from .test_registry import TEXTS, make
from .test_tenancy import client_of, join, person, send

pytestmark = pytest.mark.django_db

ANSWERS = {
    "need": "Reading 4,000 applications by hand takes weeks.",
    "oversight": "A recruiter reads every rejection.",
    "limits": "Weak with career breaks.",
    "informed": "The job advert says so.",
}
SCREENING = {
    "is_ai": ["yes"],
    "in_eu": ["yes"],
    "excluded": ["no"],
    "provider": ["no"],
    "practice": ["none"],
    "product": ["no"],
    "area": ["work"],
    "profiling": ["yes"],
    "minor": ["no"],
    "documented": ["no"],
    "public": ["no"],
    "talks": ["no"],
    "fakes": ["no"],
    "publishes": ["no"],
}
SAFE = {"status": "in_place", "note": "", "evidence": []}
RISK = {
    "harm": "Suitable people are sorted out.",
    "who": "Applicants with career breaks",
    "severity": "serious",
    "treatment": "",
}


@pytest.fixture
def org() -> Organisation:
    return create_organisation("Northwind", person("Ada"))


@pytest.fixture
def owner(org: Organisation) -> Membership:
    return join(org, "Olga", Role.CONTRIBUTOR)


@pytest.fixture
def system(owner: Membership) -> AISystem:
    return make(owner, owner)


@pytest.fixture
def reviewer(org: Organisation) -> Membership:
    return join(org, "Rita", Role.REVIEWER)


class Desk:
    """One person at the page of a review. Like the site, it sends the revision that it saw."""

    def __init__(self, member: Membership, review_id: Any) -> None:
        self.client: Client = client_of(member)
        self.path = f"organisations/{member.organisation_id}/reviews/{review_id}"
        self.look()

    def look(self) -> Any:
        self.seen = send(self.client, "get", self.path).json()
        return self.seen

    def do(self, method: str, rest: str, **body: Any) -> Any:
        body = {"based_on": self.seen["revision"], **body}
        answer = send(self.client, method, f"{self.path}/{rest}", body)
        if answer.status_code < 300:
            self.seen = answer.json()
        return answer

    def write(self) -> None:
        assert self.do("put", "assessment", **ANSWERS).status_code == 200
        assert self.do("put", "screening", answers=SCREENING).status_code == 200
        # Straight into the database, because there are many. tests/test_safeguards.py uses the API.
        known = {one["id"]: {**SAFE} for one in self.seen["safeguards"]}
        Review.objects.filter(pk=self.seen["id"]).update(safeguards=known)
        assert self.do("post", "risks", **RISK).status_code == 201

    def submit(self) -> Any:
        return self.do("post", "submit", version=self.seen["description"]["number"])

    def classify(self, level: str = "high", reason: str = "") -> Any:
        return self.do("post", "classification", level=level, reason=reason)

    def decide(self, **other: Any) -> Any:
        body = {
            "outcome": "approved",
            "reason": "People decide.",
            "valid_until": in_days(365),
            "conditions": [],
        }
        return self.do("post", "decision", **{**body, **other})


def in_days(days: int) -> str:
    return (timezone.now().date() + timedelta(days=days)).isoformat()


@pytest.fixture
def desk(owner: Membership, system: AISystem) -> Desk:
    return Desk(owner, start_review(owner, system.pk).pk)


def test_from_the_start_to_the_second_submission(
    desk: Desk, owner: Membership, reviewer: Membership, system: AISystem
) -> None:
    assert desk.seen["state"] == "draft"
    assert desk.seen["missing"] == [
        "need",
        "oversight",
        "limits",
        "informed",
        "screening",
        "safeguards",
        "risks",
    ]
    early = desk.submit()
    assert (early.status_code, early.json()["code"]) == (400, "incomplete")

    desk.write()
    assert desk.submit().status_code == 200
    assert (desk.seen["state"], desk.seen["moves"]) == ("in_review", [])

    rita = Desk(reviewer, desk.seen["id"])
    assert rita.seen["moves"] == ["return", "classify"]
    assert rita.do("post", "return", note=" ").status_code == 400
    assert rita.do("post", "return", note="Who checks the checkers?").status_code == 200

    desk.look()
    assert (desk.seen["state"], desk.seen["moves"]) == (
        "changes_requested",
        ["edit", "submit", "withdraw"],
    )
    better = {**ANSWERS, "oversight": "Two recruiters read every rejection."}
    desk.do("put", "assessment", **better)
    desk.submit()

    second, back, first = desk.seen["steps"]
    assert [step["kind"] for step in (first, back, second)] == [
        "submitted",
        "returned",
        "submitted",
    ]
    assert (back["by"], back["note"], back["content"]) == ("Rita", "Who checks the checkers?", None)
    # What Rita read the first time is still there.
    assert first["content"].pop("classification")["level"] == "high"
    assert {one["status"] for one in first["content"].pop("safeguards")} == {"in_place"}
    assert first["content"] == {**ANSWERS, "risks": [RISK]}
    assert second["content"]["oversight"] == better["oversight"]

    log = AuditEvent.objects.filter(event__startswith="review.").order_by("created_at")
    assert [entry.event for entry in log] == [
        "review.started",
        "review.assessed",
        "review.screened",
        "review.risk_added",
        "review.submitted",
        "review.returned",
        "review.assessed",
        "review.submitted",
    ]
    # The log names the parts, and never repeats what somebody wrote.
    assert "recruiter" not in str([entry.changes for entry in log])


def test_nobody_edits_what_a_reviewer_is_reading(desk: Desk, reviewer: Membership) -> None:
    desk.write()
    desk.submit()
    risk = desk.seen["risks"][0]["id"]
    for person_at in (desk, Desk(reviewer, desk.seen["id"])):
        for method, rest, body in (
            ("put", "assessment", ANSWERS),
            ("post", "risks", RISK),
            ("put", "screening", {"answers": SCREENING}),
            ("put", f"risks/{risk}", RISK),
            ("post", "withdraw", {"note": ""}),
        ):
            answer = person_at.do(method, rest, **body)
            assert (answer.status_code, answer.json()["code"]) == (400, "wrong_state"), rest
        address = f"{person_at.path}/risks/{risk}?based_on={person_at.seen['revision']}"
        assert send(person_at.client, "delete", address).json()["code"] == "wrong_state"


@pytest.mark.parametrize("state", list(State))
def test_every_move_in_every_state(
    desk: Desk, owner: Membership, reviewer: Membership, state: State
) -> None:
    """The offered moves are exactly those that the plan draws. The rest is refused."""
    desk.write()
    if state != State.DRAFT:
        desk.submit()
    rita = Desk(reviewer, desk.seen["id"])
    if state in (State.CHANGES_REQUESTED, State.WITHDRAWN):
        rita.do("post", "return", note="Why?")
    if state == State.DECIDED:
        rita.classify()
        paul = Desk(join(owner.organisation, "Paul", Role.APPROVER), desk.seen["id"])
        assert paul.decide().status_code == 200
    if state == State.WITHDRAWN:
        rita.do("post", "withdraw", note="")
    desk.look()
    rita.look()
    assert desk.seen["state"] == state
    writing = state in (State.DRAFT, State.CHANGES_REQUESTED)
    assert desk.seen["moves"] == (["edit", "submit", "withdraw"] if writing else [])
    expected = ["edit", "withdraw"] if writing else []
    if state == State.IN_REVIEW:
        expected = ["return", "classify"]
    assert rita.seen["moves"] == expected
    assert len(MOVES) == 7


@pytest.mark.parametrize(
    ("role", "offered"),
    [
        (Role.CONTRIBUTOR, {"draft": [], "in_review": []}),
        (Role.REVIEWER, {"draft": ["edit", "withdraw"], "in_review": ["return", "classify"]}),
        (Role.APPROVER, {"draft": [], "in_review": ["return", "reject"]}),
        (Role.AUDITOR, {"draft": [], "in_review": []}),
        (Role.ADMIN, {"draft": [], "in_review": []}),
    ],
)
def test_who_may_do_what(
    desk: Desk, org: Organisation, role: Role, offered: dict[str, list[str]]
) -> None:
    other = Desk(join(org, "Ben", role), desk.seen["id"])
    for state in ("draft", "in_review"):
        if state == "in_review":
            desk.write()
            desk.submit()
        other.look()
        assert other.seen["moves"] == offered[state]
        for move, method, rest, body in (
            ("edit", "put", "assessment", ANSWERS),
            ("submit", "post", "submit", {"version": 1}),
            ("edit", "put", "screening", {"answers": SCREENING}),
            ("classify", "post", "classification", {"level": "high", "reason": ""}),
            ("return", "post", "return", {"note": "Why?"}),
        ):
            if move not in offered[state]:
                expected = 400 if move in {*offered["draft"], *offered["in_review"]} else 403
                assert other.do(method, rest, **body).status_code == expected, move


def test_who_may_start_a_review_and_only_one_at_a_time(
    org: Organisation, owner: Membership, system: AISystem
) -> None:
    address = f"organisations/{org.pk}/systems/{system.pk}/reviews"
    for role in (Role.CONTRIBUTOR, Role.APPROVER, Role.AUDITOR, Role.ADMIN):
        client = client_of(join(org, role.value, role))
        assert send(client, "get", address).json() == {"reviews": [], "may_start": False}
        assert send(client, "post", address).status_code == 403
    client = client_of(owner)
    assert send(client, "get", address).json()["may_start"]
    made = send(client, "post", address)
    assert made.status_code == 201
    again = send(client, "post", address)
    assert (again.status_code, again.json()["code"]) == (400, "already_open")

    Desk(owner, made.json()["id"]).do("post", "withdraw", note="Bought something else.")
    assert send(client, "get", address).json()["may_start"]
    AISystem.objects.filter(pk=system.pk).update(stage="retired")
    assert not send(client, "get", address).json()["may_start"]
    assert send(client, "post", address).json()["code"] == "system_retired"


def test_the_list_says_what_happened_last(desk: Desk, org: Organisation) -> None:
    address = f"organisations/{org.pk}/reviews"
    (row,) = send(desk.client, "get", address).json()
    assert (row["system_name"], row["started_by"], row["last_step"]) == (
        "CV screening",
        "Olga",
        None,
    )
    desk.write()
    desk.submit()
    (row,) = send(desk.client, "get", address).json()
    assert (row["state"], row["last_step"]["kind"], row["last_step"]["by"]) == (
        "in_review",
        "submitted",
        "Olga",
    )


def test_an_outdated_page_cannot_change_anything(desk: Desk, reviewer: Membership) -> None:
    desk.write()
    rita = Desk(reviewer, desk.seen["id"])
    risk = rita.seen["risks"][0]["id"]
    assert rita.do("put", f"risks/{risk}", **{**RISK, "severity": "severe"}).status_code == 200

    for method, rest, body in (
        ("put", "assessment", {**ANSWERS, "need": "Other"}),
        ("put", f"risks/{risk}", RISK),
        ("post", "submit", {"version": 1}),
        ("post", "withdraw", {"note": ""}),
    ):
        late = desk.do(method, rest, **body)
        assert (late.status_code, late.json()["code"]) == (409, "outdated"), rest
    late = send(desk.client, "delete", f"{desk.path}/risks/{risk}?based_on=1")
    assert late.status_code == 409
    assert desk.look()["risks"][0]["severity"] == "severe"
    gone = f"{desk.path}/risks/{risk}?based_on={desk.seen['revision']}"
    assert send(desk.client, "delete", gone).json()["risks"] == []


def test_a_review_is_about_the_description_that_was_sent(
    desk: Desk, owner: Membership, system: AISystem
) -> None:
    desk.write()
    newer = {**TEXTS, "model": "Hirely 2"}
    describe_system(owner, system.pk, based_on=1, reason="", **newer)
    # The owner hasn't seen version 2 on this page yet, so they can't answer for it.
    assert desk.submit().json()["code"] == "outdated"
    assert desk.look()["description"]["number"] == 2
    desk.submit()

    describe_system(owner, system.pk, based_on=2, reason="", **{**newer, "model": "Hirely 3"})
    desk.look()
    assert (desk.seen["description"]["model"], desk.seen["latest_version"]) == ("Hirely 2", 3)


def test_saving_the_same_again_changes_nothing(desk: Desk) -> None:
    desk.write()
    before = desk.seen["revision"]
    desk.do("put", "assessment", **ANSWERS)
    desk.do("put", "screening", answers=SCREENING)
    desk.do("put", f"risks/{desk.seen['risks'][0]['id']}", **RISK)
    assert desk.seen["revision"] == before


@pytest.mark.django_db(transaction=True)
@pytest.mark.parametrize("what", ["start", "submit"])
def test_two_people_at_the_same_moment(what: str) -> None:
    org = create_organisation("Northwind", person("Ada"))
    owner = join(org, "Olga", Role.CONTRIBUTOR)
    system = make(owner, owner)
    review: Review | None = None
    if what == "submit":
        review = start_review(owner, system.pk)
        Desk(owner, review.pk).write()
        review.refresh_from_db()
    start = threading.Barrier(2)
    outcomes: list[str] = []

    def act() -> None:
        start.wait()
        try:
            if review:
                submit_review(owner, review.pk, based_on=review.revision, version=1)
            else:
                start_review(owner, system.pk)
            outcomes.append("done")
        except (Refused, Outdated):
            outcomes.append("refused")
        finally:
            connection.close()

    threads = [threading.Thread(target=act) for _ in range(2)]
    for thread in threads:
        thread.start()
    for thread in threads:
        thread.join(timeout=10)
    assert sorted(outcomes) == ["done", "refused"]


def test_another_organisation_finds_nothing(desk: Desk, system: AISystem) -> None:
    desk.write()
    risk = desk.seen["risks"][0]["id"]
    other = create_organisation("Contoso", person("Eve"))
    rolf = client_of(join(other, "Rolf", Role.REVIEWER))
    # Rolf uses the address of his own organisation with the numbers of the other one.
    mine = f"organisations/{other.pk}"
    based = {"based_on": desk.seen["revision"]}
    for method, rest, body in (
        ("get", f"systems/{system.pk}/reviews", {}),
        ("post", f"systems/{system.pk}/reviews", {}),
        ("get", f"reviews/{desk.seen['id']}", {}),
        ("put", f"reviews/{desk.seen['id']}/assessment", {**ANSWERS, **based}),
        ("put", f"reviews/{desk.seen['id']}/risks/{risk}", {**RISK, **based}),
        ("post", f"reviews/{desk.seen['id']}/return", {"note": "x", **based}),
    ):
        assert send(rolf, method, f"{mine}/{rest}", body).status_code == 404, rest
    assert send(rolf, "get", f"{mine}/reviews").json() == []


# --- what the database refuses by itself


def test_nothing_points_into_another_organisation(desk: Desk, owner: Membership) -> None:
    other = create_organisation("Contoso", person("Eve"))
    eve = Membership.objects.get(organisation=other)
    theirs = make(eve)
    review = Review.objects.get(pk=desk.seen["id"])
    with pytest.raises(IntegrityError, match="review_system_same_org"), transaction.atomic():
        Review.objects.create(
            organisation=other, system=review.system, started_by=eve.user, state=State.WITHDRAWN
        )
    with pytest.raises(IntegrityError, match="risk_review_same_org"), transaction.atomic():
        Risk.objects.create(organisation=other, review=review, **RISK)
    for organisation, version in (
        (other, theirs.versions.get()),
        (review.organisation, theirs.versions.get()),
    ):
        with pytest.raises(IntegrityError, match="_same_organisation"), transaction.atomic():
            Step.objects.create(
                organisation=organisation,
                review=review,
                number=1,
                kind=Kind.WITHDRAWN,
                by=owner.user,
                version=version,
            )


def test_not_even_the_owner_of_the_table_can_change_a_step(desk: Desk) -> None:
    desk.write()
    desk.submit()
    for statement in ("UPDATE reviews_step SET note = 'x'", "DELETE FROM reviews_step"):
        with pytest.raises(ProgrammingError, match="final"):
            with transaction.atomic(), connection.cursor() as cursor:
                cursor.execute(statement)


def test_the_database_allows_one_open_review_and_wants_a_reason(
    desk: Desk, owner: Membership, system: AISystem
) -> None:
    with pytest.raises(IntegrityError, match="review_one_open"), transaction.atomic():
        Review.objects.create(
            organisation=system.organisation, system=system, started_by=owner.user
        )
    step = {
        "organisation": system.organisation,
        "review_id": desk.seen["id"],
        "number": 1,
        "by": owner.user,
        "version": system.versions.get(),
    }
    with pytest.raises(IntegrityError, match="step_return_has_reason"), transaction.atomic():
        Step.objects.create(kind=Kind.RETURNED, **step)
    with pytest.raises(IntegrityError, match="step_submission_has_content"), transaction.atomic():
        Step.objects.create(kind=Kind.SUBMITTED, **step)
