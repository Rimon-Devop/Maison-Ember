# ADR-003: Identity, roles, isolation and threat model
Status: **accepted by the owner, 25 Dec 2026**.

## Trust boundary
The browser is never trusted for role, branch, price, status or totals. Authority comes from a verified JWT user ID plus database membership rows, checked on every request.

| Path | Used for | Protection |
|---|---|---|
| Browser → database API with the user's JWT | Staff and signed-in guests | RLS plus narrow functions |
| Browser → Edge Function | Public booking, inquiries, guest links, demo start | Rate limit, validation, token hashing, then one narrow SQL function |
| Scheduler → worker | Outbox, expiry, cleanup | Secret from Vault; public calls rejected |

## Database layout
- `app`: all real tables; not in the exposed API schemas; RLS enabled on every table as a second barrier.
- `api`: versioned functions and `security_invoker` views with allowlisted columns. This is the only exposed schema.
- `private`: authorization helpers, rate limits, token hashes, job internals. No browser role has access.
- Default execute rights are revoked. `SECURITY DEFINER` is used only where unavoidable, with an empty `search_path` and qualified names.
- `org_id` and `location_id` travel together through composite foreign keys, so a row cannot reference another branch's table, item or stock.
- New `sb_publishable_` / `sb_secret_` keys from day one; Supabase deprecates `anon` and `service_role` in early 2027.

## Core data groups
| Group | Tables | Main invariant |
|---|---|---|
| Tenancy | organizations, locations, profiles, memberships, location_memberships, demo_sessions | Scope only through active membership |
| Booking | service_periods, closure_periods, dining_areas, dining_tables, table_groups, reservations, table_occupancy, reservation_events, waitlist_entries | No overlapping active occupancy |
| Guests and content | guest_contacts, customer_preferences, guest_access_tokens, event_inquiries, general_inquiries, cms_pages/versions, media_assets, translations | Public sees published columns only |
| Menu | menu_categories, menu_items, location_menu_items, modifier_groups/options, recipe_versions/components | One active price version per branch item |
| Orders and stock | orders, order_items, order_status_events, kitchen_tickets, table_sessions, ingredients, ingredient_locations, inventory_movements, suppliers, purchase_orders, receipts | Snapshots and append-only ledger |
| Finance demo | payment_intents/events, tenders, refunds, promotions/redemptions, vouchers/movements | Refunds never exceed captures |
| Platform | idempotency_keys, notification_outbox/logs, audit_events, report_runs, rate limits | Unique effects; audit is insert-only |

## Permission matrix
R = read, W = write, — = denied. All branch roles are limited to assigned branches.

| Capability | Owner | Manager | Host | Server | Cashier | Kitchen | Inventory | Content |
|---|---|---|---|---|---|---|---|---|
| Branches and settings | W | R, limited W | R | R | R | R | R | R |
| Role assignment | W | limited: non-manager roles in own branch | — | — | — | — | — | — |
| Reservations, floor, waitlist | W | W | W | R floor | — | — | — | — |
| Guest contact details | R | R | minimal R | — | — | — | — | — |
| Event inquiries | W | W | W, no quote | — | — | — | — | — |
| Menu and CMS | W | W | R | R | R | R | R | W |
| Orders and POS | W | W | — | W | W | — | — | — |
| Kitchen tickets | W | W | — | R | — | W | — | — |
| Tender | W | W | — | — | W | — | — | — |
| Refund | W | W | — | — | only with explicit grant | — | — | — |
| Stock and purchasing | W | W | — | — | — | — | W | — |
| Vouchers, promotions | W | W | — | — | redeem | — | — | — |
| Reports and export | R | R | — | — | — | — | stock R | — |
| Audit | R | branch R | — | — | — | — | — | — |

Super admin manages organization setup and membership with audited elevated actions, and is never available in the public demo. Customers see their own records. Anonymous visitors see published content and derived availability. Guest tokens open one booking or order.

## Guest links
256-bit random token, stored only as a peppered hash. It travels in the URL fragment, is exchanged for a short session, and is then cleared from the address bar. A booking reference alone never opens anything. A guest booking joins an account only after the guest proves control with the link, never through a matching email.

## Threat model
| Threat | Primary control | Proof |
|---|---|---|
| Changing IDs to read another branch or guest | RLS, composite keys, 404 for hidden rows | Role × table × operation tests with forged IDs |
| Self-promotion to manager or owner | Membership writes only through audited functions | Direct API attempts for each role |
| XSS stealing a session | Escaped output, structured CMS, CSP, no third-party scripts | Stored and reflected payload tests |
| Clickjacking staff screens | `frame-ancestors` header | Header check on the deployed host (ADR-006) |
| Double booking, stock, voucher or payment | Constraints, ordered locks, idempotency | Parallel separate database connections |
| Guessing guest links | Entropy, hashing, expiry, rate limits | Replay, expiry and wrong-resource tests |
| Demo abuse | Quotas, expiry, capture-only messages | Two-session isolation and burst tests |
| Forged webhook or scheduler call | Signature or Vault secret, replay table | Forged, replayed and altered requests |
| Leaked secret | No secrets in browser build; scanning | Git and build-output scans |
| Malicious upload | Type, magic byte and size checks; random keys; no SVG/HTML | Spoofed-file tests |
| Spreadsheet formula in CSV | Escape dangerous leading characters | `=`, `+`, `-`, `@`, tab, newline cases |

Residual risk: supabase-js keeps sessions in browser storage, so an XSS flaw would expose them. A static site cannot set HttpOnly cookies itself. Mitigation is a strict CSP, no third-party scripts, short sessions, and MFA for privileged staff accounts.
