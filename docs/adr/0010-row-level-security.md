# ADR 0010: The database keeps organisations apart too

- **Status:** Accepted
- **Date:** 2026-12-31

## Context

All organisations share the same tables. So far, only the application's filters kept them apart, and one forgotten filter would show one customer's records to another. A database for each organisation would be safer, but every migration and backup would multiply.

## Decision

- **Row-level security** on every table with an `organisation_id`. PostgreSQL adds the filter itself, for reading and for writing. No setting means no rows.
- **Each request tells the database who is asking**, inside its transaction. The setting ends with the transaction, so a reused connection can't carry it into the next request.
- **The API opens an organisation only after it has checked the membership.** Before that, a person can read their own memberships, and the holder of a link that one invitation. They can't change either.
- **The API has a database account of its own.** The owner of a table is exempt from its policies, so the owner only runs migrations. `ACCESS` in `apps/core/database.py` lists what the API may do with each table. A table that isn't in the list stops the deployment, so somebody has to decide.
- **The API refuses to start** with an account that is exempt from the policies.
- **In tests, every request runs with the restricted account.** Tests that run as the owner would pass with broken policies.

## Consequences

- A forgotten filter now shows too little and not too much. That is a visible bug, not a leak.
- This protects against mistakes in our code. It doesn't stop somebody who can run any SQL as the API, because they could choose another organisation in the setting.
- Accounts, sessions and sign-in attempts have no policy, because they don't belong to one organisation.
- PostgreSQL's own checks of foreign keys ignore the policies. Later tables that point at each other therefore include the organisation in the key.
- Every new table needs a policy in its own migration and a line in `ACCESS`. Tests fail without them.
- Hosting needs two sets of database credentials, and only the migration step gets the owner's.
