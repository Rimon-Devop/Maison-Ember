# Phase 0 report: 25 December 2026
## Scope and status
Goal: plan, feasibility and design direction. No feature P01–P27 is implemented.
**Gate: ready for owner review.** Planning is complete; two later blockers are listed below.

## Decisions
| ADR | Decision |
|---|---|
| [001](../adr/ADR-001-stack-and-runtime.md) | Static Next.js 16 with Supabase; TypeScript 6.0.3 and ESLint 9 for compatibility |
| [002](../adr/ADR-002-reservations-and-time.md) | PostgreSQL itself rejects overlapping table bookings |
| [003](../adr/ADR-003-identity-and-isolation.md) | Private tables, narrow API, roles from database membership |
| [004](../adr/ADR-004-orders-stock-money.md) | Stock changes once, when an order is accepted |
| [005](../adr/ADR-005-design-direction.md) | "The pass" design direction |
| [006](../adr/ADR-006-hosting-and-ci.md) | $0 target; Cloudflare Pages recommended for the full platform |
| [007](../adr/ADR-007-notifications-and-automation.md) | Capture-only outbox; optional n8n |
| [008](../adr/ADR-008-demo-isolation.md) | A temporary private restaurant per demo visitor |
| [009](../adr/ADR-009-language-cms-seo.md) | English, then draft Dutch; structured CMS |

Tests, critical races and core flows: [test and security plan](../adr/TEST-AND-SECURITY-PLAN.md). Scope: [traceability](../TRACEABILITY.md).

## Changes and evidence
Starter kit imported unchanged, then `PROGRESS.md` and `docs/TRACEABILITY.md` updated. Layout studies are design mock-ups, not runtime screenshots: [Home](../adr/layouts/home.png), [Menu](../adr/layouts/menu.png), [Reservations](../adr/layouts/reserve.png), [Staff overview](../adr/layouts/admin.png).

## Checks run
| Check | Result |
|---|---|
| Git author and committer (`git var`) | Noor Sikder Rimon for both. Set by environment variables; the machine's global config names a different identity, and commits are signed with a platform key |
| Repository | Empty before this work; default branch setting is `main`; visibility is **public** |
| Tools | Node 22.24, npm 10.9, Docker 29.10, Playwright's Chromium. No Supabase CLI, Deno, gitleaks, Firefox or WebKit |
| Package compatibility | Peer ranges read from npm; TypeScript 7 and ESLint 10 ruled out |
| Docker | Starts. Supabase Postgres image pull **failed**: `d2glxqk2uabbnd.cloudfront.net` blocked |
| Official docs | Next.js, Supabase, Cloudflare, GitHub, PostgreSQL 17, OWASP ASVS and font licences read where relevant |
| Palette contrast | Calculated; three combinations restricted |

Not run: installation, build, lint, unit, SQL, RLS, concurrency, browser tests and accessibility checks. There is no application to test.

## Security
Threat model and controls are designed, not tested. Main residual risk: browser-stored sessions, reduced by CSP and no third-party scripts. The repository is public, so all committed specifications become public when pushed.

## Operational status
Local planning only. Nothing deployed; no accounts created; no cost. The owner approved five documentation hosts for the cloud environment. Docker was started briefly for a check and stopped.

## Issues found in the specification
| Finding | Resolution |
|---|---|
| Closing time and dinner length conflict with late starts | Last start 20:30; turnover may pass closing |
| Bookings under 24 hours ahead cannot be cancelled online | Stated before confirmation |
| Supabase's free email reaches team members only | Test email accounts locally; use anonymous sessions in the hosted demo |
| Ordering is built before stock and payments | Stock-tracked dishes stay unavailable until Phase 9 |
| Several seed dishes have unverified allergens | Never shown as safe |
| Kit traceability omitted Q35, Q36 and the security controls | Added |
| Repository casing differs from the kit | Base path is configurable |

## Blockers
| Blocks | Missing |
|---|---|
| Phase 1 gate | Approved photographs A01, A02, A03, A05, A08, A09, A12, plus wordmark approval |
| Phase 3 | Database image access, or testing through GitHub Actions or another computer |

## Owner decisions
1. Approve the plan and design direction, or list changes.
2. Choose licensed photography (recommended) or reviewed, captioned generated imagery.
3. Approve pushing these documents to the public repository, or make it private first.

Later: database test location before Phase 3, Dutch reviewer before Phase 11, host before Phase 14.

## Next
After explicit approval, run the Phase 1 prompt in `docs/09_IMPLEMENTATION_PHASES.md` only.
