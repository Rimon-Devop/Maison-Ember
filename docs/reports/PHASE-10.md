# Phase 10 report: 26 December 2026
## Scope and status
Goal: simulated payments, deposits, gift vouchers and offers.
**Build and tests: PASS, locally.** Nothing is deployed and no hosted project exists. Work continues with Phase 11.

## What works now
| Area | Works locally |
|---|---|
| Deposits | Larger groups pay to confirm. The table is held for 10 minutes |
| Online orders | Guests can pay with a simulated payment, a voucher, or both |
| Declined, slow, late or missing answers | Each is shown as it is. A late payment is given back and confirms nothing |
| Refunds | Staff give money back with a reason. It returns to the voucher or payment it came from |
| Vouchers | Made by a manager, shown once, used online or at the till, kept in a guest's account |
| Offers | A code takes a percentage off chosen dishes, between dates and up to a number of orders |
| Till | Offers, a manager's discount, vouchers, and a deposit as part of the bill |

There is no payment provider: a simulator in the database gives the answers. No page asks for card details. Decisions: [ADR-017](../adr/ADR-017-payments-vouchers-and-offers.md). Contracts: [API](../API.md).

## Tests
| Check | Command | Result |
|---|---|---|
| Format, lint, types, unit, build, browser | `npm run check` | Exit 0: 75 unit, 388 browser |
| Real database | `npm run test:db` | 250 passed, all migrations applied to an empty database |
| Connected site in a browser | `npm run test:e2e:backend` | 56 passed |
| Privileged keys in the built files | same command | None |
| Known vulnerabilities | `npm audit` | 0 |

No test was skipped.

**Do the tests notice faults?** Nine rules were removed on purpose, one at a time, and tests failed each time: the voucher check, the payment key, the rule for late payments, the demo-only answers, the limit of an offer, the role for discounts, the refund limit, the voucher refund, and the refund after a cancellation.

### Covered
- Two restaurants use one voucher at the same moment: its balance is spent once.
- Many orders at once for the last uses of an offer: exactly as many get it as allowed.
- A payment that comes after the table was given up.
- The same payment or refund sent again.
- Other roles, other restaurants and guessed codes are refused.
- axe and page width at 320, 390, 768, 1024, 1440 and 1920px.

### Not tested
A payment provider's test account, a hosted project, real tablets, Firefox, Safari, screen readers, load.

Screenshots: [docs/evidence/phase-10](../evidence/phase-10). They show no photographs.

## Good to know
- Where staff confirm every booking, as in Paris, no deposit is asked for.
- A voucher works only in its currency.
- Nothing here is a fiscal record, and no voucher has real value.

No critical or high security finding is known.

## Still needed from the owner
Confirm that Muse's terms allow public use of the images. Until then they stay out of the repository.
