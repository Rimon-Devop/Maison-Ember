# Phase 7 report: 26 December 2026
## Scope and status
Goal: pickup and table orders priced by the server, order tracking, and guest accounts.
**Build and tests: PASS, locally.** Nothing is deployed and no hosted project exists. Work continues with Phase 8.

## What works now
| Area | Works locally |
|---|---|
| Ordering | Live menu, choices, notes, one list per restaurant, live total with example tax, pickup times |
| Table orders | A printed code opens the menu for that table. Managers can replace the code |
| Tracking | Private link, progress, cancelling until staff answer |
| Account | Coming and earlier visits, saved details, adding an earlier visit, deleting the account |
| Staff | Orders page with each step, refusal with a reason, ordering rules, printable table cards |
| Demo | Visitors order as a guest in their own copy |

Guests pay at the restaurant. The site takes no payment and says so. Decisions: [ADR-014](../adr/ADR-014-orders-and-guest-accounts.md). Contracts: [API](../API.md).

## Tests
| Check | Command | Result |
|---|---|---|
| Format, lint, types, unit, build, browser | `npm run check` | Exit 0: 69 unit, 324 browser |
| Real database | `npm run test:db` | 189 passed, all migrations applied to an empty database |
| Connected site in a browser | `npm run test:e2e:backend` | 40 passed |
| Privileged keys in the built files | same command | None |
| Known vulnerabilities | `npm audit` | 0 |

No test was skipped.

**Do the tests notice faults?** Five rules were removed on purpose, one at a time, and the database was rebuilt after each. Tests failed for all five: the price check, the pickup limit, the table signature, the account owner check, and the rule that a visit belongs to one account.

### Covered
- Changed prices, tax rates and sold-out dishes between the total and the order.
- Forged totals, wrong choices, odd quantities, dishes from another restaurant.
- Five guests for two places at one pickup time, and the same order sent four times at once.
- Wrong, mixed and replaced table codes, and a closed restaurant.
- Lost replies and outages.
- Other guests, other restaurants, kitchen staff and strangers are refused.
- axe and page width at 320, 390, 768, 1440 and 1920px.

### Faults found and fixed
- The tax split could be one penny out when shares were rounded up.
- A screen reader would have read "London" and its waiting dishes as one word.
- **From Phase 6:** its last two pushes failed in CI. The generated database types missed one field, and a fix made by hand put it in the wrong place. The file is generated again now.
- The database tests sometimes failed, because test restaurants used up the limit of thirty before adding one was tested. The order of the files is fixed now.

### Not tested
A hosted project, real phones and printed cards, Firefox, Safari, screen readers, load.

Screenshots at five widths: [docs/evidence/phase-07](../evidence/phase-07). They show no photographs, and private links and table codes only work on the test machine.

## Good to know
- No email is sent. A guest without an account must keep the link.
- The order page asks for news every half minute.
- Dish photographs still cannot be changed from the menu editor. That was optional.

No critical or high security finding is known.

## Still needed from the owner
Confirm that Muse's terms allow public use of the images. Until then they stay out of the repository.
