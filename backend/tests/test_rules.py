"""The rules about the EU AI Act, without a database."""

import random
from typing import Any

import pytest

from apps.classification.rules import (
    BY_ID,
    NO,
    NONE,
    QUESTIONS,
    RANK,
    UNKNOWN,
    YES,
    Answers,
    Level,
    classify,
    duties,
    problem,
    relevant,
    suggestion,
    tidy,
    unanswered,
)

# A harmless tool: a bought AI system in the EU that does nothing special.
PLAIN: Answers = {
    "is_ai": [YES],
    "in_eu": [YES],
    "excluded": [NO],
    "provider": [NO],
    "practice": [NONE],
    "product": [NO],
    "area": [NONE],
    "talks": [NO],
    "fakes": [NO],
    "publishes": [NO],
}
SMALL_STEP = {"profiling": [NO], "minor": [YES], "documented": [YES], "public": [NO]}


@pytest.mark.parametrize(
    ("what", "other", "level"),
    [
        ("a spam filter", {}, "minimal"),
        ("a sheet with fixed rules", {"is_ai": [NO]}, "outside"),
        ("no link to the EU", {"in_eu": [NO]}, "outside"),
        ("only for research", {"excluded": [YES]}, "outside"),
        ("a chatbot", {"talks": [YES]}, "transparency"),
        ("made-up photos", {"fakes": [YES]}, "transparency"),
        ("CV screening", {"area": ["work"], "profiling": [YES]}, "high"),
        ("a lift", {"product": [YES]}, "high"),
        ("a chatbot that hires", {"area": ["work"], "talks": [YES]}, "high"),
        ("emotions at work", {"practice": ["emotions"], "area": ["biometrics"]}, "prohibited"),
        ("a converter for CVs", {"area": ["work"], **SMALL_STEP}, "minimal"),
        # The exception needs all three: no profiling, a small step, and the provider's paper.
        ("with profiling", {"area": ["work"], **SMALL_STEP, "profiling": [YES]}, "high"),
        ("without the paper", {"area": ["work"], **SMALL_STEP, "documented": [NO]}, "high"),
        ("paper unknown", {"area": ["work"], **SMALL_STEP, "documented": [UNKNOWN]}, "high"),
        ("profiling unknown", {"area": ["work"], **SMALL_STEP, "profiling": [UNKNOWN]}, "high"),
        # Nobody knows something that could make it worse.
        ("practice unknown", {"practice": [UNKNOWN], "area": ["work"]}, "unclear"),
        ("area unknown", {"area": [UNKNOWN], "talks": [YES]}, "unclear"),
        ("chat unknown", {"talks": [UNKNOWN]}, "unclear"),
        ("scope unknown", {"is_ai": [UNKNOWN]}, "unclear"),
        # Nobody knows something that can't make it worse.
        ("high, chat unknown", {"product": [YES], "talks": [UNKNOWN]}, "high"),
    ],
)
def test_worked_examples(what: str, other: Any, level: str) -> None:
    assert classify({**PLAIN, **other}).level == level, what


def test_nothing_answered_is_never_harmless() -> None:
    assert classify({}).level == Level.UNCLEAR
    assert "practice" in unanswered({})


def _choices(name: str) -> list[list[str]]:
    options = [[option.id] for option in BY_ID[name].options]
    return [*options, [NONE]] if options else [[YES], [NO]]


def test_not_knowing_never_makes_the_result_look_better() -> None:
    """Whatever the truth behind each "I don't know" is, the suggestion was at least as strict."""
    dice = random.Random(1)  # noqa: S311
    for _ in range(20_000):
        said: Answers = {}
        for question in QUESTIONS:
            unknown = dice.random() < 0.3
            said[question.id] = [UNKNOWN] if unknown else dice.choice(_choices(question.id))
        suggested = classify(said).level
        truth = {
            name: dice.choice(_choices(name)) if chosen == [UNKNOWN] else chosen
            for name, chosen in said.items()
        }
        actual = classify(truth).level
        assert actual != Level.UNCLEAR
        assert suggested == Level.UNCLEAR or RANK[actual] <= RANK[suggested], (said, truth)
        if suggested == Level.MINIMAL:
            assert not classify(said).open


def test_every_question_and_option_has_a_source_and_every_option_a_result() -> None:
    for question in QUESTIONS:
        assert question.article.startswith("Article")
        for option in question.options:
            assert option.article
            level = classify({**PLAIN, question.id: [option.id]}).level
            assert level == ("prohibited" if question.id == "practice" else "high")


def articles(level: str, **other: list[str]) -> dict[str, str]:
    return {duty.article: duty.since for duty in duties({**PLAIN, **other}, level)}


def test_which_duties_apply_and_from_when() -> None:
    assert articles("outside") == articles("unclear") == {}
    assert articles("minimal") == {"Article 4(1)": "2025-02-02"}
    assert articles("prohibited", practice=["scores"])["Article 5(1)"] == "2025-02-02"
    assert articles("prohibited", practice=["intimate"])["Article 5(1)"] == "2026-12-02"
    assert articles("transparency", talks=[YES])["Article 50(1)"] == "2026-08-02"

    work = articles("high", area=["work"], public=[NO], talks=[YES])
    assert work["Article 26(2)"] == "2027-12-02"
    assert "Article 50(1)" in work
    assert "Article 26(11)" in work
    assert "Article 27(1) and (3)" not in work
    product = articles("high", product=[YES])
    assert product["Article 26(2)"] == "2028-08-02"
    assert "Article 26(11)" not in product
    # Credit and insurance need the assessment of rights from everybody.
    assert "Article 27(1) and (3)" in articles("high", area=["credit"], public=[NO])
    public = articles("high", area=["benefits"], public=[YES])
    assert {"Article 27(1) and (3)", "Article 26(8) and 49(3)"} <= set(public)
    network = articles("high", area=["infrastructure"], public=[YES])
    assert not {"Article 27(1) and (3)", "Article 26(8) and 49(3)"} & set(network)


def test_questions_that_do_not_matter_are_left_out() -> None:
    assert [q.id for q in relevant({"is_ai": [NO]})] == ["is_ai", "in_eu", "excluded"]
    assert "profiling" not in [q.id for q in relevant(PLAIN)]
    assert tidy({**PLAIN, "profiling": [YES]}) == PLAIN
    assert unanswered({**PLAIN, "area": ["work"]}) == [
        "profiling",
        "minor",
        "documented",
        "public",
    ]


@pytest.mark.parametrize(
    "wrong",
    [
        {"nonsense": [YES]},
        {"is_ai": []},
        {"is_ai": ["maybe"]},
        {"is_ai": [YES, NO]},
        {"is_ai": [NONE]},
        {"area": [YES]},
        {"area": ["work", NONE]},
        {"area": ["work", UNKNOWN]},
        {"area": ["work", "work"]},
    ],
)
def test_impossible_answers(wrong: Answers) -> None:
    assert problem(wrong)
    assert problem({**PLAIN, "area": ["work", "credit"]}) is None


def test_the_stored_form_can_be_read_without_this_file() -> None:
    stored = suggestion({**PLAIN, "area": ["work"], "provider": [UNKNOWN]})
    assert stored["level"] == "high"
    assert {"question": BY_ID["in_eu"].text, "answer": "Yes"} in stored["answers"]
    assert BY_ID["provider"].text in stored["open"]
    assert any("provider" in note for note in stored["notes"])
