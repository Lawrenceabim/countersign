# ADR 0011: An audit log that can only grow

- **Status:** Accepted
- **Date:** 2026-12-31

## Context

Countersign has to show later who gave whom which right, and who decided what. A log that an administrator could edit proves little. A log that misses changes proves even less.

## Decision

- **The event is saved in the transaction of the change**, by the same service. If one fails, neither is saved.
- **The table is append-only.** The API's database account may read and add, nothing else. Triggers refuse updates, deletions and truncation to the owner of the tables too, so a later migration can't rewrite history by accident.
- **An event says** who, what, which record, whom it was about, the values before and after, when (by the database's clock), and the number of the request. The answer carries the same number as `X-Request-ID`.
- **People are references, not copies.** The page shows their current name and address.
- **Sign-ins and password changes appear in the log of every organisation the person belongs to.** An account has no organisation of its own, and an auditor asks who had access.
- **Reviewers, approvers, auditors and administrators can read it.** Contributors can't.

## Consequences

- Somebody who controls the database as its owner can remove the triggers. A chain of hashes would only help if its latest value were kept somewhere else, so it waits until there is such a place.
- An organisation can see when its member signed in, even if they came to work for another one.
- Failed sign-ins aren't in the log. Anybody on the internet can cause them, and nothing can be deleted from it. Signing out isn't either, because most sessions just expire.
- The email address of somebody who was invited stays in the log, even if they never join. A procedure for requests to erase personal data is needed before real customers use this.
- Names of events are stored for good. A new one can be added, but none can be renamed.
- The log starts with this version. Earlier changes aren't in it.
