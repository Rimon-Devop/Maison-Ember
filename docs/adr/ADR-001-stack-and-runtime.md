# ADR-001: Stack, versions and static export
Status: **accepted by the owner, 25 Dec 2026.** Checked against the npm registry and vendor docs on 25 Dec 2026.

## Decision
Next.js App Router exported as static files, with all private logic in Supabase. No Next server features are used.

| Part | Pin for Phase 1 | Why this version |
|---|---|---|
| Node.js | 24 LTS (supported to Apr 2028) | Node 22 reaches end of life on 30 Apr 2027. The current cloud container has 22.24, which also satisfies every package below. |
| Next.js / React | 16.5.3 / 19.3.1 | Compatible peer ranges |
| TypeScript | **6.0.3, not 7.1** | `eslint-config-next` 16.5.3 requires TypeScript below 6.1 |
| ESLint | **9.39.5, not 10** | React, import and jsx-a11y plugins used by Next's config do not list ESLint 10 support |
| Tailwind CSS | 4.3.5, with our own tokens | Utility layer only; no component kit |
| supabase-js / Supabase CLI | 2.121.0 / 3.8.0 | CLI installed as a dev dependency, never globally |
| Zod, TanStack Query | 4.6.7 / 5.108.9 | Validation; scoped server-state cache |
| Vitest, Playwright, axe | 5.1.2 / 1.66.1 / 4.14.1 | Test stack from docs/08 |
| Package manager | npm with a committed lockfile | Kit default |

Exact versions are re-confirmed by a clean install in Phase 1. Peer ranges were read, but nothing has been installed or built yet.

## Consequences of static export
- Not available: server actions, request-time route handlers, cookies, custom headers, redirects, proxy, ISR, default image optimisation, and dynamic routes without `generateStaticParams`.
- Record pages use a static shell plus a query, such as `/location/?slug=paris` and `/admin/reservations/?id=…`.
- `trailingSlash: true`. The base path comes from an environment variable because hosting may change (ADR-006).
- Images are resized to AVIF/WebP by a build script.
- Next emits inline scripts and a static page cannot use per-request nonces. A post-build step hashes each page's inline scripts for the Content Security Policy. Next's own SRI support is experimental, so it is a comparison, not the plan.

## Alternatives rejected
- **Server-rendered Next.js:** easier headers and per-branch SEO, but adds a paid-tier or adapter dependency. Revisit only if static limits block a requirement.
- **Vite single-page app:** simpler, but loses pre-rendered public pages.

## Phase 1 update
- The pinned versions installed, linted, type-checked and built together.
- npm now reports ESLint 9 as no longer supported upstream. It stays pinned because Next's React, import and accessibility lint plugins do not list ESLint 10. It is a development tool and is not shipped. Recheck at each phase.
- supabase-js, Zod and TanStack Query are not installed yet; nothing uses them until Phase 3.
