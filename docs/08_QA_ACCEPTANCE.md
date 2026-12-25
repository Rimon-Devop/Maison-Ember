# 08 — QA, acceptance, evidence and release gates
No statement can guarantee zero bugs. Goal: ship with zero known critical/high security findings and zero unresolved blocking bugs, all required scope tests passed, explicit accepted remaining nonblocking limitations. Any failing/skipped required test must be resolved or feature marked not release-ready. Test real API/database and seeded fixtures, not snapshots of pretend screens. If local environment lacks Docker/browser, report and run via authorized CI/staging; do not mark pass. Tests must be stable and meaningful (no arbitrary sleeps, no weakening checks to pass).
## Test stack/pipeline
Use approved supported stack: lint/format, strict typecheck, Vitest for units, Supabase DB tests/pgTAP or SQL assertions for constraints & policies, integration with local/staging seeded disposable database, Playwright E2E, axe-core/accessibility, static build/serve, dependency/secrets scanning (trusted tools), optional Lighthouse lab. Pin versions and commands in package scripts. Verify installations and test command outputs; actual exit codes, logs and timestamps recorded. No real payment/email tests beyond sandbox. Deterministic fake clock for time boundaries, fresh independent seed/org per test, parallel DB transactions use separate connections, not sequential Promise mocks. CI tests migrations from empty DB and upgrade from previous version, no production data. Negative tests are first-class.

## Acceptance matrix
| ID | Scenario | Required result |
|---|---|---|
| Q01 | Public routes 320/390/768/1024/1440/1920px | no horizontal overflow/clipping, readable type, correct nav/deep links, mobile photo crops and CTA, no console errors |
| Q02 | Real assets/gallery/menu | rights approved, coherent original composition, alt, proper crop, gallery keyboard/escape, no broken images or fake awards |
| Q03 | Menu filter/QR/print | actual category/dietary result, unavailable states, accessible list/empty, location currency correct, QR resolves fixed route under basePath |
| Q04 | Location creation/selection | branches separate timezone/currency/hours/menus; admin created published location browsable without unsafe dynamic route; refresh/deep-link works |
| Q05 | Booking valid | available slot, synthetic guest, confirmed only after DB allocation, ref, admin sees, reload persists, outbox real |
| Q06 | Invalid booking | past, too soon, closed, too large, invalid party/day/timezone, blocked table, stale slot -> validation/conflict no partial reservation |
| Q07 | Real concurrent last table | two separate parallel authenticated/guest requests for final valid table; exactly one confirmed, other 409/alternative; DB no overlap |
| Q08 | Allocation/group/block race | smallest suitable, configured groups only, turnover adjacency [), table block vs allocation collision rejected; multi-table transaction rollback |
| Q09 | Cancel/reschedule | authorized cancellation releases once, unauthorized rejected, reschedule fails without losing original, success moves atomically; stale version conflict |
| Q10 | DST/timezone | Europe/London, Europe/Paris, local day cross UTC, gap/fold, overnight/turnover, branch policy date window; no invalid/double slots |
| Q11 | Deposit hold | expiry releases; late payment can't confirm unavailable table, sandbox refund/review; duplicate/failure safe |
| Q12 | Waitlist | create when full, offer expiry, accept revalidates, conflict/retry, no duplicate reservation |
| Q13 | Event/contact | throttled synthetic inquiry, manager sees correct branch, stage changes, acceptance not auto confirmation, audit |
| Q14 | Menu CMS | authorized draft/publish/revert, branch overrides, no unauthorized change; public published refresh, stale quote rejected, stored XSS rejected/escaped |
| Q15 | Role auth | correct permissions for each role; no self-elevation, manager cannot grant owner, token expired/revoked denied, logout clears |
| Q16 | RLS/IDOR | all exposed tables/views/storage/API tested anon & authenticated; forged branch/org/customer IDs rejected; no guest data kitchen; no raw contact public |
| Q17 | Guest token | random/secret hashed, wrong/scoped/expired/revoked access denied, safe exchange/URL/log, account association verified |
| Q18 | Cart/quote | wrong branch/invalid qty/options/promo, stale price & currency tamper -> reject/requote, server line tax & rounding exact |
| Q19 | Online order | guest/customer place pickup/dine-in with table proof; duplicate submit single order, actual persisted status/receipt, empty/errors |
| Q20 | POS order | waiter/cashier valid branch/table, modifiers, edits only valid state; order acceptance creates one ticket, refresh state persisted |
| Q21 | KDS | real new/preparing/ready/served transitions, stale transition conflict, scoped branch, disconnect/reconnect, privacy |
| Q22 | Split tender | exact total, partial/due, overpay/wrong currency/replay rejected, receipt clearly sandbox, cashier vs manager refund permission |
| Q23 | Inventory ledger | receipt increases once, acceptance consumes recipe snapshot once, duplicate/stale/retry no double counts, unit conversion/negative invalid |
| Q24 | Concurrent stock | parallel accepts compete for last qty; at most feasible orders succeed; DB balances reconcile; no negative, transactional rollback |
| Q25 | Cancel/void/waste | before prep authorized reversal once; after prep waste no fake restock, audit; recipe edit preserves historical snapshot |
| Q26 | Suppliers/purchase | create scoped PO, receive partial/full with idempotency, cross-branch and overreceipt blocked, report |
| Q27 | Voucher redemption | issue code masked, expiry/wrong scope/currency denied, two simultaneous redemptions cannot overspend, reversal once |
| Q28 | Promotion | expiry/tax/date/eligible items, caps/cumulative limit race, no unauthorized stacking, unchanged historical totals |
| Q29 | Sandbox payments | no real keys/data; fail/pending/timeout/success/refund, invalid signature & wrong amount/replay for test provider if enabled, capture/reconcile |
| Q30 | Notifications | confirmation/reminder/cancel/update/outbox captured, duplicate run at most one effect, expired/cancelled suppressed, failure retry then fail status, daily branch-local DST summary once |
| Q31 | Language | selected EN/NL, locale/date/format, fallback flagged, no untranslated critical policies claiming professional translation, keyboard layouts |
| Q32 | Dashboard analytics | values computed on real fixture not hardcoded, filter correct branch/date, no cross-currency merge, denominator 0 N/A; CSV safe |
| Q33 | Staff/role/content uploads | RBAC action matrix, spoofed MIME/oversize/unauthorized storage path, safe published asset only |
| Q34 | Abuse/secrets/security | SEC01–22; rate limit, invalid body/size, SQL/XSS/CSRF/cross-origin/mass assignment, no raw error/secret leak/Git artifacts, token redaction |
| Q35 | Demo isolation | A cannot read/write/reset B even forged IDs, synthetic only, quotas, expiration/cleanup, no real outgoing messages/charges |
| Q36 | Offline/paused dependency | explicit unavailable state, public static snapshot if permitted, no fake success, retries safe and cache cleared after logout |
| Q37 | Migration/restore | fresh DB migrations, reproducible seed, upgrade test, restore to disposable env, no destructive production action |
| Q38 | Accessibility | WCAG 2.2 AA target, axe no known serious/critical, manual keyboard/focus/skip/nav, dialog focus, labels/descriptions/error announcements, date picker keyboard, status not color alone, zoom 200%, reduced motion, touch targets |
| Q39 | Performance/SEO | LCP ≤2.5s, INP ≤200ms, CLS ≤0.1 target where measurable (report lab vs field; lab interaction proxy not INP field), font/image/video budgets, public metadata/sitemap/canonical; admin/private noindex; no fake review/restaurant rich result |
| Q40 | Hosting/build | clean lockfile install and static export, basePath correct, .nojekyll if appropriate, all deep links/refreshed paths/menu/gallery/media, HTTPS/CORS/headers; no secret in JS/source maps, hosted auth callback test |
| Q41 | E2E evidence | record full booking→admin→cancel, owner location/role denial, POS/order→KDS→stock→simulated payment→report, event, reminder, menu/QR, multilingual; real actual screens/commands |
| Q42 | Release regression | run all scope P01–P27 traced, no unresolved known blockers/security high, owner signoff, exact deployment commit verified; limitations listed |

### Browser and visual matrix
Chrome/Chromium and Firefox at least; Safari/WebKit if installed/available, otherwise state not tested and request real Safari/mobile test before production claims. Desktop 1440 + 1920, tablet 768/1024, mobile 390 and 320 (touch & keyboard); emulation not physical device evidence. Keyboard focus and tab order on every main route, date picker/lightbox/dialog/filters/POS alternative. Capture actual screenshots at 390/768/1440/1920 for Home, Menu, Locations, Booking, Dashboard, POS, KDS and as relevant every major route; compare all sizes, inspect at full size. Use actual runtime in production static server as well as dev. No overflow unintended focus clipping, text wraps, animation delays, low contrast, skeleton lasting forever. Visual baseline only after approved design; no test approval by replacing snapshots blindly. Anti-slop rubric docs/02 all dimensions nonzero ≥16/20 and owner visual gate.
### Performance budgets (initial, refine ADR)
Responsive LCP hero AVIF/WebP ~under 300–500 KB mobile and 500–850 KB desktop if quality permits, other thumbs ~60–150 KB, typography limited WOFF2, lazy below fold, no video required; only intentional lightweight 6–10s muted film if curated compressed and static fallback. Critical JS budget measure, avoid importing POS/dashboard bundles in public entry; use route split and no unnecessary chart/maps. Record simulated network/device and actual measurement, no invented score. Prefer quality-preserving optimized imagery; fix regressions. Public copy and menu readable under slow/offline where snapshot safe, not transactional state.
### Final definition of done
- Every approved ID P01–P27 implemented in scoped demo or explicitly owner-approved deferral marked disabled, with traceability and actual tests. Required full scope not silently removed. A partial demo is labeled partial.
- Zero known P0/P1 blocking defects, critical/high security findings or serious architecture/role/concurrency regressions. Remaining medium/low exact issue/reproduction/risk/workaround owner-reviewed; no promise zero latent bugs.
- Test commands, exit status, browser/environment, seed, screenshots and sanitized workflow logs recorded; any skips explicit; release blocked where needed.
- Security controls checked; no real data, secret, payment or communication; demo mode clearly labeled.
- README, deploy/runbook, rollback/restore, .env.example, credits, exact commit, case study, actual screenshots/recording and short walkthrough. No claim of actual business or real outcomes.
