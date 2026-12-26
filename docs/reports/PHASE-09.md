# Phase 9 report: 26 December 2026
## Scope and status
Goal: stock that follows the orders, recipes, suppliers and purchases.
**Build and tests: PASS, locally.** Nothing is deployed and no hosted project exists. Work continues with Phase 10.

## What works now
| Area | Works locally |
|---|---|
| Stock | Balance, warning level, what is on its way, and what was sold and wasted in 30 days |
| Changes | Waste and counts with a reason. Every change is listed with the balance it left |
| Recipes | One for each of the 19 dishes, with versions. The list shows how many portions are left |
| Orders | Accepting takes the ingredients. Cancelling returns them, or records waste once cooking has begun |
| Sold out | A dish that cannot be made shows as sold out online and at the till, until a delivery comes |
| Purchases | Draft, ordered, partly received, received. Nothing is sent to a supplier |

Owners, managers and stock staff see it. Decisions: [ADR-016](../adr/ADR-016-stock-and-purchases.md). Contracts: [API](../API.md).

## Tests
| Check | Command | Result |
|---|---|---|
| Format, lint, types, unit, build, browser | `npm run check` | Exit 0: 75 unit, 372 browser |
| Real database | `npm run test:db` | 221 passed, all migrations applied to an empty database |
| Connected site in a browser | `npm run test:e2e:backend` | 50 passed |
| Privileged keys in the built files | same command | None |
| Known vulnerabilities | `npm audit` | 0 |

No test was skipped.

**Do the tests notice faults?** Eight rules were removed on purpose, one at a time, and tests failed each time: the check against negative stock, waste after cooking, the limit of a delivery, its key, the role check, old recipe versions, unit checks, and the sold-out mark.

### Covered
- Eight orders at the same moment for three portions: three succeed, and nothing goes below zero.
- From a purchase through a recipe to an order and the ledger, in the browser.
- A lost reply while recording a delivery. Sending it again adds nothing.
- A changed recipe does not change orders that were accepted before.
- Balances always equal the sum of their ledger.
- Other roles and other restaurants are refused.
- axe and page width at 320, 390, 768, 1024, 1440 and 1920px.

### Not tested
A hosted project, real tablets, Firefox, Safari, screen readers, load.

Screenshots: [docs/evidence/phase-09](../evidence/phase-09). They show no photographs.

## Good to know
- Choices and extras take no stock of their own.
- A dish without a recipe still sells and is marked in the list.
- Quantities in the sample recipes are invented.

No critical or high security finding is known.

## Still needed from the owner
Confirm that Muse's terms allow public use of the images. Until then they stay out of the repository.
