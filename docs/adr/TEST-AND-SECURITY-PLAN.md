# Test and security plan
Nothing here has run yet. Release requires zero **known** blocking defects and zero **known** critical or high security findings. That is not a claim of perfection. OWASP ASVS 5.0.0 is the reference, not a certification.

## Layers
| Layer | Tool | Proves | From |
|---|---|---|---|
| Static | TypeScript, ESLint, Prettier | Types and code rules | 1 |
| Unit | Vitest with a fixed clock | Money, slots, status changes, CSV escaping | 1 |
| Browser | Playwright: Chromium and Firefox; WebKit if available | Real user flows and layouts | 1 |
| Accessibility | axe plus manual keyboard, 200% zoom, reduced motion | WCAG 2.2 AA target | 1 |
| Database | pgTAP or SQL assertions on real Postgres | Constraints, grants, RLS | 3 |
| Policy audit | Catalogue query that fails the build | Exposed table without RLS, unsafe function or grant | 3 |
| Concurrency | Separate simultaneous connections, repeated | One winner, correct ledger | 6 |
| Security | Scripted misuse of the project's own local system | SEC01–SEC22 | 3 |
| Performance | Lighthouse lab run on the static build | LCP and CLS; INP needs field data, so only a lab proxy | 2 |

Every role test covers read, insert, update and delete against own branch, other branch, other organization and other demo session. Expected denials are asserted as strictly as successes.

## Critical races
| Test | Correct result |
|---|---|
| 20 simultaneous requests for the last table | 1 confirmed, 19 conflicts, no overlap |
| Manager blocks a table while a guest books it | One succeeds |
| Two reschedules to the same slot | One moves; the other keeps its original time |
| Two orders for the last ingredient quantity | Only orders the stock can cover; balance equals ledger |
| Same order submitted 10 times | 1 order, 1 ticket, 1 stock effect |
| Voucher spent on two tills | Total redeemed never exceeds balance |
| Promotion at its final use | One redemption |
| Two outbox workers | Each message captured once |

## Core end-to-end flows
1. Guest books, staff see and seat, guest manages; separate path cancels and the table returns.
2. Full time → waitlist → offer → acceptance with a fresh table check.
3. Owner creates a branch and manager; the manager cannot open another branch with copied IDs.
4. Content editor drafts and publishes; public menu and QR menu update; old orders do not change.
5. Online or POS order → accept → kitchen → stock → split simulated payment → report.
6. Purchase receipt → stock; void before preparation reverses; after preparation records waste.
7. Private-dining inquiry → stages; acceptance alone creates no booking.
8. Reminder captured once; cancelled booking suppresses it.
9. Two demo sessions cannot affect each other; expiry removes only its own data.
10. Backend unavailable: public snapshot is labelled, transactions stop, no false success.

## What Phase 0 could not prove
Installation, builds, SQL, RLS, concurrency, browser behaviour of the app, hosted Supabase, email, headers, Firefox and Safari. Each stays unverified until the phase that tests it.
