# Phase 12 report: 26 December 2026
## Scope and status
Goal: reports for owners and managers, computed from the real rows, with files for a spreadsheet.
**Build and tests: PASS, locally.** Nothing is deployed and no hosted project exists. Work continues with Phase 13.

## What works now
| Area | Works locally |
|---|---|
| Choosing | The last 7, 28 or 90 days or own dates, for one restaurant or all of one currency |
| Bookings | Guests, bookings, cancellations, no-shows, busy hours, and how much of the open table time is booked |
| Money | Paid and given back, by day and by method. The average order |
| Orders | Where they came from and the most ordered dishes |
| Stock | What is low now and what was wasted |
| Charts | Can be read with a mouse, a finger or a keyboard. The same numbers are in a table |
| Files | Three CSV files without guest names. Each download is recorded |
| Demo | Starts with four weeks of invented history in pounds and euros |

Decisions and definitions: [ADR-020](../adr/ADR-020-reports.md). Contracts: [API](../API.md).

## Tests
| Check | Command | Result |
|---|---|---|
| Format, lint, types, unit, build, browser | `npm run check` | Exit 0: 87 unit, 432 browser |
| Real database | `npm run test:db` | 277 passed, all migrations applied to an empty database |
| Connected site in a browser | `npm run test:e2e:backend` | 62 passed |
| Privileged keys in the built files | same command | None |
| Known vulnerabilities | `npm audit` | 0 |

No test was skipped.

**Do the tests notice faults?** Thirteen rules were removed on purpose, one at a time. Tests caught twelve at once and the last one after I added a check. All thirteen are caught now.

### Covered
- Known rows give known numbers, also around midnight and on days with 23 and 25 hours.
- Closed dates, blocked tables, groups at two tables and moved bookings.
- With nothing to divide by, the page says "N/A".
- An online payment that moves to a bill counts once.
- Pounds and euros are never in one report.
- Other roles, other restaurants and visitors get no numbers.
- Text that starts with `=`, `+`, `-`, `@`, a tab or a new line is safe in the files.
- axe and page width at 320, 390, 768, 1440 and 1920px.

### Not tested
A spreadsheet program opening the files, years of data, a hosted project, Firefox, Safari, screen readers.

Screenshots: [docs/evidence/phase-12](../evidence/phase-12). They show no photographs.

## Good to know
- Past days use today's opening hours and tables, because changes to those are not kept.
- "Guest list" is no longer announced in the staff menu. No requirement asks for it, and ADR-020 says why.

No critical or high security finding is known.

## Still needed from the owner
Confirm that Muse's terms allow public use of the images, and find somebody to check the Dutch draft.
