# ADR-006: Hosting, CI, cost and recovery
Status: **accepted by the owner, 25 Dec 2026**. No account, project or deployment has been created.

## Frontend host
Build one static output that works on either host.

| | GitHub Pages | Cloudflare Pages |
|---|---|---|
| Cost for this size | $0 | $0 |
| Custom security headers | No supported setting known; confirm by inspecting a deployed response | Supported with a `_headers` file (100 rules, 2,000 characters per line) |
| Stops other sites framing staff screens | No; `frame-ancestors` is ignored in a meta tag | Yes |
| Limits | 1 GB site, 100 GB/month soft bandwidth; not for businesses, e-commerce or SaaS | 500 builds/month, 20,000 files |
| New account | No | Possibly |

**Recommendation: Cloudflare Pages for the full platform**, because staff screens need clickjacking protection. GitHub Pages remains suitable for a public-only version. Page-specific CSP hashes may exceed header limits, so script hashes can stay in each page's meta tag while headers carry `frame-ancestors`, HSTS, nosniff and referrer policy. The final choice belongs to Phase 14 and does not block Phase 1.

If GitHub Pages is chosen, the site must be compiled and published by a GitHub Actions workflow. That is an exception to the usual main-root publishing preference and needs approval.

The repository is named `Maison-Ember`, while the kit uses `maison-ember`. Base path is configurable; test exact casing at deployment. Renaming the repository to lowercase would remove the ambiguity, but is optional.

## Backend: Supabase Free, checked 25 Dec 2026
| Limit | Effect |
|---|---|
| Paused after 1 week of inactivity | Public pages use a published snapshot; booking shows "unavailable". No keep-alive tricks. |
| 2 active projects | Use one hosted demo project; run tests locally and in CI |
| 500 MB database, 5 GB egress, 1 GB storage | Demo sessions need caps (ADR-008); site images stay with the static host |
| Built-in email: 2 per hour, project team members only | **Public email signup and password reset cannot work on the hosted demo without a separate mail service** |
| Realtime: 200 connections, 100 messages/second | Kitchen uses Realtime with polling fallback |
| Edge Functions: 256 MB, 2 s CPU, 150 s duration | Reports and workers run in small SQL batches |
| Automatic backups not relied on | Scripted export and a tested restore |

Email login, verification and reset are built and tested locally with a captured inbox. The hosted demo uses isolated anonymous sessions instead. Any change to this needs an approved mail provider.

**Expected recurring cost: $0 for a small demo.** This is not a guarantee or a service level. Paid Supabase, a domain or email service would need approval.

## CI
On pull requests and main: clean install, lint, types, unit tests, migrations from empty, database policy and concurrency tests, build, Playwright, accessibility, secret and dependency scans. Read-only token, actions pinned by SHA, no secrets for forks. Deployment is a separate manual workflow added only in Phase 14.

## Local database blocker
**Resolved on 25 Dec 2026:** the owner allowed the host, and the database runs in the cloud container.

Docker starts in this cloud container, but pulling Supabase's Postgres image failed because its download host is blocked. Before Phase 3, one of these is needed:
1. Allow `d2glxqk2uabbnd.cloudfront.net` for this environment, then retest. Other image hosts may surface.
2. Run database tests in GitHub Actions or on the owner's computer with Docker.

## Recovery
Keep the last tested build and commit. Database fixes move forward with reviewed migrations. A server-side switch disables public writes. Restore is rehearsed only in a disposable database.
