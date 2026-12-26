# Phase 8 report: 26 December 2026
## Scope and status
Goal: a till for the staff and tickets for the kitchen.
**Build and tests: PASS, locally.** Nothing is deployed and no hosted project exists. Work continues with Phase 9.

## What works now
| Area | Works locally |
|---|---|
| Till | Tables with their state, takeaways, menu with choices and notes, one bill for each table, moving a table |
| Payment, simulated | Card or cash with change, everything, equal shares, by dish, any amount, giving back with a reason |
| Receipt | On screen and in print. It says that nothing was collected and that it is not a tax invoice |
| Kitchen | New, cooking and ready tickets, waiting times, ticking dishes, later pickups, a warning for cancelled orders |
| Lost connection | The kitchen keeps its tickets and shows how old they are. Repeating a request changes nothing twice |
| Demo | One table is being cooked for from the start |

A server sees that a cashier or a manager takes payments. The kitchen sees no names, contacts or amounts. Decisions: [ADR-015](../adr/ADR-015-till-and-kitchen.md). Contracts: [API](../API.md).

## Tests
| Check | Command | Result |
|---|---|---|
| Format, lint, types, unit, build, browser | `npm run check` | Exit 0: 73 unit, 356 browser |
| Real database | `npm run test:db` | 205 passed, all migrations applied to an empty database |
| Connected site in a browser | `npm run test:e2e:backend` | 46 passed |
| Privileged keys in the built files | same command | None |
| Known vulnerabilities | `npm audit` | 0 |

No test was skipped.

**Do the tests notice faults?** Seven rules were removed on purpose, one at a time. Tests failed for six at once: paying more than is due, paying for a dish twice, an old version of a bill, the refund limit, the kitchen's role check, and closing an unpaid bill. Without the lock on the restaurant, the test only fails when the requests are slowed so that they overlap. With the lock it passes under the same delay.

### Covered
- Several servers at one new table, one key sent several times, and two tills taking the same payment.
- Equal shares up to 20 people always add up to the bill.
- A lost reply while sending an order and while paying.
- A lost connection in the kitchen, with one order cancelled and one added meanwhile.
- Other roles, other restaurants and strangers are refused.
- axe and page width at 320, 390, 768, 1024, 1440 and 1920px.

### Faults found and fixed
- A dish that was ticked in the kitchen jumped back for a moment before it was saved.
- The staff pages for orders and ordering were missing from the width check of every page.

### Not tested
A hosted project, real tablets, a receipt printer, Firefox, Safari, screen readers, load.

Screenshots at five widths: [docs/evidence/phase-08](../evidence/phase-08). They show no photographs.

## Good to know
- The kitchen asks for news every five seconds. There is no push message yet.
- "Finish" is gone from the orders page. Closing the bill finishes its orders.
- Stock comes in Phase 9. Discounts, vouchers, deposits and declined payments come in Phase 10.

No critical or high security finding is known.

## Still needed from the owner
Confirm that Muse's terms allow public use of the images. Until then they stay out of the repository.
