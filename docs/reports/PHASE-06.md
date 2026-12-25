# Phase 6 report: 25 December 2026
## Scope and status
Goal: real table bookings, the floor, the waitlist and private dining inquiries.
**Build and tests: PASS, locally.** Nothing is deployed and no hosted project exists. Work continues with Phase 7.

## What works now
| Area | Works locally |
|---|---|
| Guest booking | Live free times, booking, private link, change, cancel |
| Waitlist | Join a full evening, receive an offer on the private page, accept or leave |
| Private dining and contact | Both forms reach the restaurant's staff |
| Staff bookings | Day and week view, phone bookings, walk-ins, moves, status, history, corrections |
| Floor | Plan and list at any moment, blocks, tables, areas, tables that join |
| Settings | Manual confirmation, closed dates with a warning about existing bookings |
| Demo | Visitors book as a guest in their own copy |

Decisions and differences from the plan: [ADR-013](../adr/ADR-013-bookings-floor-and-waitlist.md). Contracts: [API](../API.md).

## Tests
| Check | Command | Result |
|---|---|---|
| Format, lint, types, unit, build, browser | `npm run check` | Exit 0: 62 unit, 316 browser |
| Real database | `npm run test:db` | 162 passed, all migrations applied to an empty database |
| Connected site in a browser | `npm run test:e2e:backend` | 31 passed |
| Privileged keys in the 303 built files | same command | None |
| Known vulnerabilities | `npm audit` | 0 |

No test was skipped.

**Do the tests notice faults?** Rules were weakened on purpose, then the database was rebuilt.

| Removed | Result |
|---|---|
| The restaurant lock | No table was double booked, because the overlap rule held. Three tests failed |
| The lock and the overlap rule | Eight guests got one table. Six tests failed |
| The 24-hour limit, version check, offer end, seats per table | Tests failed for each |
| The restaurant check on contact details | **No test failed at first.** A test was added, and it now fails without the check |

The race test first passed even without protection, because the requests did not really overlap. It now holds them at the same point and releases them together.

### Covered
- Eight guests for one table, a block against a booking, the same request three times.
- Start times offered on both clock-change days.
- Lost replies, outages, out-of-date pages and wrong, old or reused links.
- Another restaurant's staff, servers, kitchen and signed-out visitors are refused.
- axe on the guest and staff pages at 320, 390, 768, 1024, 1440 and 1920px.

### Faults found and fixed
- Closing a side panel lost the keyboard position.
- A refused form did not move to its first problem.

### Not tested
A hosted project, real phones, Firefox, Safari, screen readers, load.

Screenshots at five widths: [docs/evidence/phase-06](../evidence/phase-06). They show placeholders where photographs will go, and the private link is hidden.

## Good to know
- No email is sent. Guests must keep their link, and the page says so.
- An offer reaches a guest only when they open their waitlist page.
- One network may make 20 bookings an hour. Visitors behind one shared connection count together.

No critical or high security finding is known. Open points from [Phase 5](PHASE-05.md) still stand.

## Still needed from the owner
Confirm that Muse's terms allow public use of the images. Until then they stay out of the repository.
