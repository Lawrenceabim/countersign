# ADR 0008: Three scenes on the start page

- **Status:** Accepted
- **Date:** 2026-12-31
- **Extends:** [ADR 0006](0006-courtroom-look.md)

## Context

The owner liked the Lady Justice scene and asked for an AI system and for risk management in the same style. The pictures they collected show robots, glowing chips and people at charts. Many of those are under a paid licence.

## Decision

- **Original artwork.** No stock pictures.
- **The AI system is an android head** that opens. Its parts are what the register asks for: what it is used for, who built it, the model and the data. In the last chapter nobody knows the data, and only that part turns copper.
- **Risks are a landscape** of metal pins. Peaks rise, someone sets a limit, safeguards press them below it, and one comes back.
- **All scenes play in the same hall** with the same light and camera, so they read as one story. Copper still means "this is open".

## Consequences

- The android adds about 0.45 MB, compressed. Each scene loads only when the reader is about one screen away from it, and draws only while it can be seen.
- The start page is longer: twelve screens of story before the decision record. The button at the top jumps over them.
- The start page shows a limit for risks. When the assessments are built, they have to let someone set and record one, or this page has to change.
