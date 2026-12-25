# ADR-004: Orders, stock and money
Status: **accepted by the owner, 25 Dec 2026**.

- **Money:** integer minor units plus currency code. Discounts and tax use basis points. Line remainders go to the largest fractional parts, then line order, so totals always reconcile. GBP and EUR are never added together.
- **Quotes:** the server returns a versioned quote with an expiry. Placing an order rechecks price, availability, promotion and branch; any change returns a new quote for the guest to accept.
- **Snapshots:** orders keep the name, price, tax, modifiers and recipe version used at the time.
- **Idempotency:** unique on actor or session, scope, operation and key, with a request hash. Same request returns the same result; same key with different content returns 409.

| Order status | Next |
|---|---|
| draft | placed, cancelled |
| placed | accepted, rejected, cancelled |
| accepted | preparing, cancelled with stock reversal |
| preparing | ready; void needs a manager and a waste record |
| ready | served, collected |
| served, collected | completed |

Payment status is separate from order status.

- **Acceptance is the single stock moment.** One transaction locks ingredients in ID order, writes ledger movements, changes status and creates one kitchen ticket. Not enough stock means 409 and no partial effects.
- **Balances:** the append-only ledger is the truth. The cached balance changes in the same transaction and has a non-negative check. A reconciliation test compares them.
- **Units:** g, ml or each, stored as fixed-scale decimals. No cross-dimension conversion.
- **Payments:** simulator only. No card fields exist. If live-looking credentials or a non-simulator mode are configured in demo, startup fails.
- **Vouchers and promotions:** locked redemption, ledger entries, usage caps, one promotion per order. Voucher codes are stored as hashes with the last four characters.
- **Tax:** 0% by default, or a clearly labelled illustrative rate. Receipts say "Simulated, no payment collected".

## Phase ordering
Orders arrive in Phase 7, kitchen in 8, stock in 9 and payments in 10. Until Phase 9, stock-tracked dishes cannot be accepted and the screen says why. Early tests use untracked items such as drinks.
