# 04 — Architecture and engineering decisions
Proposed baseline; validate in Phase 0 and document ADRs (decision/rationale/tradeoffs/alternatives/compatibility, owner signoff). Do not assume current package versions. Initial design is modular monolith + managed relational DB rather than microservices. Stable dependencies with lockfile; supported Node LTS and package manager (npm default), TypeScript strict, ESLint, formatter, build reproducibility; verify Next/React compatibility using official docs. Root repo has source in main. Prefer $0 demo.

## Runtime boundary
Browser (Next.js App Router static export, React, TypeScript + custom CSS/Tailwind, accessible headless primitives if needed) -> HTTPS Supabase API/auth/Edge Functions -> PostgreSQL transactions, RLS, private tables, storage; scheduled jobs trigger outbox. Use Supabase JS SDK with publishable key in browser only, user JWT for authenticated queries, narrowly scoped functions for mutations; no direct anonymous insert/update private tables. Operational screens load authenticated live data and show true failure state. Use query/cache library if warranted (TanStack Query); never cache tenant/guest data globally or persist sensitive query caches. Invalidate scoped cache after mutations, clear at logout/location switch. No speculative reservation or stock success. Realtime optional for KDS/reservation updates with scoped subscriptions; fallback bounded polling/reconnect and refresh. Avoid heavy subscriptions at scale. JSON schema runtime validation (Zod or equivalent) both Edge/backend and browser UX; authoritative server. Use accessible chart/table pairs and real aggregate data.

Next static export: `output: 'export'`, `trailingSlash: true`, correct basePath (e.g. /maison-ember for project GH Pages) and asset URLs; no Next server actions, server API routes, per-request middleware or dynamic SSR in export. Dynamic entities use static shell + query (e.g. /location/?slug=..., /admin/reservations/?id=...) or pre-render seeded public fixed locations, no unknown dynamic routes requiring server at runtime. Use safe Suspense around client query parsing if required. Images pre-optimized/local; no reliance on default Next server image optimizer in export. If public content needs SEO metadata per dynamic branch/language, generate vetted static metadata from published config at build or choose runtime hosting by ADR; CMS updates live fetched menu/copy immediately, static metadata/build fallback may lag until approved rebuild. For paused backend, public approved static content can show tagged last-published snapshot; transactional pages report unavailable, never create fake bookings. Private `noindex` pages, no social share private PII, no real Restaurant rich results masquerading as actual location.
- Recommended static frontend deployment: GitHub Actions build and publish out/ from main source; differs from user's usual main-root branch publish because source must be compiled. Request approval before Pages source change. If owner insists branch main/root output, separate source/build arrangement only after review; do not commit build debris or secrets just to meet preference.
- Alternative: Cloudflare Pages static frontend or other host supporting secure headers. Full-stack runtime Next (Cloudflare Workers adapter or other provider) only if static limits materially impact required SSR/security; verify compatibility and cost, approve before change. If host cannot set required CSP/security headers, test meaningful meta CSP where supported (frame-ancestors not supported in meta), strict backend CORS/auth and avoid pretending complete header coverage; choose header-capable host if release threat model requires it.
- Free Supabase inactivity/quotas and email restrictions may interrupt hosted demo; check current provider terms, regional availability, quotas and account state before deployment. Do not circumvent limits. Public static demo or read-only admin with local full-feature recording if isolated backend cannot be hosted. No real paid production service or reliance on SLA.

## Suggested folders
```
maison-ember/
  CLAUDE.md README.md START_PROMPT.md PROGRESS.md
  docs/ (specs, adr/, TRACEABILITY.md, reports/, evidence/)
  assets/ (asset guide/register, source notes; no unlicensed binaries)
  templates/
  app/ (Next app router, route groups (public), (auth), (guest), (admin), (staff))
  components/ (brand, public, booking, dashboard, pos, kitchen, shared primitives)
  features/ (locations, menus, reservations, events, orders, inventory, finance-demo, notifications, reports, auth, demo)
  lib/ (typed api, validation, formatting, locale, security client helpers)
  styles/ (tokens, fonts, responsive motion)
  public/ (approved optimized images, fonts/credits, favicon)
  supabase/ (config, migrations, seed.sql or scripts, functions/, tests/)
  tests/ (unit, integration, e2e, snapshots, fixtures)
  scripts/ (seed, verify, safe demo reset, media optimize)
  .github/workflows/ (CI; deploy after approval)
  .env.example (only browser-safe placeholders; backend env separately documented)
```
Actual file layout can adapt but preserve clear concerns. Do not place secrets or PII in public/. Reusable UI primitives and feature-specific hooks/services; avoid monolithic pages. API client typed; runtime validation of response when useful. Use generated DB types from migrations, don't hand-maintain duplicates. Avoid duplicated business logic in UI. API stable response contracts in docs/05; use versioned endpoints/RPC names, DB migrations with forward-only version strategy plus reviewed compensating migrations. No destructive schema reset outside disposable local environment. Use SQL parameterization and transactional RPC; privileged SECURITY DEFINER functions require fixed search_path, fully-qualified objects, revoke default execute, explicit grants, caller/auth scope validation; use invoker whenever possible. Test grants and policies directly.

## Local/staging/demo separation
Local dev: Supabase CLI/dev stack (Docker-compatible environment if available); fixtures generated reproducibly, dynamic dates relative to frozen reference time optional; CI local ephemeral DB. If Claude cloud cannot run Docker or browsers, report blocker and use isolated approved dev project/CI; never use production as test. No dependency installation without inspection, no untrusted downloaded scripts. Separate dev/staging demo projects and credentials; public sandbox no real data; reserve an ephemeral per-session or org clone with TTL/quota; read-only shared demo if not feasible. Test real hosted integration after local.
Environment variables: see templates/env.example.txt. Browser only URL, publishable key, base path and public origin. Separate Edge secret store and scheduler Vault; redact env output. Payment provider optional backend adapter; capture-only email; demo mode must fail closed if real-send/real-charge attempted.
Potential endpoints: Edge functions or service-specific RPC for listing availability, reservation create/update/cancel, orders, inventory, payments, admin actions. Use rate limits and structured domain error; API version in path/function. Public scopes immutable according to DB, authorization on every request.

## Required ADRs (Phase 0)
- ADR-001 stack + exact pinned versions/runtime compatibility + static export vs SSR.
- ADR-002 DB transaction and overlap exclusion constraint, occupancy model/timezones.
- ADR-003 permissions/org/branch/session isolation & identity trust boundaries, guest token, RLS grants.
- ADR-004 inventory/order/payment lifecycle and idempotency, currency/tax demo.
- ADR-005 frontend sitemap, design system + imagery rights, responsive/motion.
- ADR-006 hosting, CI/test environments, free limits, secrets, failure mode & restore.
- ADR-007 notification outbox, capture adapter, optional n8n and sandbox payment.
- ADR-008 demo session isolation, quotas, privacy and user-visible restrictions.
- ADR-009 localization and runtime vs static CMS/SEO.
No need to ask owner about small naming choices; ask when architecture costs/security/release scope or design changes. Update ADR for material decisions.
