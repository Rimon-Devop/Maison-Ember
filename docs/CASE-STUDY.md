# Case study: Maison Ember
**A full-stack restaurant platform for several locations. Independent concept by Sikder Creative Agency.**

Maison Ember is invented. There is no client, no real guest and no business result to report. What follows is what was built and tested.

## The problem
A restaurant group with three locations often works with separate tools for its website, bookings, till, kitchen and stock. The same facts are typed in several times, and they stop matching. This project asks how one system can keep them the same, from the first click of a guest to the report of the manager.

## What was built
| For | Tools |
|---|---|
| Guests | Website, menus with diet filters, table bookings, waitlist, pickup and table orders, accounts, vouchers |
| Service | Floor plan, till, split bills, kitchen tickets |
| Management | Menus and website content, staff and roles, stock and purchases, offers, messages, reports |
| Visitors of this portfolio | A private demo with its own data, which disappears after two hours |

## Three hard parts
**Two guests, one table.** The database itself refuses overlapping bookings. In a test, eight guests ask for the last table at the same moment. Exactly one gets it.

**Money and stock that add up.** Every payment and every gram is a line in a list that nobody can rewrite. The price is always worked out on the server. A test follows one evening from booking to report, and all numbers agree.

**Everybody sees only their own work.** A cook cannot open the guest list, not even by calling the database directly. Rights are checked on each request, so a removed employee loses access at once.

## How it is made
Next.js and TypeScript for the pages, built as plain files. PostgreSQL on Supabase for data, rules and access. Decisions are written down in 21 short records in [docs/adr](adr).

## Tested
On 26 December 2026, locally and in GitHub Actions: 90 unit tests, over 480 browser tests, 283 database tests and 63 tests of the connected site. The public pages also ran in Firefox and in Safari's engine. Main content appeared in 0.7 to 2.1 seconds on a simulated slow phone. Details: [Phase 13](reports/PHASE-13.md) and the [security review](SECURITY-REVIEW.md).

## Who did what
Noor Sikder Rimon of Sikder Creative Agency led the concept, requirements and review. The code was written with the help of a coding agent. The photographs are computer-generated concept images.

## Limits
- The connected system runs locally. It has not been tested on a hosted database.
- Payments are simulated and messages are never sent.
- The Dutch text is a draft that no Dutch speaker has checked.
- Safari itself, real phones and screen readers are not tested, and no outside expert has tested the security.

## Next steps for a real restaurant
A payment provider, a mail service, a check of privacy and tax rules for each country, an outside security test, and a trial with real staff.
