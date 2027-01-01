# ADR 0022: Only the operator makes password reset links

- **Status:** Accepted, until Countersign can send emails
- **Date:** 2027-01-01

## Context

Someone who forgot their password had no way back in. Usually a site emails a link, which proves that the person owns the address. Countersign doesn't send emails yet, so somebody has to pass the link on, and whoever does that could use it.

## Decision

- **Only the operator, who runs the database, makes a reset link.** It is one call of the database function `password_reset_link`. The operator can already change everything in the database, so this gives nobody new power.
- **An administrator can't make one.** With the link, they could sign in as an approver and approve a system in that person's name. The product exists to prove who approved what. An account can also belong to several organisations, and no single one may open it.
- **The API can't make one either.** Its database account may read and delete these rows, but not add or change them.
- **A link works once, for one hour,** and a new one replaces the old one. The database makes the secret and keeps only its hash. The secret is after the `#` of the address, so no server log contains it.
- **After a reset** every session of the person ends, they sign in with the new password, and the audit log of each of their organisations has an entry. Changing the password in the usual way also ends an open link.
- **A link that doesn't work never says why.** Closed accounts and the demo get none.

## Alternatives

- **Administrators make links for members who belong to no other organisation.** That protects other organisations, but not the approver in this one.
- **A GitHub workflow makes the link.** In a public repository, everyone can read its log. For the same reason, the workflow that creates an organisation now refuses to run in a public repository.

## Consequences

- The operator has to check who is asking before they send a link.
- The audit log shows that a link was used, but not who made it or when.
- Once emails exist, people can ask for a link themselves and nobody else sees it.
