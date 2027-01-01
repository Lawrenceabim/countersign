"""Suggests where a system stands under the EU AI Act. A person confirms it.

Plain functions without a database, so that a test can try every rule. The source is the text of
Regulation (EU) 2024/1689 as amended by Regulation (EU) 2026/1744, consolidated on 27 July 2026.
The wording is our own short summary and not the law.

One rule stands above all others: "I don't know" never makes the result look better.
"""

from dataclasses import asdict, dataclass
from enum import StrEnum
from typing import Any

# Saved with every submission. Change it whenever a question, a rule or a duty changes.
RULES = "2027-01"
SOURCE = "https://eur-lex.europa.eu/legal-content/EN/TXT/?uri=CELEX:02024R1689-20260727"

TEXT_OF = "2026-07-27"

YES, NO, UNKNOWN, NONE = "yes", "no", "unknown", "none"
# For each question, by its id, what somebody chose. Questions with one answer have one entry.
Answers = dict[str, list[str]]


class Level(StrEnum):
    PROHIBITED = "prohibited"
    HIGH = "high"
    TRANSPARENCY = "transparency"
    MINIMAL = "minimal"
    OUTSIDE = "outside"
    # Only as a suggestion. A reviewer has to settle it.
    UNCLEAR = "unclear"


RANK = {
    Level.OUTSIDE: 0,
    Level.MINIMAL: 1,
    Level.TRANSPARENCY: 2,
    Level.HIGH: 3,
    Level.PROHIBITED: 4,
}


class Needs(StrEnum):
    """When a question matters. The site hides the others, and the API drops their answers."""

    ALWAYS = "always"
    SCOPE = "scope"  # the AI Act seems to apply
    AREA = "area"  # the system is used in one of the sensitive areas


@dataclass(frozen=True)
class Option:
    id: str
    text: str
    article: str


@dataclass(frozen=True)
class Question:
    id: str
    text: str
    help: str
    article: str
    needs: Needs
    options: tuple[Option, ...] = ()  # without options, it is a yes or no question


QUESTIONS = (
    Question(
        "is_ai",
        "Does it work out its results by itself, from data or training?",
        "Say no if it only follows fixed rules that people wrote.",
        "Article 3(1)",
        Needs.ALWAYS,
    ),
    Question(
        "in_eu",
        "Is your organisation in the EU, or are its results used there?",
        "",
        "Article 2(1)",
        Needs.ALWAYS,
    ),
    Question(
        "excluded",
        "Is it only for defence, national security or scientific research?",
        "Research means that it was made and is used for nothing else.",
        "Article 2(3) and 2(6)",
        Needs.ALWAYS,
    ),
    Question(
        "provider",
        "Did you build it, put your name on it, or change what it is for?",
        "Also if somebody built it for you. Then you may have the duties of a provider.",
        "Article 3(3) and 25(1)",
        Needs.SCOPE,
    ),
    Question(
        "practice",
        "Does it do any of these banned things?",
        "The law allows few exceptions.",
        "Article 5(1)",
        Needs.SCOPE,
        (
            Option(
                "manipulates",
                "Manipulates people, or exploits their age, disability or hardship, in a way that "
                "can seriously harm them",
                "Article 5(1)(a) and (b)",
            ),
            Option(
                "intimate",
                "Makes intimate images of real people without their consent, or material that "
                "shows child abuse",
                "Article 5(1)(ba) and (bb)",
            ),
            Option(
                "scores",
                "Scores people by their behaviour or character, with unfair treatment as a result",
                "Article 5(1)(c)",
            ),
            Option(
                "crime",
                "Predicts crimes of a person only from their profile or personality",
                "Article 5(1)(d)",
            ),
            Option(
                "scrapes",
                "Collects faces from the internet or cameras to build a face database",
                "Article 5(1)(e)",
            ),
            Option(
                "emotions",
                "Reads emotions at work or in education, other than for medical or safety reasons",
                "Article 5(1)(f)",
            ),
            Option(
                "traits",
                "Uses body data to infer race, politics, religion, union membership or sexuality",
                "Article 5(1)(g)",
            ),
            Option(
                "live",
                "Identifies people live in public places for the police",
                "Article 5(1)(h)",
            ),
        ),
    ),
    Question(
        "product",
        "Is it part of a product whose safety has to be checked by an outside body?",
        "For example a medical device, a lift or a toy. Say no if it has nothing to do with "
        "safety and a failure can't endanger anyone.",
        "Article 6(1) and Annex I",
        Needs.SCOPE,
    ),
    Question(
        "area",
        "Is it used in any of these sensitive areas?",
        "Think of what it is really used for, not only of what the vendor says.",
        "Article 6(2) and Annex III",
        Needs.SCOPE,
        (
            Option(
                "biometrics",
                "Identifying people from a distance, sorting them by body data or reading emotions",
                "Annex III, point 1",
            ),
            Option(
                "infrastructure",
                "Safety of road traffic, water, gas, heating, electricity or critical networks",
                "Annex III, point 2",
            ),
            Option(
                "education",
                "Admission, grading, level of education or watching students in exams",
                "Annex III, point 3",
            ),
            Option(
                "work",
                "Hiring, promoting or dismissing people, giving them tasks by their behaviour or "
                "traits, or watching how they work",
                "Annex III, point 4",
            ),
            Option(
                "benefits",
                "Who gets public benefits or services, including healthcare",
                "Annex III, point 5(a)",
            ),
            Option(
                "credit",
                "Creditworthiness of people. Finding financial fraud doesn't count",
                "Annex III, point 5(b)",
            ),
            Option(
                "insurance",
                "Risk or price of life and health insurance for a person",
                "Annex III, point 5(c)",
            ),
            Option(
                "emergency",
                "Emergency calls, sending help, or who is treated first",
                "Annex III, point 5(d)",
            ),
            Option("police", "Police work and criminal investigations", "Annex III, point 6"),
            Option("migration", "Migration, asylum and border control", "Annex III, point 7"),
            Option(
                "justice",
                "Helping a court or an arbitrator with facts or the law",
                "Annex III, point 8(a)",
            ),
            Option(
                "elections",
                "Influencing how people vote",
                "Annex III, point 8(b)",
            ),
        ),
    ),
    Question(
        "profiling",
        "Does it judge individual people, such as their performance, interests or behaviour?",
        "The law calls this profiling.",
        "Article 6(3)",
        Needs.AREA,
    ),
    Question(
        "minor",
        "Does it only do a small or preparatory step, without real influence on the decision?",
        "For example, it turns documents into one format, or checks the spelling of finished ones.",
        "Article 6(3)",
        Needs.AREA,
    ),
    Question(
        "documented",
        "Has the provider written down why it isn't high risk?",
        "They have to do that before they can rely on the exception. Ask them for it.",
        "Article 6(4)",
        Needs.AREA,
    ),
    Question(
        "public",
        "Are you a public authority, or do you provide a public service?",
        "",
        "Article 27(1) and 49(3)",
        Needs.AREA,
    ),
    Question(
        "talks",
        "Do people talk or write to it directly?",
        "For example a chatbot or a voice assistant.",
        "Article 50(1)",
        Needs.SCOPE,
    ),
    Question(
        "fakes",
        "Does it make images, sound or video that could pass for real?",
        "",
        "Article 50(4)",
        Needs.SCOPE,
    ),
    Question(
        "publishes",
        "Do you publish its texts to inform the public, without a person who checks them?",
        "Say no if somebody checks each text and answers for it.",
        "Article 50(4)",
        Needs.SCOPE,
    ),
)
BY_ID = {question.id: question for question in QUESTIONS}


@dataclass(frozen=True)
class Finding:
    """One rule that applies, and why."""

    level: str
    question: str
    article: str
    text: str


@dataclass(frozen=True)
class Duty:
    article: str
    text: str
    since: str  # the first day on which it applies


def problem(answers: Answers) -> str | None:
    """Why these answers can't be saved, or None. Unanswered questions are fine."""
    for name, chosen in answers.items():
        question = BY_ID.get(name)
        if question is None:
            return f"There is no question {name}."
        options = {option.id for option in question.options}
        allowed = {*(options or {YES, NO}), UNKNOWN, *([NONE] if options else [])}
        alone = len(chosen) == 1
        if not chosen or not set(chosen) <= allowed or len(set(chosen)) != len(chosen):
            return f"This isn't a possible answer: {name}."
        if not alone and (not options or UNKNOWN in chosen or NONE in chosen):
            return f"These answers exclude each other: {name}."
    return None


def _said(answers: Answers, name: str) -> str:
    return answers.get(name, [UNKNOWN])[0]


def _outside(answers: Answers) -> bool:
    return (
        _said(answers, "is_ai") == NO
        or _said(answers, "in_eu") == NO
        or _said(answers, "excluded") == YES
    )


def _chosen(answers: Answers, name: str) -> list[Option]:
    picked = answers.get(name, [])
    return [option for option in BY_ID[name].options if option.id in picked]


def relevant(answers: Answers) -> list[Question]:
    """The questions that matter after these answers."""
    wanted = {Needs.ALWAYS}
    if not _outside(answers):
        wanted.add(Needs.SCOPE)
        if _chosen(answers, "area"):
            wanted.add(Needs.AREA)
    return [question for question in QUESTIONS if question.needs in wanted]


def tidy(answers: Answers) -> Answers:
    """Only the answers that matter, in the order of the questions."""
    return {q.id: answers[q.id] for q in relevant(answers) if q.id in answers}


def unanswered(answers: Answers) -> list[str]:
    return [question.id for question in relevant(answers) if question.id not in answers]


def _scope(answers: Answers) -> list[Finding]:
    texts = (
        ("is_ai", NO, "It only follows fixed rules, so it doesn't seem to be an AI system."),
        ("in_eu", NO, "It has no link to the EU."),
        ("excluded", YES, "It is only for defence, national security or scientific research."),
    )
    return [
        Finding(Level.OUTSIDE, name, BY_ID[name].article, text)
        for name, answer, text in texts
        if _said(answers, name) == answer
    ]


def _high(answers: Answers) -> list[Finding]:
    found = []
    if _said(answers, "product") == YES:
        found.append(
            Finding(
                Level.HIGH,
                "product",
                "Article 6(1)",
                "It is part of a product whose safety an outside body has to check.",
            )
        )
    exception = (
        _said(answers, "profiling") == NO
        and _said(answers, "minor") == YES
        and _said(answers, "documented") == YES
    )
    for option in _chosen(answers, "area"):
        if exception:
            found.append(
                Finding(
                    Level.MINIMAL,
                    "documented",
                    "Article 6(3)",
                    f"{option.text}: normally high risk. The provider relies on the exception for "
                    "small steps. Check what they wrote.",
                )
            )
        else:
            found.append(Finding(Level.HIGH, "area", option.article, f"{option.text}."))
    if found and _said(answers, "profiling") == YES and _chosen(answers, "area"):
        found.append(
            Finding(
                Level.HIGH,
                "profiling",
                "Article 6(3)",
                "It judges individual people, so no exception is possible.",
            )
        )
    return found


def _transparency(answers: Answers) -> list[Finding]:
    found = []
    texts = (
        ("talks", "Article 50(1)", "People deal with it directly and have to know that it is AI."),
        ("fakes", "Article 50(4)", "It makes content that could pass for real."),
        ("publishes", "Article 50(4)", "Its texts inform the public without a person's check."),
    )
    for name, article, text in texts:
        if _said(answers, name) == YES:
            found.append(Finding(Level.TRANSPARENCY, name, article, text))
    if any(option.id == "biometrics" for option in _chosen(answers, "area")):
        found.append(
            Finding(
                Level.TRANSPARENCY,
                "area",
                "Article 50(3)",
                "If it reads emotions or sorts people by body data, they have to know.",
            )
        )
    return found


# How bad it could be if the answer to this question turned out to be yes.
WORST = {
    "practice": Level.PROHIBITED,
    "product": Level.HIGH,
    "area": Level.HIGH,
    "talks": Level.TRANSPARENCY,
    "fakes": Level.TRANSPARENCY,
    "publishes": Level.TRANSPARENCY,
}


@dataclass(frozen=True)
class Result:
    level: Level
    findings: list[Finding]
    open: list[str]  # questions that nobody could answer
    notes: list[str]


def classify(answers: Answers) -> Result:
    if outside := _scope(answers):
        return Result(Level.OUTSIDE, outside, [], [])
    findings = [
        Finding(Level.PROHIBITED, "practice", option.article, f"{option.text}.")
        for option in _chosen(answers, "practice")
    ]
    findings += _high(answers) + _transparency(answers)
    level = max(
        (Level(finding.level) for finding in findings), key=RANK.__getitem__, default=Level.MINIMAL
    )
    unknown = [q.id for q in relevant(answers) if _said(answers, q.id) == UNKNOWN]
    could_be_worse = any(RANK[WORST[name]] > RANK[level] for name in unknown if name in WORST)
    if could_be_worse or (unknown and level == Level.MINIMAL):
        level = Level.UNCLEAR
    notes = []
    if _said(answers, "provider") != NO:
        notes.append(
            "You may be the provider of this system and not only its user. Providers have more "
            "duties, and Countersign doesn't cover them. Ask an expert."
        )
    if _said(answers, "product") == YES:
        notes.append(
            "For some products, such as vehicles, aircraft and machinery, other laws replace most "
            "of these duties (Article 2(2)). Ask an expert."
        )
    return Result(level, findings, unknown, notes)


LAW, TRANSPARENCY = "2025-02-02", "2026-08-02"
ANNEX_III, ANNEX_I = "2027-12-02", "2028-08-02"


def duties(answers: Answers, level: str) -> list[Duty]:
    """What the organisation has to do as the user of a system at this level. Empty if unclear."""
    if level in (Level.OUTSIDE, Level.UNCLEAR):
        return []
    found = [Duty("Article 4(1)", "Help the people who work with it to understand AI.", LAW)]
    if level == Level.PROHIBITED:
        new = any(option.id == "intimate" for option in _chosen(answers, "practice"))
        since = "2026-12-02" if new else LAW
        return [Duty("Article 5(1)", "Don't use it.", since), *found]
    if level == Level.HIGH:
        found += _high_duties(answers)
    if level in (Level.HIGH, Level.TRANSPARENCY):
        found += _transparency_duties(answers)
    return found


def _high_duties(answers: Answers) -> list[Duty]:
    areas = {option.id for option in _chosen(answers, "area")}
    product = _said(answers, "product") == YES and not areas
    since = ANNEX_I if product else ANNEX_III
    texts = [
        ("26(1)", "Use it as its instructions say."),
        ("26(2)", "Let trained people with the power to step in oversee it."),
        ("26(4)", "Check that the data you put in fits the purpose."),
        ("26(5)", "Watch how it works. Stop and report if it becomes dangerous."),
        ("26(6)", "Keep its logs for at least six months."),
        ("26(7)", "If it is used at work, tell the workers and their representatives before."),
        ("26(9)", "Use the provider's information for your data protection assessment."),
    ]
    if not product:
        texts.append(("26(11)", "Tell people if it helps to decide about them."))
    texts.append(("26(12)", "Work with the authorities if they ask about it."))
    public = _said(answers, "public") != NO
    # Infrastructure is the one area without these two duties.
    if (public and areas - {"infrastructure"}) or areas & {"credit", "insurance"}:
        texts.append(
            ("27(1) and (3)", "Assess the effect on people's rights first, and report the result.")
        )
    if public and areas - {"infrastructure"}:
        texts.append(
            (
                "26(8) and 49(3)",
                "Public authorities: check that it is in the EU database, and register your use.",
            )
        )
    return [Duty(f"Article {article}", text, since) for article, text in texts]


def _transparency_duties(answers: Answers) -> list[Duty]:
    texts = {
        "talks": ("50(1)", "Check that it tells people that they deal with AI."),
        "area": ("50(3)", "Tell people if it reads their emotions or sorts them by body data."),
        "fakes": ("50(4)", "Say that the images, sound or video are made by AI."),
        "publishes": ("50(4)", "Say that the text is made by AI."),
    }
    return [
        Duty(f"Article {texts[finding.question][0]}", texts[finding.question][1], TRANSPARENCY)
        for finding in _transparency(answers)
    ]


def in_words(answers: Answers) -> list[dict[str, str]]:
    """Questions and answers as text, for a record that has to be readable without this file."""
    words = {YES: "Yes", NO: "No", UNKNOWN: "We don't know", NONE: "None of this"}
    lines = []
    for question in relevant(answers):
        chosen = answers.get(question.id, [])
        options = {option.id: option.text for option in question.options}
        text = "\n".join(words.get(one) or options[one] for one in chosen)
        lines.append({"question": question.text, "answer": text})
    return lines


def suggestion(answers: Answers) -> dict[str, Any]:
    """Everything about the suggestion in a form that can be stored."""
    result = classify(answers)
    return {
        "rules": RULES,
        "source": SOURCE,
        "text_of": TEXT_OF,
        "level": result.level.value,
        "findings": [asdict(finding) for finding in result.findings],
        "open": [BY_ID[name].text for name in result.open],
        "notes": result.notes,
        "answers": in_words(answers),
    }


def duty_list(answers: Answers, level: str) -> list[dict[str, str]]:
    return [asdict(duty) for duty in duties(answers, level)]
