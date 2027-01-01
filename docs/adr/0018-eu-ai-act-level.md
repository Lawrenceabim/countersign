# ADR 0018: Rules suggest the EU AI Act level, and a reviewer confirms it

- **Status:** Accepted
- **Date:** 2027-01-01

## Context

The EU AI Act sorts AI by what it is used for, and the duties follow from that. Most people who use an AI system can't say where it stands, and a wrong "harmless" is the worst mistake this product could make. But no program can decide what the law means for one case.

## Decision

- **The owner answers up to 14 questions, and plain Python rules suggest a level.** They are in `backend/apps/classification/rules.py`, without a database and without AI. The same answers always give the same level, and every result names the article.
- **Five levels and "not clear":** prohibited practice, high risk, transparency duties, no special duties, outside the AI Act. "Not clear" is only ever a suggestion. The database refuses it as an answer.
- **"I don't know" never makes the result look better.** If an unknown answer could lead to a stricter level, the suggestion is "not clear". A test tries 20,000 combinations: whatever the truth behind each unknown is, the suggestion was at least as strict.
- **The exception for small steps (Article 6(3)) needs three things:** no profiling, a small or preparatory step, and the provider's written reasons. If one is missing or unknown, it stays high risk.
- **A reviewer confirms the level or chooses another one with a reason.** Never the owner and never the person who sent it. The service and two check constraints refuse that. The record shows both the suggestion and the answer.
- **No approval without a confirmed level, and none for a prohibited practice.** Only a reviewer who chooses another level, with a written reason, can lift that.
- **Each answer belongs to one submission and is final.** After a new submission, somebody has to look again. A reviewer who made a mistake adds another answer, and the newest counts.
- **Each submission stores the suggestion as text,** with the version of the rules and the date of the law's text. When the rules change, old records stay as they were. The `basis` of a decision now has `format: 2`. Records with `format: 1` still open.

## The source

The consolidated text of Regulation (EU) 2024/1689 of 27 July 2026, with the changes of Regulation (EU) 2026/1744. The dates are from there: the duties for the areas in Annex III apply from 2 December 2027, and those for products in Annex I from 2 August 2028.

The questions are our own short words. They leave details out on purpose, such as the exceptions for the police. The product says so, and says that it is not legal advice.

## Alternatives

- **Let a language model read the description and choose.** It can't show a rule for its answer and may answer differently tomorrow. See [ADR 0004](0004-no-ai-features-in-the-mvp.md).
- **Rules in the database, editable by an administrator.** Then nobody could tell which rules gave an old result, and no test would cover them.
- **Ask for the level only.** Shorter, but nobody could check later why it was chosen.

## Consequences

- **The rules cover users of AI and not providers.** If an answer suggests that the organisation is the provider, the page says that more duties may apply and that an expert is needed.
- **Systems that are in use before the dates may be covered later or not at all (Article 111).** Countersign shows the general date. This needs a question of its own later.
- **A change of the law needs a release.** `RULES` and `TEXT_OF` go up, and a person has to read the new text.
- **Reviews that were sent before this release have no answers.** They go back to the owner once.
- **A reviewer may edit the answers of an assessment and later confirm the level,** if somebody else sent it. The audit log shows both.
