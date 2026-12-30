# ADR 0006: A courtroom at night as the visual identity

- **Status:** Accepted
- **Date:** 2026-12-30

## Context

The first look used cobalt blue and yellow. The owner found it mediocre and asked for a mature look in brown, black and grey, with Lady Justice and a scene that moves through time.

## Decision

- Black, browns and stone grey. Copper is kept for one meaning: something is open.
- Marcellus, based on Roman inscriptions, for headings. Archivo for everything people work with.
- The start page tells one approval as a story. Lady Justice weighs an AI system against its evidence, and scrolling moves time forwards and backwards.
- The logo is two facing marks: the first signature, and the countersignature that answers it.

## Consequences

- The scene adds about 1.1 MB, compressed, to the start page. It loads after the words, draws only while it can be seen, and is not used on working screens.
- People who ask for less motion get one still picture for each chapter. Without WebGL, the page works without the statue.
- Changing the statue means running the scripts in `sculpture/` again.
