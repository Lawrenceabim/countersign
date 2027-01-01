# ADR 0015: A system keeps its identity, and each description is a version

- **Status:** Accepted
- **Date:** 2027-01-01

## Context

Later, an approval has to show what the approver saw. If a description is edited in place, the old text is gone and the approval proves nothing. Also, people rarely know everything about a system on the day they register it.

## Decision

- **A system and its description are two tables.** `AISystem` holds what stays the same thing over time: name, stage, date of first use and owner. `SystemVersion` holds the description: purpose, vendor, model, data, people and regions.
- **A version is final.** Each change of the description saves a new one. The server's database account may not change or delete a version, and a trigger refuses changes from everyone else too.
- **Saving says which version it is based on.** If somebody was faster, the API answers 409 and keeps nothing. The page keeps the person's text and shows what the newer version changed.
- **Name, stage, date and owner don't make a version.** They say where the system is today. The audit log records each change.
- **Only the name and the purpose are required.** Everything else may be empty, and the page shows it as "Not recorded".
- **The stage says nothing about approval.** A system can be in use and never approved. That is exactly what a register should bring to light.
- **The owner is a member with the contributor role, or nobody.** If that person leaves or loses the role, the system stays, has no owner, and the audit log says so.
- **A new right, `assign_owner`.** Reviewers and administrators have it for every system, and contributors for their own. Administrators still can't edit a system.
- **Composite foreign keys.** They include the organisation, so a system can't have an owner or a version from another one, even if our code has a bug.

## Alternatives

- **Edit in place and rely on the audit log.** The log would then need every full text, and would be the only place to find out what was approved.
- **A version for every change, also of the stage.** Simpler to explain, but an approval would look outdated whenever somebody corrects the date of first use.
- **The owner as free text.** Easier, but then nobody has the rights that come with it, and nobody notices when the person leaves.

## Consequences

- **A mistake in a description stays visible in the history.** So the form asks people not to paste real data.
- **An organisation with only an administrator can register systems, but not describe them again.** It has to invite a contributor or a reviewer.
- **The list comes in one piece**, and the browser searches it. That is fine for hundreds of systems. With thousands, the API will need pages and a search of its own.
- A decision will point to a version. That comes with reviews.
