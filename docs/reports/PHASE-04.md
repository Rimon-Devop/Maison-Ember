# Phase 4 report: 25 December 2026
## Scope and status
Goal: restaurants and owner administration, running locally.
**Build and tests: PASS. Gate: waiting for the owner's review.** Nothing is deployed and no hosted project exists.

## What works now
| Area | Works locally |
|---|---|
| Restaurants | Add, edit, publish, take off the site, archive, restore |
| Each restaurant's settings | Currency, time zone, formats, opening hours, booking rules, guest information |
| Public pages | Show the live details. A new restaurant opens by its link and after a refresh, and joins the list |
| Staff | Roles, invitation links, removal from one restaurant or from all |
| Second sign-in step | Owners and managers need an authenticator code before any staff data loads |
| Record of changes | Every change above, by restaurant and in its local time |
| Phones | All staff pages work from 320px |

Menus and bookings still cover only the three built-in restaurants, with sample data. A new restaurant's page says that its menu and booking are not available yet. Planned staff tools are listed as not built. `/admin/` is still the design prototype.

Decisions and differences from the plan: [ADR-011](../adr/ADR-011-restaurants-and-staff-administration.md). Contracts: [API](../API.md).

## Tests
| Check | Command | Result |
|---|---|---|
| Format, lint, types, unit, build, browser | `npm run check` | Exit 0: 45 unit, 252 browser |
| Same browser tests with photographs on | `NEXT_PUBLIC_PHOTOS=on` | 252 passed |
| Real database | `npm run test:db` | 116 passed, all migrations applied to an empty database |
| Connected site in a browser | `npm run test:e2e:backend` | 17 passed |
| Privileged keys in the 259 built files | same command | None |
| Known vulnerabilities | `npm audit` | 0 |

Environment: Postgres 17, Supabase Auth and PostgREST in Docker; Chromium. No test was skipped.

**Do the tests notice faults?** Four rules were weakened on purpose. Without the second step, version check and invited address, 5 tests failed. With managers treated as owners, 11 failed. The database was then rebuilt.

### Covered
- Another restaurant's ID, and an owner of one group acting on another, are refused by the server.
- A manager who loses the role cannot save from a page left open. A removed host loses the open page's access.
- A stolen, used, withdrawn or expired invitation does not work.
- Two people editing one restaurant do not overwrite each other. Two requests cannot archive the last two restaurants.
- Two demos in separate browsers do not see each other's changes, and neither changes the public site.
- Switching restaurants never shows the other one's text, money or time.
- Backend down: public pages keep their built details with a note; staff pages report it, claim no save and keep what was typed.
- axe on staff pages at 320, 390, 768, 1440 and 1920px.

### Not tested
A hosted Supabase project, real authenticator apps on a phone, Firefox, Safari, screen readers, 200% zoom, load.

Screenshots at five widths: [docs/evidence/phase-04](../evidence/phase-04). They show placeholders where photographs will go, because the right to publish the photographs is not confirmed.

## Found and fixed
- The restaurant list could change order after an edit.
- A staff list could skip a reload if a change finished while it was still loading.

## Security: open points
| Point | Severity | Plan |
|---|---|---|
| Limits per address on a hosted gateway | Medium, unverified | Check before any public demo |
| Lost phone needs manual help in the backend | Low | Write the steps before hosting |
| Sessions in browser storage | Known limit of a static site | Strict script policy, short sessions |
| Other sites can frame the pages | Medium | Needs a host with response headers (ADR-006) |

No critical or high finding is known. This is self-testing, not an independent audit.

## Owner decisions
1. Approve or question Phase 4 and ADR-011.
2. Confirm that Muse's terms allow public use of the images.
3. Approve the design, wordmark and fonts.
4. Whether to create a `main` branch.

## Next
Phase 5: menus and content editing. It starts only after explicit approval.
