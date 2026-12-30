# ADR 0004: Ship the first version without AI features

- **Status:** Accepted
- **Date:** 2026-12-30

## Context

AI could summarise evidence, find missing information or suggest controls. Each of these reads untrusted documents, can be wrong in convincing ways, and needs its own evaluation.

## Options

| Option | For | Against |
| --- | --- | --- |
| AI assistance from the start | Attractive in a demo | Hides whether the core workflow is useful; adds cost, prompt-injection risk and evaluation work |
| None in the MVP | The product must stand on its own; every statement has a human author | Less eye-catching |

## Decision

The first version contains no AI features. Classification uses written rules that show the article behind each result.

## Consequences

- Every answer, reason and decision in the MVP comes from a person or a visible rule.
- Records store who or what authored a proposal, so AI suggestions can be labelled later.
- If AI is added, it may only suggest. It never confirms a classification, approves a system or closes a condition.

## Revisit when

The MVP is released, and an EvalForge dataset exists to measure the first proposed feature.
