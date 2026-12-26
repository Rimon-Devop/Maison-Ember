# ADR-015: Till and kitchen
Status: **accepted under the owner's standing approval, 25 Dec 2026**. Continues [ADR-014](ADR-014-orders-and-guest-accounts.md).

## Decisions
1. **A bill groups orders.** A table has at most one open bill, which the database enforces. Each round adds an order to it. A takeaway or pickup has a bill of its own. Orders from a table code or the website join when staff accept them.
2. **Only the kitchen's ticket goes to the kitchen.** It is made when an order is accepted. It lists dishes, choices, notes, table and time. It never holds a name, a contact or an amount.
3. **The ticket's column is the order's status.** Nothing can disagree, because it is stored once. Waiting times come from stored moments and the server's clock.
4. **Payments are only ever added.** A refund is a new line that points at its payment. What is due is always worked out from orders and payments, never stored.
5. **All payments are simulated** and say so on the till and the receipt. The receipt is not a tax invoice, and this is not a certified till.
6. **Splitting:** equal shares, chosen dishes, or any amount up to what is due. Equal shares differ by one penny at most. A dish can be paid for once.
7. **Closing the bill finishes its orders.** It needs everything paid and handed over. This replaces the separate "Finish" step from Phase 7.
8. **One lock per restaurant**, the same as for bookings, covers orders, bills and payments. Every payment and order has a key, so repeating a request after a lost reply changes nothing.
9. **The kitchen asks for the whole list every five seconds.** A missed message cannot lose a ticket, and it works on any host. When a request fails, the screen keeps the tickets and says how old they are. Live messages can be added later for speed.

## Not in this phase
Stock is taken in Phase 9. Discounts, vouchers, deposits and declined payments come in Phase 10.
