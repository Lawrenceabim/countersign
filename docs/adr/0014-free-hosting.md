# ADR 0014: Vercel and Neon, on their free plans

- **Status:** Accepted
- **Date:** 2027-01-01

## Context

Countersign should be online, and for now it may not cost anything. The site and the API need one shared address, because the sign-in cookie only works that way. The account that owns the tables must stay away from the running server ([ADR 0010](0010-row-level-security.md)).

## Decision

- **One Vercel project serves the site and runs Django.** `vercel.json` describes both as "services" and sends `/api/` to Django, so the browser sees one address.
- **Neon runs PostgreSQL**, in Frankfurt like the API.
- **GitHub Actions does the releases.** After CI passes on `main`, it updates the database as the owner and then asks Vercel for a new version. Vercel never learns the owner's password, and its own automatic deployments are off.
- **Each Vercel build checks the database account** and stops if that account could see every organisation. The container does the same when it starts.
- **The API checks the database's certificate** before it sends the password. Outside debug mode this is the default.
- **A workflow creates organisations and prints an invitation link.** Free plans give no command line on the server. No password passes through the workflow.

## Alternatives

- **Render for the API.** Also free without a card, but it sleeps after 15 minutes and then needs about a minute to wake up. It would also be a third company to trust.
- **A small server of our own.** More control, but it costs money and somebody has to keep it up to date.

## Consequences

- **The plans have limits.** Vercel's free plan is only for personal, non-commercial use, and includes 4 hours of computing time a month. Neon includes 1 GB, and the database sleeps after 5 minutes. At a limit the service pauses instead of charging. Before a real customer uses Countersign, we need paid plans and proper backups.
- **Vercel Services are in beta.** If they change, the Docker images still run anywhere.
- **A migration runs about a minute before the new code.** The old code must still work with the changed tables. So we add first, and remove in a later release.
- **The server log is kept for an hour.** The audit log is in the database and isn't affected.
- The security headers are in `nginx.conf` and in `vercel.json`. A test keeps them the same.
