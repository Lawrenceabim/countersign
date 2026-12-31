# ADR 0009: Organisations, roles in code, and invitation links

- **Status:** Accepted
- **Date:** 2026-12-31

## Context

Several organisations share one Countersign. Nobody may see that another one exists, and inside one organisation the power to manage people must stay apart from the power to accept risk.

## Decision

- **Five fixed roles**: contributor, reviewer, approver, auditor and administrator. A person can have several. An auditor has no other role, because they check the work of the rest. The database enforces this too.
- **The rules are plain functions in `permissions.py`**, not rows in a table. A table would suggest that customers can change them. One test compares the code with the whole table from the plan.
- **"Owner" is not a role.** It will belong to one system or control. `may()` already knows what an owner can do.
- **Not a member means 404**, with the same answer as for an organisation that doesn't exist. A test finds every such address by itself and tries it from the wrong organisation.
- **Administrators can't change their own roles.** Otherwise one could quietly become an approver. An organisation always keeps at least one administrator, also when two leave at the same moment.
- **People join with a link** that works once and for 7 days. Its secret is behind the `#`, which browsers don't send to servers, and the database keeps only a hash. An invitation is a table of its own and not a membership in waiting, so no check can mistake one for the other.

## Consequences

- Countersign can't send emails yet, so administrators pass links on themselves. That also means **an email address is not proven**: the first person with the link chooses the password. For that reason an invitation is never shown to someone just because they signed in with its address.
- The link tells its holder whether the invited address already has an account.
- An administrator can still ask a second administrator, or invite a second address of their own, to get another role. The audit log will make that visible. It can't prevent it.
- Isolation is checked only in the application so far. Row-level security in PostgreSQL follows, as the second lock.
