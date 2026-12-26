# ADR-017: Simulated payments, deposits, vouchers and offers
Status: **accepted under the owner's standing approval, 26 Dec 2026**. Continues [ADR-015](ADR-015-till-and-kitchen.md).

## Decisions
1. **There is no payment provider.** A simulator in the database plays its part. No page asks for a card, and every page that takes a payment says that it is simulated. A test account at a real provider would need the owner's own account, so none is connected.
2. **The simulator gives five answers:** paid, declined, slow, too late, none. Only a private demo can choose. The public restaurants always get "paid", whatever is stored.
3. **A deposit belongs to larger groups.** Each restaurant sets an amount for each guest and the smallest group. The table is held for 10 minutes. Where staff confirm every booking, no deposit is asked for.
4. **A late payment never confirms a booking.** The table may belong to someone else, so the money is recorded and given back.
5. **Where a deposit goes:** cancelling online gives it back. A no-show keeps it. It can pay part of the bill, and what is left goes back when the visit ends.
6. **Paying an order online is a choice.** It happens after the order is sent. When staff accept, the money moves to the bill as a payment. If they refuse, or the guest cancels, it goes back.
7. **Money is a ledger.** Payments, refunds and voucher changes are lines that cannot be edited or deleted. Each request has a key, so repeating it after a lost answer pays or refunds once.
8. **A voucher's code is shown once.** The database keeps a keyed hash and the last four characters. A code has 16 characters, and one network may try 20 an hour. A refund goes back on the voucher.
9. **A voucher works in every restaurant with its currency.** One lock on the voucher makes two restaurants wait for each other, so its balance is spent once.
10. **One order uses one offer.** An offer takes a percentage off chosen dishes, between two dates, for chosen kinds of orders and a limited number of orders. The discount is worked out once for the order and shared over its lines, with the tax inside. A cancelled order frees its use.
11. **An order keeps the price it was sold at.** Changing an offer later changes nothing that was ordered before.
12. **A discount without an offer needs a manager and a reason**, and is in the list of changes. It cannot be combined with an offer.
13. **Offers and vouchers share one staff page**, `/admin/offers/`, because the same people manage both.
