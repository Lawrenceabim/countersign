# ADR 0021: Still pictures on the working pages, and a live statue beside the sign-in form

- **Status:** Accepted
- **Date:** 2027-01-01

## Context

The start page has three 3D scenes, but the pages behind the sign-in had large empty areas beside short lists. People work there, so the pictures must not slow anything down or compete with the words. The sign-in page showed a still picture of Lady Justice, and she should move.

## Decision

- **Still pictures of the same 3D models** fill the space. Each part of the product has its own behind the title, so that people also recognise where they are. All of them together are about 180 KB, and a page loads at most three.
- **They only take space that is left over.** A short column gets a picture if at least 11 rem are free, and so does the end of a short page. This is a container query, so no script measures anything.
- **They say nothing.** Screen readers skip them, and small screens and paper don't get them. Nothing in them looks like data.
- **Lady Justice is live on the sign-in, demo and invitation pages.** A picture shows at once. The scene replaces it when it has loaded. Both have the same camera and are cut off at the same edges, so nobody sees the change.
- **The picture stays** on small screens, with reduced motion, with data saving, on weak devices, without a graphics chip, or if the scene can't load. The form never waits for the scene.

## Alternatives

- **Live 3D on every page.** It would load 1.3 MB and keep the graphics chip busy while people read and write.
- **Charts to fill the space.** With a handful of systems they would say nothing that the lists don't.

## Consequences

- If a model or the light changes, the pictures have to be taken again with `sculpture/pictures.mjs`.
- The title of each page starts a little lower than before.
