# ADR-021: Publishing
Status: **accepted under the owner's permission of 25 Dec 2026**. First published on 26 Dec 2026: https://rimon-devop.github.io/Maison-Ember/

## Decisions
1. **The first public version has no backend.** A hosted database needs the owner's own Supabase account and the checks in ADR-010. Until then forms are switched off and say so, and two films on `/demo/` show the software at work.
2. **GitHub Pages, published by a workflow.** The owner usually publishes from the root of `main`. That does not fit here: the root holds the source, and the site is built from it. The workflow keeps both apart, and publishes only after all tests of the public site pass.
3. **By hand, and only from `main`.** A push never changes the public site.
4. **No placeholders in public.** The workflow stops while the photographs are missing or their rights are open in the asset register.
5. **With a backend, use a host that can set headers.** GitHub Pages cannot stop other sites from framing the staff pages (ADR-006).

## The films
`scripts/record-walkthrough.mjs` films the real pages with a real local database. Only the pointer is drawn in. They were made before the photographs were approved, so they show pages without them.
