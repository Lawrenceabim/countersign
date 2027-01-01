# ADR 0013: The site's types come from the API, and pages change without reloading

- **Status:** Accepted
- **Date:** 2027-01-01

## Context

The site described the API's answers by hand. If a field is renamed in Python, nothing warns us, and a visitor finds out. Also, each page was loaded from scratch, which asked for the session and the organisations again each time and made the menu flicker.

## Decision

- **drf-spectacular writes `backend/openapi.yaml` from the code**, and openapi-typescript makes `frontend/src/api/schema.ts` from it. Both files are in the repository, so a pull request shows what changes in the API.
- **Every address in `call()` is checked against those types**, with what it accepts and answers. A field that no longer exists stops the build.
- **The tests compare every answer of the API with the description.** Some views are described by hand, so the description alone could be wrong. An undescribed field fails as well.
- **React Router, in its simplest mode.** The frame stays while the page inside changes. The title then takes the focus, because a screen reader would otherwise say nothing.
- **The menu shows only what the person may open**, from `allowed_actions`. This is a courtesy and not a protection: the API checks each request.
- **The account menu is a button with a list of links**, not an ARIA menu, which would need arrow keys.

## Consequences

- The description isn't served to the public. It can be later, if customers want to connect their own tools.
- Changing the API takes two more commands. CI fails if someone forgets them.
- The plan also names TanStack Query and Radix. They wait until a page needs them: shared data that goes stale, or dialogs.
- Tests look for accessibility mistakes with axe. It finds only some of them, and in these tests it can't judge colours.
