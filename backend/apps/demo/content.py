"""The demo: one invented insurance company with six AI systems in different situations.

It uses the same functions as the site, so the demo follows the same rules and its audit log is
real. No person, company or document in it exists.
"""

from datetime import date, timedelta
from typing import Any

from django.db import transaction
from django.utils import timezone

from apps.accounts.models import User
from apps.audit.services import Event, record
from apps.classification.controls import CONTROLS
from apps.registry.models import AISystem, Stage
from apps.registry.services import describe_system, register_system
from apps.reviews.models import Condition, Review
from apps.reviews.services import (
    add_risk,
    answer_screening,
    classify_review,
    complete_condition,
    decide_review,
    return_review,
    set_safeguard,
    start_review,
    submit_review,
    write_assessment,
)
from apps.tenancy.models import Membership
from apps.tenancy.permissions import Role
from apps.tenancy.services import create_organisation

NAME = "Linden Insurance (demo)"
# The answers for a harmless system. Each system below only names what differs.
PLAIN = {
    "is_ai": ["yes"],
    "in_eu": ["yes"],
    "excluded": ["no"],
    "provider": ["no"],
    "practice": ["none"],
    "product": ["no"],
    "area": ["none"],
    "talks": ["no"],
    "fakes": ["no"],
    "publishes": ["no"],
}
HIRING = {
    "area": ["work"],
    "profiling": ["yes"],
    "minor": ["no"],
    "documented": ["no"],
    "public": ["no"],
}
DOCUMENTS = "https://documents.example.com/"


def _person(name: str, **more: Any) -> User:
    email = f"{name.split()[0].lower()}@linden.example.com"
    user = User(email=email, name=name, **more)
    # Nobody can sign in with a password, and there is none to find out.
    user.set_unusable_password()
    user.save()
    return user


def _days(days: int) -> date:
    return timezone.now().date() + timedelta(days=days)


class _Case:
    """One review. It always works with the newest revision, as one person after the other would."""

    def __init__(self, owner: Membership, system: AISystem) -> None:
        self.owner = owner
        self.id = start_review(owner, system.pk).pk

    def do(self, service: Any, actor: Membership, /, **values: Any) -> None:
        now = Review.objects.get(pk=self.id)
        service(actor, self.id, based_on=now.revision, **values)

    def write(
        self,
        answers: dict[str, str],
        screening: dict[str, list[str]],
        risks: list[tuple[str, str, str, str]],
        safeguards: dict[str, tuple[str, str, str]],
    ) -> None:
        """`safeguards` has a status, a note and the name of a document for each id."""
        self.do(write_assessment, self.owner, **answers)
        self.do(answer_screening, self.owner, answers={**PLAIN, **screening})
        for harm, who, severity, treatment in risks:
            self.do(
                add_risk, self.owner, harm=harm, who=who, severity=severity, treatment=treatment
            )
        for control in (one for one in CONTROLS if one.id in safeguards):
            status, note, document = safeguards[control.id]
            link = {"title": document, "url": f"{DOCUMENTS}{control.id}?version=1"}
            self.do(
                set_safeguard,
                self.owner,
                control=control.id,
                status=status,
                note=note,
                evidence=[link] if document else [],
            )

    def send(self) -> None:
        review = Review.objects.get(pk=self.id)
        number = review.system.versions.count()
        self.do(submit_review, self.owner, version=number)


@transaction.atomic
def create_demo() -> bool:
    """True if it was made now, and False if there already is one."""
    if User.objects.filter(is_demo=True).exists():
        return False
    nora = _person("Nora Feld")
    organisation = create_organisation(NAME, nora)
    admin = Membership.objects.get(organisation=organisation)

    def join(user: User, role: Role) -> Membership:
        member = Membership.objects.create(organisation=organisation, user=user, roles=[role.value])
        record(
            Event.MEMBER_JOINED,
            organisation_id=organisation.pk,
            actor_id=user.pk,
            record_id=member.pk,
            person_id=user.pk,
            changes={"roles": (None, [role.value])},
        )
        return member

    emil = join(_person("Emil Brandt"), Role.CONTRIBUTOR)
    sofia = join(_person("Sofia Marin"), Role.CONTRIBUTOR)
    jonas = join(_person("Jonas Vale"), Role.REVIEWER)
    amara = join(_person("Amara Lind"), Role.APPROVER)
    join(_person("Visitor", is_demo=True), Role.AUDITOR)

    _hiring(admin, emil, jonas, amara)
    _chatbot(sofia, jonas, amara)
    _invoices(emil, jonas, amara)
    _claims(sofia, jonas)
    _moods(emil, jonas, amara)
    register_system(
        admin,
        name="Marketing Image Maker",
        stage=Stage.IN_USE,
        in_use_since=None,
        owner_id=None,
        purpose="Makes pictures for brochures and the website.",
        vendor="Pixelry",
        model="",
        data_used="",
        people="",
        regions="",
    )
    return True


def _hiring(admin: Membership, emil: Membership, jonas: Membership, amara: Membership) -> None:
    """High risk, sent back once, then approved with two conditions. One is overdue."""
    system = register_system(
        admin,
        name="CV Screening Assistant",
        stage=Stage.IN_USE,
        in_use_since=_days(-200),
        owner_id=emil.pk,
        purpose="Ranks job applications, so that recruiters read the best matches first.",
        vendor="Hirely",
        model="Hirely Rank 2",
        data_used="Name, work history, education and skills from the CV.",
        people="Everyone who applies for a job. About 4,000 people a year.",
        regions="Germany and Austria",
    )
    case = _Case(emil, system)
    answers = {
        "need": "Two recruiters read 4,000 applications by hand. Good people wait for weeks.",
        "oversight": "A recruiter checks the results.",
        "limits": "Weaker with gaps in a work history. The vendor tested it in the US only.",
        "informed": "The job advert and the form say that software sorts the applications.",
    }
    case.write(
        answers,
        HIRING,
        [
            (
                "Suitable people are ranked too low because of gaps in their work history.",
                "Parents, carers and people who were ill",
                "serious",
                "A recruiter also reads the last fifty applications in every round.",
            ),
            (
                "Applicants never learn why they were ranked low.",
                "All applicants",
                "minor",
                "",
            ),
        ],
        {
            "instructions": ("in_place", "Used only to sort, never to reject.", "HR handbook 7"),
            "oversight": ("planned", "Train both recruiters to question the ranking.", ""),
            "inputs": ("in_place", "Photos and dates of birth are removed first.", "Data sheet"),
            "monitoring": ("in_place", "HR looks at the results every month.", ""),
            "incidents": ("in_place", "Emil Brandt tells the vendor within a day.", ""),
            "logs": ("in_place", "The vendor keeps them for a year.", "Hirely contract, part 9"),
            "workers": ("in_place", "The works council agreed.", "Minutes of the works council"),
            "privacy": ("in_place", "", "Data protection assessment"),
            "informed": ("in_place", "", "Text of the application form"),
            "literacy": ("in_place", "A half-day course for HR.", "List of participants"),
            "fairness": ("missing", "Nobody has tested it with our own applications.", ""),
            "vendor": ("in_place", "", "Vendor check: Hirely"),
            "retirement": ("in_place", "Recruiters can sort by date at any time.", ""),
        },
    )
    case.send()
    case.do(return_review, jonas, note="Who checks the results, and can they change them?")
    better = "A recruiter reads every application before a rejection and can change the order."
    case.do(write_assessment, emil, **{**answers, "oversight": better})
    case.send()
    case.do(classify_review, jonas, level="high", reason="It decides who is invited first.")
    case.do(
        decide_review,
        amara,
        outcome="approved",
        reason="No application is rejected without a person. The ranking only changes the order.",
        valid_until=_days(360),
        conditions=[
            {
                "control": "oversight",
                "text": "Train both recruiters to question the ranking",
                "person_id": emil.pk,
                "due": _days(20),
            },
            {
                "control": "fairness",
                "text": "Test it with last year's applications, by gender and age",
                "person_id": emil.pk,
                "due": _days(-1),
            },
        ],
    )
    training = Condition.objects.get(decision__review_id=case.id, control="oversight")
    note = "Both recruiters took part in the training."
    complete_condition(emil, training.pk, note=note, url=f"{DOCUMENTS}training?version=1")


def _chatbot(sofia: Membership, jonas: Membership, amara: Membership) -> None:
    """Approved. Then the vendor changes the model."""
    description = {
        "purpose": "Answers questions of customers about their contracts, day and night.",
        "vendor": "Helpwise",
        "model": "Helpwise 4",
        "data_used": "The customer's question and public terms. No contract data.",
        "people": "Customers who write in the chat",
        "regions": "Germany",
    }
    system = register_system(
        sofia,
        name="Customer Chat",
        stage=Stage.IN_USE,
        in_use_since=_days(-90),
        owner_id=sofia.pk,
        **description,
    )
    case = _Case(sofia, system)
    case.write(
        {
            "need": "Most questions come after work, when nobody is at the phone.",
            "oversight": "Customers can reach a person with one click. We read 50 chats a week.",
            "limits": "It sometimes answers about products that we no longer sell.",
            "informed": "The first line of every chat says that it is AI.",
        },
        {"talks": ["yes"]},
        [
            (
                "A customer relies on a wrong answer and loses cover.",
                "Customers",
                "serious",
                "It never confirms cover. It links to the contract and offers a person.",
            )
        ],
        {
            "chat": ("in_place", "The first line says so.", "Screenshot of the chat"),
            "literacy": ("in_place", "", "Course for customer service"),
            "fairness": ("not_needed", "It doesn't decide about anyone.", ""),
            "vendor": ("in_place", "", "Vendor check: Helpwise"),
            "retirement": ("in_place", "The phone line stays open.", ""),
        },
    )
    case.send()
    case.do(classify_review, jonas, level="transparency", reason="")
    case.do(
        decide_review,
        amara,
        outcome="approved",
        reason="It decides nothing, says that it is AI, and a person is one click away.",
        valid_until=_days(300),
        conditions=[],
    )
    describe_system(
        sofia,
        system.pk,
        based_on=1,
        reason="Helpwise replaced the model and told us by email.",
        **{**description, "model": "Helpwise 5"},
    )


def _invoices(emil: Membership, jonas: Membership, amara: Membership) -> None:
    """A harmless one. Nothing is open."""
    system = register_system(
        emil,
        name="Invoice Reader",
        stage=Stage.IN_USE,
        in_use_since=_days(-400),
        owner_id=emil.pk,
        purpose="Reads amounts and dates from scanned invoices.",
        vendor="Papertrail",
        model="Papertrail OCR 3",
        data_used="Invoices of suppliers",
        people="Nobody directly. An accountant approves each payment.",
        regions="Germany",
    )
    case = _Case(emil, system)
    case.write(
        {
            "need": "Typing invoices took one person two days a week.",
            "oversight": "An accountant compares each amount before paying.",
            "limits": "Handwriting is often wrong.",
            "informed": "Nobody is affected, so nobody is told.",
        },
        {},
        [("A supplier is paid too late or too little.", "Suppliers", "minor", "Checked by hand.")],
        {
            "literacy": ("in_place", "Short guide for accounting.", "Guide"),
            "fairness": ("not_needed", "It reads documents and doesn't judge people.", ""),
            "vendor": ("in_place", "", "Vendor check: Papertrail"),
            "retirement": ("in_place", "Invoices can be typed again.", "Process description"),
        },
    )
    case.send()
    case.do(classify_review, jonas, level="minimal", reason="")
    case.do(
        decide_review,
        amara,
        outcome="approved",
        reason="A person checks each amount, and mistakes are easy to put right.",
        valid_until=_days(500),
        conditions=[],
    )


def _claims(sofia: Membership, jonas: Membership) -> None:
    """Waiting for an answer, with something that nobody knows yet."""
    system = register_system(
        sofia,
        name="Claims Triage",
        stage=Stage.ACQUIRING,
        in_use_since=None,
        owner_id=sofia.pk,
        purpose="Sorts new claims into simple and difficult ones.",
        vendor="Claimly",
        model="",
        data_used="The claim, photos of the damage and earlier claims",
        people="Customers who report a damage",
        regions="Germany",
    )
    case = _Case(sofia, system)
    case.write(
        {
            "need": "Simple claims could be paid in a day instead of two weeks.",
            "oversight": "A clerk decides about every claim. The tool only sorts.",
            "limits": "We don't know how it was trained. The vendor hasn't answered yet.",
            "informed": "Not decided yet.",
        },
        {"area": ["unknown"]},
        [
            (
                "Claims of some groups are sorted as difficult more often and wait longer.",
                "Customers, for example with a foreign name",
                "serious",
                "",
            )
        ],
        {one.id: ("missing", "", "") for one in CONTROLS if one.id not in {"oversight", "literacy"}}
        | {
            "oversight": ("planned", "Name two clerks who watch the sorting.", ""),
            "literacy": ("in_place", "", "Course for claims clerks"),
        },
    )
    case.send()


def _moods(emil: Membership, jonas: Membership, amara: Membership) -> None:
    """A banned practice. The reviewer confirms that, and it is rejected."""
    system = register_system(
        emil,
        name="Meeting Mood Meter",
        stage=Stage.IDEA,
        in_use_since=None,
        owner_id=emil.pk,
        purpose="Reads from faces in video calls how motivated employees are.",
        vendor="Moodlens",
        model="",
        data_used="Video of meetings",
        people="All employees",
        regions="Germany",
    )
    case = _Case(emil, system)
    case.write(
        {
            "need": "Managers want to notice earlier when a team is unhappy.",
            "oversight": "Managers see the result after each meeting.",
            "limits": "The vendor names no error rate.",
            "informed": "Employees would get an email.",
        },
        {**HIRING, "practice": ["emotions"], "area": ["biometrics", "work"]},
        [
            (
                "Somebody is treated worse because of their face.",
                "All employees",
                "severe",
                "",
            )
        ],
        {one.id: ("missing", "", "") for one in CONTROLS},
    )
    case.send()
    case.do(
        classify_review,
        jonas,
        level="prohibited",
        reason="It reads emotions at work, and not for medical or safety reasons.",
    )
    case.do(
        decide_review,
        amara,
        outcome="rejected",
        reason="The law bans this. A talk with the team costs nothing.",
        valid_until=None,
        conditions=[],
    )
