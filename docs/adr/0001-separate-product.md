# ADR 0001: Build a separate product from the Cyber Risk Register

- **Status:** Accepted
- **Date:** 2026-12-30

## Context

The Cyber Risk Register is a finished React app that stores risks in one browser. It has no accounts, server or roles. The new product manages decisions about AI systems and needs several people, access control and a shared history.

## Options

| Option | For | Against |
| --- | --- | --- |
| Extend the register | One project to maintain | Nearly all code is replaced; the product drifts towards a risk register; a finished portfolio piece is lost |
| Separate product | A domain model built around decisions; both projects stay clear | A new repository and a new interface |

## Decision

Build Countersign as its own product, repository and visual design. Leave the register unchanged.

## Consequences

- The two projects can be explained separately.
- Risks exist here only as part of an AI system's assessment. There is no general risk register.
- A later version may reference entries from the register's JSON export.

## Revisit when

Users ask to manage AI risks and other technology risks in one place.
