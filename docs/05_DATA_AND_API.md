# 05 — Data model, constraints, business logic & APIs
This is a schema specification, not executable SQL; Claude must author migrations and policy/integration tests with actual Postgres. All IDs UUID unless otherwise justified. Scope every branch-owned row by org_id + location_id using composite foreign keys/unique constraints to prevent inconsistent scope. Use created_at, updated_at timestamptz, audit actor where needed; created/updated server-controlled. Use not null/foreign key/check/unique constraints. Use typed enums/checks and explicit transition procedures, not unconstrained status strings. Archive referenced menu/locations instead of deleting; restrict dangerous FK cascades. All personal data is synthetic in demo. Internal tables in private schema or deny all grants; public projections expose only allowlisted columns. Avoid leaking guest or staff names to public.

## Entities (logical schema)
| Domain | Table | Key fields/invariants |
|---|---|---|
| Tenancy | organizations | id, name, slug unique, demo_session_id optional, active; no direct anonymous access |
| | locations | org_id, slug unique within org, name, currency ISO 4217, IANA timezone, locale, published, opening config, archived |
| | profiles | auth user id, display_name, minimal preference; never self-edit role |
| | memberships | org_id, user_id, role, active; unique; stricter org-level admin capability |
| | location_memberships | membership_id, org_id, location_id, role/capability mapping; composite FK; unique per branch; no self-grant |
| | demo_sessions | isolated org/user scope, created/expires, quotas, token hash, status; TTL cleanup only own demo scope |
| Schedule | service_periods | location_id, day_of_week/local start/end, interval_minutes, duration_minutes, turnover_minutes, window/min_notice; overnight policy explicit |
| | closure_periods | location_id, interval UTC, reason; can block whole resource via unified occupancy rows |
| | dining_areas | location_id, name, order, floor dims, version |
| | dining_tables | location_id, area_id, code unique, min/max guests, active, x/y/rotation; table groups configured |
| | table_groups/group_members | approved physical adjacency groups and combined capacity; no double counting |
| | reservations | location_id, customer_id optional, guest_contact_id, party_size, start/end_utc, local zone snapshot, status, reference opaque unique, version, policy/deposit snapshot, note optional |
| | table_occupancy | table_id, location_id, reservation_id nullable, block_id nullable, span tstzrange [), active, expires_at for holds, exactly one source; no overlaps active |
| | reservation_events | reservation_id, previous/new status, actor, reason/time |
| | guest_access_tokens | resource_id/type + org/location, secret_hash, scoped/expiry/revoked/redeemed; never store raw token |
| | waitlist_entries | location, party, requested window, status, minimal contact, offer expiry; accepted reservation_id |
| Guests/content | guest_contacts | minimal contact, consent policy/version & expiry; no contact for Kitchen |
| | customer_preferences | customer own, consent, minimal notes; no sensitive unnecessary data |
| | event_inquiries | location, event date/party/type, contact, budget optional/currency, status, notes, assigned staff |
| | general_inquiries | location optional, minimal contact, message/status, throttled |
| | cms_pages/cms_versions | org/location, page/key, locale, structured allowed content, draft/published version, published_at, author; immutable revisions |
| | media_assets | asset id/path, rights/source/credit, alt, type/dimensions, approved, branch; storage restrictions |
| | translations | entity/key locale, value, review status, publish version |
| Menu | menu_categories | org, slug, localized name, sort, active |
| | menu_items | org, code, category, localized name/description, dietary/allergen metadata, image_asset_id, archived |
| | location_menu_items | location, menu_item, price_minor, currency, availability, effective period, tax config; unique active version |
| | modifier_groups/options | item + valid choice/min/max, price_minor; location price snapshot |
| | recipe_versions/components | menu_item/location, effective version, ingredient_id, amount in canonical unit, unit dimension; no zero/negative |
| Order | orders | org/location, customer/guest, channel POS/web/QR, fulfillment mode/time, table/session optional, booking optional, status, currency, subtotal/discount/tax/total_minor, version, idempotency reference |
| | order_items/modifiers | item id and immutable name/price/tax/recipe snapshot, qty, options snapshot, line totals, notes limited |
| | order_status_events | previous/new status, actor, timestamp, reason |
| | kitchen_tickets/ticket_items | order/location, preparation state, queue/ready timestamps, quantities; minimal note and no payment/contact |
| | table_sessions | table/booking link, opened/closed, authorized staff, optional signed QR token revocation |
| Inventory | ingredients | org, name, canonical unit (g/ml/each recommended), dimension, archived |
| | ingredient_locations | location, ingredient, reorder threshold, cached balance if transactional, unique |
| | inventory_movements | location, ingredient, signed quantity decimal fixed scale, reason/type/source unique idempotency, actor/time; append-only |
| | suppliers | org + authorized branch association, sample contact, active |
| | purchase_orders/lines | location/supplier, status, ingredient qty/unit/price snapshot, expected date |
| | receipts/receipt_lines | purchase_id/location, qty received, unique receipt idempotency, ledger ref, received_by; no overreceive unless explicit authorised adjustment |
| Finance demo | payment_intents | target order OR reservation, location, currency, amount_minor, adapter, external ref, status, expiry, attempt, sandbox=true |
| | payment_events | provider event id unique + verified signature context, normalized event, status; no raw card or secrets |
| | tenders | order, amount, currency, method (simulated cash/card/voucher), captured/refunded, idempotency; totals reconcile |
| | refunds | payment/tender, amount_minor, reason, status, unique adapter/idempotency; never exceed captured less previous refunds |
| | promotions/redemptions | code normalized unique per org/location policy, eligible item/channel/time, rate in basis points, cap/usage, no stacking default; redemption unique source |
| | vouchers | org/currency, code_hash unique, last4 masked, face_value_minor, expiry, status |
| | voucher_movements | voucher, type issue/redeem/reversal, signed minor amount, order/ref unique idempotency; immutable ledger |
| Jobs/audit | idempotency_keys | scope (actor/session+org/location+operation), key, request_hash, result resource/status, expiry; unique |
| | notification_outbox | job type, recipient ref, resource, dedup key unique, send_after, attempt/status/locked_until, sanitized error |
| | notification_logs | job id, attempt, timestamp, template version, sandbox/capture, delivery outcome; no raw tokens/payload or real PII |
| | audit_events | org/location, actor, resource, action, correlation_id, timestamp, sanitized change summary; append-only; no secrets |
| | report_runs | optional saved filters/time/currency/user, no sensitive exports public |
Use indexes on scope/state/date, reservation overlap and outbox ready time, FK indexes, unique external payment IDs, guest tokens hashed. Query explain and limits at scale. Schema migration revisions generated and tested. Service roles not application user roles.

## Critical concurrency & pricing invariants
### Reservation allocation
- Input local date/party/location (auth optional); server resolves opening period and valid timezone, validates party, lead time/window, closure, duration/turnover; output actual UTC slot plus local label/timezone, no private table data. DST gap skipped, fold disambiguated by UTC offset; no double choice ambiguous label. Use [start,end+turnover) ranges. Availability estimate not promise; no overselling.
- Use DB transaction/RPC, deterministic locking and overlap exclusion for active table occupancy (e.g. btree_gist supported extension, table_id WITH = and tstzrange WITH && where active; verify target version). Unified occupancy includes blocks and holds so blocking cannot race bookings. If extension unavailable use proven serialized row locks and constraints/check under lock, document/test real concurrency. Choose smallest sufficient active table or configured adjacent group; locks sorted by table id; no unconfigured combine. Insert reservation + all allocation rows + status event + outbox atomically; handle exclusion conflict with bounded alternate allocation/retry and 409 if none. Do not rely on count-only capacity or frontend button disable.
- Pending manual requests without allocated table = inquiry, not confirmed. Deposit holds active until expiry; transaction releases expired holds before reuse as needed, job idempotent; late success after expiry does not resurrect booked table: manual refund/sandbox reversal workflow. Cancellation releases allocations once; reschedule atomic reallocation while preserving old if no availability; overlapping own old/new allocations inside transaction handle update/delete+insert with rollback; lock reservation version. No side effects outside commit; enqueue events once. Bookings statuses: pending_request/held/confirmed/seated/completed/cancelled/no_show/expired. Allowed transitions explicitly documented and tested, privileged override reason; cancellation/reschedule rules server-time.
### Orders, stock and totals
- Server reads menu location prices + eligibility + modifier rules at checkout; rejects stale price/availability with re-quote. Never trust client discount/tax/total/stock. Money integer minor units (validate safe ranges), discount/tax basis points with deterministic rounding, currency fixed per order/location. Define tax policy sample only; consistent line shares/remainder rounding for splits; nonnegative exact totals. Archive item doesn't alter history. Don't aggregate different currencies without explicit separate display (no FX in demo).
- Order state: draft → placed → accepted → preparing → ready → served/collected → completed; cancelled/rejected only when allowed; payment state separate. Online reservation link independent. KDS created once on acceptance, ticket updates conditional expected version; never replay duplicate. Stock check/consume exactly once on acceptance (after menu availability validation) under per-ingredient deterministic locks; insert ledger movements & order status in one transaction; insufficient stock reject with 409 and keep order/review state; when paid but rejection, route sandbox refund/manual review. For POS pre-inventory phase same contract with tracked items disabled or feature gate, never pretend stock exists. Before prep reversal explicit authorized reversible stock movement; after preparation no automatic restock, record waste reason and adjustment. Purchase receiving increases once; no negative balance default; unit conversions fixed decimal base units, no mixing g/ml/each, validate precision/safe ranges. Balance cache must reconcile ledger.
- Order idempotency key and body hash; same key same request returns same result, different body conflict. Keep stable IDs across retries. Ledger/dedup source unique constraints. Split bills ensure all captured + due equals total, no over-capture, partial simulated payments status. Voucher redeem atomically checks balance/scope/expiry and writes ledger; refund reversal safe. Promotion cap checked under lock; enforce date, branch, eligible item and usage.
### Deposits/payments
- Simulator explicitly labeled, server controls result scenarios (success/fail/pending/expired/refund), no card fields. Optional actual test provider hosted checkout sandbox, signature verification raw payload, replay/dedup, reconcile event amounts/currency/intent, never trust return URL. Store safe external ref only. Separate sandbox from live keys; fail closed on live credentials. Refund never exceeds captured, late/duplicate webhooks harmless; do not charge again after uncertain timeout. Receipt marked demo/not tax invoice.
### Guest links and state
- Random cryptographically strong capability (>=128 bits entropy); hash with secret pepper, scoped to single resource, expiry, revoke/rotate, use safe exchange with rate limit, never expose PII by reference alone. Do not leak raw via logs, URL analytics/referrer; clear fragment after exchange. For unauth guest use short scoped session; signed-in owner checks. Cancellation/reschedule require fresh authorization; manager audit. API returns minimum necessary fields.

## API contracts (logical operation names, choose Edge/RPC implementation in ADR)
All requests runtime validated; org/location scope derived/verified; caller identity JWT verify when required; idempotency header for business mutations, expected version for conflicting edit. Consistent error schema {code, message, correlationId, fieldErrors?}; no SQL trace/PII; HTTP 400 validation/401 auth/403 forbidden/404 not visible/409 conflict/429 limited/503 unavailable. Use 404 for non-visible sensitive records; log correlation sanitized. Cursor/pagination for lists, cap date range/page size/body. Never use service bypass without explicit scope checks. Public hours/menu read only published. Route naming independent from static frontend.
| Operation | Actor | Minimum request → response |
|---|---|---|
| public.locations/menu/content | anonymous | slug, locale → allowlisted published fields/currency/assets |
| booking.availability | anonymous/session | loc, date, party → slots UTC/local label/offset, status, availability; no guest info |
| booking.create | guest/customer/host | loc, slot identifier/start, party, contact/consent/notes, idem → ref/status/confirmation or conflict/hold |
| booking.manage | customer/scoped token/host | resource id or secure exchange, action, expected version, new start/party → authorized record/status |
| booking.transition/block | host/manager | branch, ref/table span/action/version/reason → status/allocation, audit |
| waitlist.join/offer/accept | guest/host | party/window/location/contact, scoped offer → capture/status/reservation only on fresh allocation |
| inquiries.create/manage | public/manager | event fields/location/contact or stage/action/version → ref/pipeline |
| admin.location/staff | owner/manager bounded | CRUD allowed fields, membership, role/scope → sanitized records/audit |
| cms.edit/publish | content/manager | structured fields, locale, asset IDs, revision → draft/published revision |
| menu.edit | content/manager | branch/price/availability, category/modifiers/image/recipe version → version |
| customer.profile/history | customer | own identity from JWT, filters → minimum own data |
| cart.quote | guest/customer/staff | loc/items/modifier IDs/quantities, promo → line totals, quote version/expiry |
| order.create/update | guest/customer/staff | quote version, channel/mode, customer/guest, pickup/table proof, idem → actual order/status/requote |
| order.transition | staff allowed | loc/order/action/version/reason → status + single KDS/stock effects |
| kitchen.queue/transition | kitchen | loc/order/ticket/action/version → ticket list/state |
| pos.tender/refund | cashier/manager | order, amount/method/idem or refund reason → split/remaining/sandbox receipt |
| stock.move/receive | inventory role | loc ingredient/qty/unit/source/reason, idem → movement/balance, receipt |
| vouchers.issue/redeem | manager/customer checkout | currency/amount or masked code, order/idem → masked details/balance result |
| promotions.manage | manager | schedule/eligibility/cap/config version → promo result |
| payments.intent/webhook | authorized charge target/provider | resource/idem or verified raw event → status only, dedup; sandbox |
| notifications.run/retry | job secret/manager bounded | internal job id/idem → processing result; captured only in demo |
| reports.query/export | owner/manager | branch/date/currency + page → aggregates, CSV with injection defense |
| audit.list | authorized owner/manager | scope/filters → minimal audited records |
| demo.start/reset/expire | anonymous throttled/internal | session proof and quotas → isolated demo access; no arbitrary org ID/reset |
Document exact schemas, validation constraints and OpenAPI-like examples (synthetic) once implemented. Verify all requests including malicious IDs, expired links, duplicate actions and cross-scope. Every exposed object must have explicit grants and RLS tests covering read/insert/update/delete as appropriate.
