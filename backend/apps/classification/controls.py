"""The safeguards that a review asks for.

Most follow from a duty of the EU AI Act, so the answers decide which ones apply. The others come
from the NIST AI Risk Management Framework 1.0, which is voluntary. Which safeguard belongs to which
text is our own reading. "Helps address" is the strongest thing that it says.
"""

from dataclasses import dataclass
from enum import StrEnum

from .rules import RANK, Answers, Level, classify, duties


class Status(StrEnum):
    IN_PLACE = "in_place"
    PLANNED = "planned"
    MISSING = "missing"
    NOT_NEEDED = "not_needed"


# An approval with one of these needs a condition for it.
GAPS = (Status.PLANNED, Status.MISSING)


@dataclass(frozen=True)
class Control:
    id: str
    name: str
    help: str
    articles: tuple[str, ...] = ()  # as in `duties`; without any, it is asked for every system
    nist: str = ""


CONTROLS = (
    Control(
        "instructions",
        "It is used as its instructions say",
        "The people who work with it know what it is for, and what not.",
        ("Article 26(1)",),
        "MAP 1.1",
    ),
    Control(
        "oversight",
        "Trained people oversee it",
        "They have names, time for it, and the power to overrule or stop it.",
        ("Article 26(2)",),
        "MAP 3.5",
    ),
    Control(
        "inputs",
        "The input data fits the purpose",
        "Somebody checks that it is relevant and covers the people it is about.",
        ("Article 26(4)",),
    ),
    Control(
        "monitoring",
        "Somebody watches how it works",
        "There is a way to stop using it, and everyone involved knows it.",
        ("Article 26(5)",),
        "MANAGE 4.1",
    ),
    Control(
        "incidents",
        "Problems are reported",
        "It is clear who tells the vendor and the authorities, and how fast.",
        ("Article 26(5)",),
        "MANAGE 4.3",
    ),
    Control(
        "logs",
        "Its logs are kept",
        "For at least six months, if you control them.",
        ("Article 26(6)",),
    ),
    Control(
        "workers",
        "Workers were told before",
        "If it is used at work: the people and their representatives.",
        ("Article 26(7)",),
    ),
    Control(
        "privacy",
        "Data protection was assessed",
        "With what the provider says about the system.",
        ("Article 26(9)",),
    ),
    Control(
        "informed",
        "The people it affects are told",
        "They learn that AI helps to decide about them, or reads their emotions or body data.",
        ("Article 26(11)", "Article 50(3)"),
    ),
    Control(
        "rights",
        "The effect on people's rights was assessed",
        "And the authority was told the result.",
        ("Article 27(1) and (3)",),
    ),
    Control(
        "registered",
        "It is in the EU database",
        "The provider registered the system, and you registered your use.",
        ("Article 26(8) and 49(3)",),
    ),
    Control(
        "chat",
        "People know that they deal with AI",
        "It says so itself, at the latest when the conversation starts.",
        ("Article 50(1)",),
    ),
    Control(
        "marked",
        "What it makes is marked as AI",
        "Images, sound, video or published texts.",
        ("Article 50(4)",),
    ),
    Control(
        "literacy",
        "The people who use it understand AI",
        "They had training that fits their work.",
        ("Article 4(1)",),
    ),
    Control(
        "fairness",
        "It was tested for unfair results",
        "For the groups of people that it affects.",
        nist="MEASURE 2.11",
    ),
    Control(
        "vendor",
        "The vendor was checked",
        "Contract, security, support, and what happens when they change the model.",
        nist="GOVERN 6.1",
    ),
    Control(
        "retirement",
        "There is a plan to stop using it",
        "What happens to the data, and how the work goes on.",
        nist="GOVERN 1.7",
    ),
)
BY_ID = {control.id: control for control in CONTROLS}


def strictest(answers: Answers, confirmed: str | None) -> str:
    """The level whose safeguards count.

    An unclear one counts as high. So does a prohibited one, because a reviewer may clear it.
    """
    levels = [Level(level) for level in (classify(answers).level, confirmed) if level]
    clear = [
        Level.HIGH if level in (Level.UNCLEAR, Level.PROHIBITED) else level for level in levels
    ]
    return max(clear, key=RANK.__getitem__)


def needed(answers: Answers, level: str) -> list[Control]:
    """The safeguards that somebody has to say something about, in the order of the list."""
    due = {duty.article for duty in duties(answers, level)}
    return [one for one in CONTROLS if not one.articles or due & set(one.articles)]


def helps(control: Control) -> list[str]:
    """What the safeguard helps to address. The kind of each text is part of it."""
    law = [f"EU AI Act, {article}" for article in control.articles]
    return [*law, *([f"NIST AI RMF, {control.nist} (voluntary)"] if control.nist else [])]
