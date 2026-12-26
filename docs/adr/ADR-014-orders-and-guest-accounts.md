# ADR-014: Orders and guest accounts
Status: **accepted under the owner's standing approval, 25 Dec 2026**. Carries out the order part of [ADR-004](ADR-004-orders-stock-money.md).

## Decisions
1. **The server sets every price.** The browser sends dishes, choices and quantities. The reply holds a fingerprint of the lines, the tax rate and the total. Placing the order prices it again, and a different fingerprint stops it, so nobody pays a total they did not see.
2. **An order keeps its own copy.** Names, choices, prices and the tax rate are stored with the order. Later menu changes do not touch it.
3. **Amounts are whole pence or cents.** Menu prices include tax. Tax and discounts are shared over the lines by largest remainder, so the lines always add up to the total. The rates are examples, not tax advice.
4. **One order for one key**, as with bookings. The restaurant's lock keeps each pickup time within its limit.
5. **A table's code is worked out, not stored.** It is the table's ID with a signature made from a server secret and a version number. Raising the number ends every old card. A photographed code can still order until then, so staff accept each order first.
6. **Staff accept first.** An order then goes through fixed steps, each tied to a role. Every step is kept in a history that cannot be changed.
7. **An account is optional.** What a signed-in guest books or orders joins the account at once. Earlier visits join only with their private link.
8. **Deleting an account** removes the sign-in and preferences and erases contact details. The visits stay without a name, because the restaurant's figures need them.

## Differences from docs/05
- A quote is not stored and does not expire. The fingerprint does the same job with nothing to clean up.
- No payment and no stock yet. They join the same transaction in Phases 9 and 10.
