# ADR 0012: One form for errors, and logs without content

- **Status:** Accepted
- **Date:** 2026-12-31

## Context

When something fails, three people need to know different things. The visitor needs a sentence, the site needs to know what kind of failure it is, and whoever runs Countersign needs to find the place in the code. Logs are copied to other companies and read by many people, so they are the easiest place to leak what customers write.

## Decision

- **Errors follow RFC 9457**, `application/problem+json`. We add `code` for programs, `fields` for forms and `request_id`. A code never changes. A sentence may.
- **Our own mistakes tell the visitor only the request number.** The site shows it, so that a person can report it. The same number is in the log and in the audit log.
- **Logs are JSON, one object for each line.** Each line carries the IDs of the request, the person and the organisation.
- **Only listed fields reach the log.** A list of forbidden words would miss the next secret. A new field has to be added to `FIELDS` in `apps/core/logs.py`.
- **An exception is logged by type and place, without its message.** Messages quote data, such as `Key (email)=(ada@example.com) already exists`.
- **A request is logged with the pattern of its address**, because people paste anything into an address. We don't log network addresses either.

## Consequences

- Finding a mistake can take longer without the message. In debug mode, the log has the full traceback, which can contain data. So never use debug mode with real data.
- In debug mode, Django also answers some errors with its own pages.
- The sentence of a log call itself isn't filtered. Write a fixed sentence there and never insert a value.
- The API's log is not the audit log. It is for repairs and can be deleted.
- A proxy in front of the API keeps a log of its own, with network addresses. How long hosting keeps that has to be decided before release.
