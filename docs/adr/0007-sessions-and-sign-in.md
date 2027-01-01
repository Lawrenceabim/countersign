# ADR 0007: Server-side sessions, and no public sign-up

- **Status:** Accepted
- **Date:** 2026-12-31

## Context

An approval is only worth something if we know who gave it. So a stolen or forgotten session has to end quickly, and guessing a password has to be slow.

## Decision

- **Sessions live in PostgreSQL**, and the browser holds only a random key in a cookie that scripts can't read. A signed token (JWT) would save a query, but it stays valid until it expires, even after we want it to end.
- **A session ends** after an hour without use, 12 hours after sign-in, when the account is closed, or when the person ends it. A changed password ends all the others.
- **Passwords** are hashed with Argon2id. They need 12 characters and may not be on Django's list of common ones.
- **Every change needs a CSRF token**, sign-in included. Otherwise another site could sign a visitor in to an attacker's account.
- **Guessing is limited** within 15 minutes: 5 tries for one account from one address, 30 for one account, 60 from one address. PostgreSQL does the counting, so several servers share one count and we need no Redis. The table stores keyed hashes, not email or network addresses.
- **An unknown address, a wrong password and a closed account get the same answer.**
- **The API is closed by default.** A test goes through every address and fails if a new one is open by mistake.
- **Nobody can sign up.** `create_account` makes the first account. Invitations follow with organisations. No account is a superuser that sees everything.

## Consequences

- Every signed-in request reads the session from the database.
- Somebody who guesses from six or more addresses can block an account's sign-in while they keep going. Open sessions are not affected. The limit is a compromise between that and unlimited guessing.
- `DJANGO_TRUSTED_PROXIES` has to match the hosting. Too high, and visitors can fake their address. Too low, and all visitors share one limit.
- Not built yet: password reset by email (until then, see [ADR 0022](0022-reset-links.md)), a second factor, and a check against leaked passwords. The list of common passwords is short: it lets `passwordpassword` through. All three should exist before real organisations use this.
