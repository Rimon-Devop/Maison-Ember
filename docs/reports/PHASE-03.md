# Phase 3 report: 25 December 2026
## Scope and status
Goal: database, sign-in, permissions and private demos, running locally.
**Build and tests: PASS. Gate: waiting for the owner's security review.** Nothing is deployed and no hosted project exists.

## What works now
| Area | Works locally |
|---|---|
| Accounts | Register, confirm by email, sign in and out, reset the password, edit a name. Email is captured, never sent |
| Permissions | Eight roles limited by restaurant, checked by the database on every request |
| Staff access page | Switch restaurant, see and change staff roles, see recent changes |
| Private demo | Own copy for two hours, role switching, reset, end, automatic cleanup |
| Guest links | Database part only; Phase 6 uses it |

Without backend settings the build shows openly disabled pages, as before. `/admin/` is still the design prototype with invented data.

Decisions: [ADR-010](../adr/ADR-010-backend-foundation.md). Contracts: [API](../API.md).

## Tests
| Check | Command | Result |
|---|---|---|
| Format, lint, types, unit, build, browser | `npm run check` | Exit 0: 41 unit, 212 browser |
| Same browser tests with photographs on | `NEXT_PUBLIC_PHOTOS=on` | 212 passed |
| Real database: tokens, sessions, roles, demos, races | `npm run test:db` | 89 passed, all migrations applied to an empty database |
| Connected site in a browser, with axe at 320, 390, 768 and 1440px | `npm run test:e2e:backend` | 9 passed |
| Privileged keys in the 231 built files | same command | None |
| Known vulnerabilities | `npm audit` | 0 |
| All of the above except the photograph build, on a clean machine | [GitHub Actions](https://github.com/Rimon-Devop/Maison-Ember/actions/runs/51823632302) | Passed |

Environment: Postgres 17, Supabase Auth and PostgREST in Docker; Chromium. No test was skipped.

**Do the tests notice faults?** Four faults were added on purpose: row rules off on one table, an extra write grant, an unsafe public function, and a staff check that always says yes. 15 tests failed. The database was then rebuilt.

### Covered
- Forged, unsigned, edited, expired and wrong-audience tokens; tokens without a live session; another person's session ID.
- Sign-out, ban, password reset, removal and archived branch, all effective on the next request.
- All eight roles against a hand-written permission list; other branches; self-promotion; direct table access for every role.
- Two demos attacking each other with copied IDs; expiry; ten starts at once; six visitors racing for the last place.
- Guest links: wrong, expired, replaced, malformed, guessed.

### Not tested
A hosted Supabase project, real email delivery, Firefox, Safari, phones, screen readers, 200% zoom, restore from backup, load.

Screenshots at five widths: [docs/evidence/phase-03](../evidence/phase-03).

## Found and fixed
- The local API accepted a correctly signed token meant for another service. Our session check now refuses it.
- The site-wide notice sat outside any page landmark, which makes it harder to find with a screen reader.

## Security: open points
| Point | Severity | Plan |
|---|---|---|
| Limits per address may be avoidable if the hosted gateway passes on a caller's own address header | Medium, unverified | Check on the hosted project before any public demo |
| No second sign-in step for owners and managers | Medium | Before any hosted staff account |
| Sessions are kept in browser storage, so a script injection would expose them | Known limit of a static site | Strict script policy, short sessions |
| Other sites can frame the pages | Medium | Needs a host with response headers (ADR-006) |

No critical or high finding is known. This is self-testing, not an independent audit.

## Photographs
18 images from the owner's Muse account were checked at full size and none was rejected. They are built into the site behind a setting but **are not in this repository**: the right to publish them is not confirmed. With photographs on, slow-phone lab LCP was 1.28 to 2.17 s (target 2.5 s).

## Owner decisions
1. Approve or question the security design.
2. Confirm that Muse's terms allow public use of the images.
3. Approve the design, wordmark and fonts.
4. Whether to create a `main` branch.

## Next
Phase 4: restaurants and owner administration. It starts only after explicit approval.
