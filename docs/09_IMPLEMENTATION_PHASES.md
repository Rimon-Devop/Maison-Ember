# 09 — Claude Code phased implementation prompts
Use START_PROMPT.md for Phase 0. Each block below is copy/paste instruction for a subsequent owner-approved phase. Begin each session by reading CLAUDE.md, PROGRESS.md and relevant docs; check repo/Git identity, previous gate and traceability. If a phase exceeds a session, complete coherent sub-slices, checkpoint actual state, resume rather than rewriting. Do not implement next phase unless approved. Every phase runs applicable previous checks and reports evidence. Incremental internal previews can use temporary placeholders or synthetic fixtures explicitly labeled; no claimed final feature before live/local DB implementation. If a phase requires approval of paid/external actions, stop and ask with cost/alternatives. No deployment before final gate.

## Phase 0 — plan & feasibility
Use START_PROMPT.md. No app code or dependency installations. Create ADRs, scope matrix P01–P27, environment/cost feasibility, screen maps, asset register acquisition plan, threat model, migration/policy/test plan, checkpoints. Confirm static export/auth callback design, free limits and hosted sandbox isolation decision. Gate: owner approves plan/stack/visual direction and no unresolved architecture blocker; report unverified runtime tests. Phase 0 may inspect available commands/docs without changing environment.

## Phase 1 — visual foundation and asset approval
```
Implement Phase 1 only: establish the approved stack, safe repo baseline, lint/type/build/test scripts and design tokens per docs/02 and assets/ASSET_GUIDE. Create original wordmark and a consistent editorial visual prototype for Home, Menu, Reservations and admin overview; these are design review routes, not functional booking/admin claims. Build responsive layout primitives, semantics, localized typography, icon usage, reduced-motion and actual screenshots desktop 1440/1920, mobile 390/320, tablet 768. Review photos at full size and record licenses/alt/crops; no copyrighted/hotlinked images, no AI-looking placeholders in approved visual gate. If assets missing, use explicitly temporary blocks in private prototype and request asset approval before gate. Do not deploy. Run clean build/lint/type/basic UI and accessibility checks; visually inspect against the rubric, fix issues, show actual screenshots and report. Stop for owner approval of visual foundation and assets.
```
Gate: P01 visual baseline, Q01/Q02/Q38 initial; no assets unapproved used; design signoff. Don't let a polished prototype masquerade as functionality.
## Phase 2 — complete public website
```
Implement Phase 2 only: using approved visuals, create public Home, Menu, Experience, Gallery, Locations, Private Dining, Contact, Policies, QR/print menu, reservations/order/guest entry shells and nav/footer. Follow docs/02/03 content and route design. Seed original menu fixture for design preview only; transactional routes clearly not yet connected. Maintain responsive layout and visual hierarchy, accessible filter/lightbox/forms, validation/error/empty states, original local images only. Use basePath-safe resource links, static output and appropriate public metadata; no fake venue addresses, ratings, testimonials or operating claims. Contact/inquiry disabled with clear not-yet-implemented internal status until backend; no pretend success. Run real static build/serve and UI E2E, image/keyboard/contrast and browser screenshots; fix all visual regressions; update P01/P02 traceability, mark remaining features planned. Stop after evidence.
```
Gate: public pages polished and usable, Q01–03/Q38–40 as applicable; functionality not yet connected explicitly.
## Phase 3 — database, identity, API security
```
Implement Phase 3 only: initialize approved isolated Supabase local/dev setup, migrations with org/branch/customer membership, auth, profiles, demo session primitives, audit, private schemas and RLS/grants from docs/04–06. Do not expose raw orders/guests or service keys. Build typed API adapter, schema validation, error/correlation, Auth login/logout/reset/callback, private app shell, scoped role capability checks, synthetic seeds, .env.example and CI test scripts. Verify actual DB migration and policy matrix, forged/expired JWT, cross-org/branch/customer/role and guest token primitives, no privileged key in bundle, rate limit baseline. If Docker/hosted sandbox unavailable, report and stop dependent feature claims. Run integration/security tests using real DB; generate actual typed DB schema and first API contracts. No broad grants or mock auth pass. Stop for security architecture gate.
```
Gate P10/P24 foundation, Q15–17/Q34/Q37/Q40; SEC01–09/16–20 applicable. Require explicit review before building privileged functionality.
## Phase 4 — multi-location and owner central admin
```
Implement Phase 4 only: branch CRUD, scoped location switcher, per-location timezone/currency/service periods/settings, published branch listing/details and role assignment, owner aggregate scope and manager branch constraints. Seed London/Paris/Amsterdam fictional data. Add isolated demo session strategy if not completed; test two sessions and location caches. No branch access by body IDs alone; audit sensitive changes, archiving dependency rules, staff invitation/revocation. Build owner and manager admin nav responsive with real data (other module links marked planned in internal preview). Test actual cross-location denial and stale role/revoke, localization/currency, dynamic branch route deep links and backend unavailable behavior. Deliver screenshots and tests; stop.
```
Gate P03/P11 core/P24, Q04/Q15/Q16/Q35.
## Phase 5 — CMS/menu admin
```
Implement Phase 5 only: menu categories/items/modifiers, branch prices and availability, tags/allergen info, approved media, draft/publish/revert CMS for homepage/experience/gallery/contacts/hours/SEO/policies/localization fields. Structured sanitized data, versioning and audit, media authorization. Public menu consumes published data with clear snapshot/unavailable behavior; QR menu location-safe; editing doesn't change historical snapshots. Document static SEO rebuild behavior. Test permission/draft/publish/rollback, XSS/MIME/size, price validation, filter/mobile, no invented allergens/rights. Run E2E admin edits -> public menu actual refresh; show real screenshots; stop.
```
Gate P02/P09/P11, Q03/Q14/Q33/Q34.
## Phase 6 — booking, floor plan, waitlist, events
```
Implement Phase 6 only: table areas/groups/capacity/blocks, service schedules, unified table occupancy, atomic availability/create/reschedule/cancel/transition, guest secure scoped link and owner/host calendar, accessible floor plan + equivalent table list, waitlist and expiring offers, manual large-party/private-event pipeline and contact inquiries. Use actual database overlap protection including blocks, deterministic locking, timezone/DST, idempotency and outbox. Payment hold fields/contracts may be laid but deposit controls stay disabled until Phase 10. Standard confirmed bookings only after allocation; pending/inquiries clearly distinct. Test real two-client last-table race, overlap/group/block/DST/reschedule rollback, token and cross-branch denial, cancellation release, waitlist and inquiry. Capture full booking to admin and cancel E2E; no fake availability. Stop at gate.
```
Gate P04–P08, Q05–10/Q12–13/Q17/Q34. Critical concurrency tests must pass.
## Phase 7 — customer portal and online ordering
```
Implement Phase 7 only: customer self-service and verified guest access, own reservations/orders/history/preferences, guest booking/checkout, real branch menu/cart/modifier validation, quotes with server totals/currency/tax sample and version, pickup/dine-in validated table token, order creation, tracking. Implement order state machine and history; prepare KDS/inventory/payment interfaces without claiming unavailable integration. Tracked order fulfillment gated until stock logic ready, no real charges. Requote on branch/price/availability changes, safe retries, account data isolation. Test invalid/tampered quote, duplicate order, cart switch, scope/link/session, actual guest and customer history. Stop.
```
Gate P12/P13, Q15–19/Q34 partial order end-to-end; final stock/payment flow later.
## Phase 8 — POS & kitchen
```
Implement Phase 8 only: role-scoped staff POS, table/walk-in session, item/modifier quote, order accept, KDS tickets and new/preparing/ready/served transitions, cashier tender simulator interface, split due/receipt contracts, realtime scoped updates or tested polling/reconnect. No real card capture. Use clear feature gates for inventory-dependent tracked dishes until Phase 9 and payment/deposit module until Phase 10; test non-stock-tracked workflow without claiming inventory. Actual DB state, optimistic version, idempotency; no PII in KDS. Tablet 768/1024 desktop/mobile, keyboard and touch. Test order->KDS, split arithmetic, wrong role/branch and stale/reconnect, screenshots, stop.
```
Gate P14/P15, Q20–22/Q34; simulated finance and actual stock finalize next phases.
## Phase 9 — inventory, recipes, suppliers
```
Implement Phase 9 only: ingredient canonical units, recipe versions/mappings, per-location movement ledger, purchase requests/receipts, suppliers, waste/adjustments/threshold and low stock; wire order acceptance and recipe snapshot to atomic consumption with unique effect, deterministic locking and insufficient stock rejection. No direct stock overwrites. Configure every tracked sellable seed menu item and explicit nontracked rules; verify rollback/reversal before prep and waste after prep. Test genuine concurrent last-item orders, receipts duplicate and unit invalid/negative, branch isolation, historical snapshot stability and ledger reconciliation. Run full actual POS/order→KDS→stock workflow. Stop.
```
Gate P16/P17, Q23–26/Q34; no fake stock.
## Phase 10 — payment simulation, deposits, vouchers, promotions
```
Implement Phase 10 only: sandbox-only payment adapter with simulated success/fail/pending/timeout/late/refund, optional verified test-provider hosted checkout only if owner explicitly approves and supplies sandbox account. Never accept real PAN/CVV or live key. Reservation holds expire and reconcile safely. POS split tender, online checkout, vouchers and promo ledgers/caps and exact server totals, receipt labeled simulated, permission/audit refund. Test duplicate/late/failure/expired, refund cap, wrong currency/amount/signature if test provider, concurrent voucher/promo usage, no double charge/stock or lost reservation. Re-run full order-to-stock/receipt & reservation deposit. Stop.
```
Gate P18–P20, Q11/Q22/Q27–29/Q34, simulator visibly labeled; real test provider not mandatory.
## Phase 11 — automation & translation
```
Implement Phase 11 only: transactional outbox with captured confirmation/update/cancel/reminder/waitlist/order/event messages + daily location summary; cron auth, dedup/state recheck/TTL, retry bounded, failure log and safe manual replay. Public demo capture-only; no email/SMS to arbitrary contacts. Optional n8n export with local test evidence if approved, never dual sending. Full locale resources EN + proposed NL draft (owner chooses language; reviewed translation gate), date/currency by location, missing keys fallback transparent. Test duplicate runs, adapter failure, cancel/reschedule suppression, DST summaries, language switch, layouts and policy copy. Stop.
```
Gate P21/P22/P26, Q30/Q31/Q34. Record actual job execution logs and sanitized workflows.
## Phase 12 — analytics and reports
```
Implement Phase 12 only: owner/manager real DB aggregates and dashboard charts + table, period/location/currency filters, reservations/occupancy, sales/completed simulated payments/refunds, orders, cancellation/peak times, stock and waste, CSV safe export. Explicit definitions and zero denominator N/A, date timezone correct, don't sum GBP/EUR, no fabricated KPI. Validate via known fixture counts and access tests; audit export and formula injection defense. Capture real dashboards. Stop.
```
Gate P23, Q32/Q34.
## Phase 13 — full hardening and QA
```
Phase 13 only: do not add new features. Trace P01–P27 against real behavior and Q01–42, SEC01–22; run clean reproducible build, migrations/seed, lint/type/unit/integration/DB policy & concurrent, Playwright browsers/viewport, accessibility/manual keyboard/reduced motion, performance measured, dependency/secret scans, failure recovery, demo isolation and restore. Fix root causes and rerun regression after each meaningful fix. Test all route links, static build/basePath/auth callbacks, real screenshots at representative sizes; inspection rubric. Verify no real PII/messages/payments, no hardcoded KPIs, no test bypass. Document every skipped/unverified item and issue. Zero known blocking bugs/critical/high security findings before release. Deliver QA and security evidence with known limitations, owner review; do not deploy without authorization.
```
Gate P24/P27, Q01–42 applicable. Incomplete required feature = blocked or owner-approved deferral labelled not included, not a passed test.
## Phase 14 — deployment, portfolio handoff
```
Phase 14 only, after explicit release/deployment permission: follow docs/10. Verify free-tier limits and credentials in secure provider configuration, no real secrets in repo. Publish exact reviewed build artifact from main using approved hosting, isolate sandbox backend, verify deployed routes/auth/CORS/headers/permissions/workflow capture and sandbox flags; rollback if blockers. If hosted full writable demo isn't safe or feasible, publish approved read-only demo + actual local tested walkthrough and label limitations. Deliver README, setup/seed/env, CI/deployment/runbook/restore, assets register, test evidence, actual desktop/mobile screen recordings, 2-minute walkthrough and honest Sikder Creative Agency case study, clean Git identity/commits. Do not imply real restaurant client/metrics/zero bugs/production certification. Report exact URL only when verified, commit, actual checks, cost/restrictions. Stop.
```
Gate P25/P27, Q40–42. Do not publish until owner approves. Handoff to Rimon for understanding/troubleshooting: reproduce 3 core workflows, explain DB allocation/RLS/ledger and recovery without relying on marketing claims.

## Resume prompt (new Claude session)
```
Continue Maison Ember from the existing repo, not a new project. Read CLAUDE.md, PROGRESS.md, relevant docs/ and latest phase report; check git status and current commit. Identify the first unfinished approved task, reproduce the existing failing/unfinished test if applicable, continue only that phase and preserve approved design. Do not restart, change stack, or skip tests without documented approval. Save checkpoint and real evidence. Stop at gate.
```
## Bug-fix prompt (after report)
```
Fix only verified issues listed in [report path or issue IDs]. Reproduce each, identify root cause, preserve approved visual baseline and security boundaries. Add regression tests, implement smallest sound fix, rerun relevant and prior critical suites, show actual before/after screenshot if visual. No broad permission grants, fake state, disabled assertions, or unrelated refactor. Update progress, return real evidence and open issues.
```
