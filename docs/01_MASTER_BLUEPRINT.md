# 01 — Master product blueprint
Owner: Noor Sikder Rimon | Sikder Creative Agency | Restaurant: Maison Ember | Status: approved expanded concept; implementation pending.

## Product definition
Build an original premium fire-led contemporary European fine-dining brand and end-to-end multi-location restaurant operations platform. The public experience is elegant and conversion-oriented; the operational tools are efficient, reliable, accessible. Target restaurant owners, boutique hospitality groups and international clients. Maison Ember is explicitly a fictional independent portfolio project. Never imply Michelin stars, real celebrity/chef identity, real venue or client, existing business results or affiliation with references.

## All interfaces and their outcomes
1. Public website: confidence, menus, location selection, booking, private events, gallery, ordering, policies, contact.
2. Guest portal: guest checkout + optional authenticated profile; secure self-service reservations/changes, orders, voucher history, saved preferences, language. No mandatory registration for normal booking/order.
3. Owner/manager dashboard: central and branch-specific management of bookings, tables, events, menus, website content, ordering, inventory, suppliers, staff, promotions, data, settings, reporting, logs.
4. Staff workspace: front-of-house reservations and walk-ins, POS terminal, cashier, KDS and inventory staff views optimized for tablets.
5. Super administration: manage organization, branch and roles; explicit membership and audited elevated actions. Multi-location is within one organization; design data isolation for additional organizations but do NOT market untested multi-tenant SaaS onboarding/subscriptions.

## Scope traceability IDs (all required in the final platform, implemented in stages)
| ID | Capability | Required behavior | Main phase |
|---|---|---|---|
| P01 | Brand & content | Original wordmark, editorial visual system, Home/Experience/Gallery/Contact/Policies/Locations; mobile and desktop; transparent demo label | 1–2 |
| P02 | Menus | Menu categories, styles, prices, allergens/dietary tags, availability, tasting menus and printable/QR menu; location-aware; accessible filters | 2,5 |
| P03 | Locations | List/detail, selection persisted with clear switcher; separate calendars/timezones/currencies/menu/stock/staff, owner overview | 4 |
| P04 | Reservations | Party/date/time availability based on allocated tables, actual DB transaction, manual or automatic confirmation, accessible booking | 6 |
| P05 | Manage bookings | Lookup securely; cancel, reschedule atomically, status, reference; admin/manual add, edit, block, seated/completed/no-show | 6 |
| P06 | Table floor plan | Visual table statuses for selected time and branch; keyboard/list equivalent; editable positions/status; table groups; no visual-only inventory | 6 |
| P07 | Waitlist | Join when unavailable, manager queue, expiry, offer acceptance with fresh allocation; opt-in notifications captured in demo | 6 |
| P08 | Events | Private dining page, occasion packages, event lead form, manager inquiry pipeline; no auto-confirm of event | 6 |
| P09 | CMS | Branch/organization menus, home and experience copy, gallery, opening hours, SEO fields, policies, announcements, publish/draft; approved asset picker | 5 |
| P10 | Auth | Owner/staff accounts, verified identities, secure auth, login/logout/reset, guest optional account; role & location isolation | 3–4 |
| P11 | Central admin | Organization dashboard, location management, permissions, manager assignments, role management, audit logs/settings | 4–5 |
| P12 | Guest portal | Profile, limited preferences/history, reservations, orders, offers/vouchers; secure self-service and isolated guest access | 7 |
| P13 | Online ordering | Location, service mode (takeaway and configurable pickup; dine-in QR only validated table token), cart/modifiers, schedule, checkout, tracking; no delivery routing | 7 |
| P14 | POS | Staff terminal, dine-in and takeaway, table assignment, order items/modifiers, split bill, discounts, tax snapshot, receipts, simulated tender | 8 |
| P15 | KDS | Accepted orders/tickets, preparation queue, in-progress/ready/served, timing, availability, reconnect & idempotence; no phantom orders | 8 |
| P16 | Inventory | Ingredient catalog, units, recipes, per-branch ledger, purchase stock, adjustments, waste, alerts, no negative stock by default | 9 |
| P17 | Suppliers | Branch suppliers/purchase records, purchase receipt and stock effects, no fake vendor integration | 9 |
| P18 | Deposits | Optional configured booking deposit, expiring hold, sandbox or explicit simulator, verified payment/refund status; no live charges | 10 |
| P19 | Gift vouchers | Issue/redeem with transactional balance ledger; scoped currency/org, expiry rules, simulated/refund paths | 10 |
| P20 | Promotions | Scheduled location-specific offers, eligible items, limits, pricing server-side, no hidden discount stacking | 10 |
| P21 | Notifications | Confirmation, update, reminder, cancellation, waitlist, event, order, daily summary, retry/dedup/logs; capture-only public demo | 11 |
| P22 | Multilingual | EN primary and NL proposed second language (test language switcher, actual reviewed translation or flagged draft), locale currency/date, fallback; do not label machine text professional translation | 11 |
| P23 | Analytics | Live computed synthetic/demo metrics: bookings, occupancy, revenue, peak times, order mix, low stock/waste, cancellations and CSV export, branch/time/currency filters | 12 |
| P24 | Security/platform | Every role and data boundary; RLS, constraints, signed sandbox webhooks, abuse limits, privacy, secure deployment, failure recovery | 3–13 |
| P25 | Portfolio | Git repo, public isolated sandbox, source/rights, verified screenshots/video, README, walkthrough, case study and runbook | 14 |
| P26 | Automation demo | Optional n8n local workflow export showing confirmation/reminders, no separate always-on server dependency; no dual notification execution | 11 |
| P27 | Operational reliability | Responsive UI, keyboard, failure states, audit, tests, reproducible seeds, backups/restore procedure, deployment/rollback plan | all |

No fake CRUD or disabled dummy nav accepted for final release; if blocked by account/asset/tool/service constraints, document incomplete, label disabled, do not release as finished. Scope exclusions unless later explicitly approved: live payments, payment terminal hardware, delivery dispatch/driver tracking, tax filing/payroll, accounting suite, third-party booking synchronization, real-world allergen certification, full ERP procurement or multi-tenant subscription billing. POS is a realistic demo staff application, not PCI-certified hardware or fiscal receipt software. Private-event inquiry pipeline may include quotes as internal demo records; no real contract or charge.

## Proposed fictional branches (seed only, not real addresses)
London — Ember House, Europe/London, GBP; Paris — Atelier Ember, Europe/Paris, EUR; Amsterdam — Canal Ember, Europe/Amsterdam, EUR. No street addresses, fake phone numbers, or map pins that mislead. Each has distinct branch slug and curated copy, separate opening periods and availability. Default London (can be changed). Currency and locale tied to branch, not merely language. All menus/prices/content are sample; exclude fabricated certifications/guests/revenue claims. Operational inventory sample per branch: 6x2 + 5x4 + 2x6 + private table 10 = 54 seats, separate table IDs, floor plans, 1–2 tables preblocked in seed. Opening Wed–Sun 17:30–22:30 restaurant-local; last start computed by duration. Sample dinner duration 120 min plus 15 min turnover, 30-min start increments; standard party 1–6, larger inquiry. Booking window 45 days, min notice 2h; guest self-cancel/reschedule > 24h prior; manager overrides require reason/audit. These are defaults, configure from dashboard, clearly sample. DST ambiguous/nonexistent local times explicitly handled. Daylight-saving and date boundaries tested.

## Roles and authority overview (deny by default)
| Role | Scope | Allow |
|---|---|---|
| Super admin | demo system | organization setup, user membership, audit; explicitly audited elevated actions; never public demo default |
| Owner | organization | all locations, manager assignments, reports, configuration & overrides |
| Manager | assigned branch(es) | branch ops, booking, floor, menu, inventory, event, reports, limited staff assignment policy |
| Host/receptionist | assigned branch | availability, booking/guest check-in, waitlist, event inquiry; minimal guest PII |
| Server/waiter | branch | table/order/checkout preparation, no refund or role changes |
| Cashier | branch | POS payments/splits/receipt, bounded refund permission explicit; no stock/cross-location |
| Kitchen | branch | order items/prep/tickets, necessary dietary notes, no contact/payment details |
| Inventory | branch | ingredient/stock/purchase/waste, no customer details |
| Content manager | authorized branches or org scope | menu/content/media/draft/publish, no customer data or payment |
| Customer | self | own records; guest token scoped to specific booking/order only |
| Anonymous | public/demonstration | published menu/content, derived availability, rate-limited guest/demo flow; no raw records |
Use capability-based permissions and membership table, not body role or editable user metadata. Staff cannot elevate themselves; owner role grant and revocation audited. Check RLS and Edge service checks. Exact CRUD policies in docs/06.

## Release strategy
- End goal is complete platform as above, not merely middle-sized site.
- Internal releases by phase. Public demo is isolated synthetic data only, authenticated demo role session grants and write quotas, auto cleanup, no public real admin password. If the isolated demo can't be securely hosted within limits, deliver read-only public admin sample and local full workflow + recording, mark restrictions; no simulated output passed off as DB.
- $0 additional recurring cost is a target for small demo, not real restaurant SLA. Full local reproducible verification required; online partial or paused service clearly labeled.
- Key portfolio evidence: guest reserve/modify/cancel & concurrent last table; branch owner sees correct data; host seating; menu publish, QR; online order/POS -> KDS -> stock ledger -> simulated payment -> report; event inquiry; waitlist; staff role denial and cross-branch tests; reminder audit.
