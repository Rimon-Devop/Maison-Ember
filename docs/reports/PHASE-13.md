# Phase 13 report: 26 December 2026
## Scope and status
Goal: test everything together, try to break it, and fix what turns up. No new features.
**Build and tests: PASS, locally and in CI.** Nothing is deployed and no hosted project exists.

## Tests
| Check | Command | Result |
|---|---|---|
| Format, lint, types, unit, build, browser | `npm run check` | Exit 0: 90 unit, 485 browser |
| Real database | `npm run test:db` | 283 passed, all migrations applied to an empty database |
| Connected site in a browser | `npm run test:e2e:backend` | 63 passed |
| Firefox and WebKit, Safari's engine | CI, `other-browsers` | 944 passed, 26 skipped, and the whole evening below in both |
| Restore | `npm run test:restore` | 89 tables and over 1,000 rules are the same after a restore |
| Update with data | Last two updates applied to a database with three demos | No row lost, then all database tests passed |
| Secrets | gitleaks 8.30 | None in the Git history or in the build |
| Known vulnerabilities | `npm audit` | 0 |

The 26 skipped tests are the keyboard walk in WebKit, where Tab skips links by default. The same walk passes in Chromium and Firefox.

### New tests
- **One evening:** two guests book and one cancels. A server orders, the kitchen cooks, the stock falls, a cashier takes a simulated payment, and the report shows the right numbers. Six people, one test.
- **Bad requests:** every public function gets over 3,000 broken requests in total, as a visitor and as an owner. None fails badly or tells how the system is built.
- **Keyboard:** on every public page each control can be reached, can be seen and shows a focus mark.
- **200% zoom:** nothing is cut off on any public page.

## Speed
Median of three visits on a slow phone profile (1.6 Mbit/s, processor four times slower), in Chromium. These are lab numbers from one computer.

| Page | Main content | With photographs | Layout shift |
|---|---|---|---|
| Home | 0.7 s | 0.9 s | 0 |
| Menu | 0.8 s | 1.8 s | 0 |
| Locations | 0.8 s | 0.8 s | 0 |
| Gallery | 0.8 s | 1.6 s | 0 |
| Reservations | 0.7 s | 0.7 s | 0.04 |
| Order | 2.1 s | 2.1 s | 0 |
| Staff sign-in | 2.5 s | 0.8 s | 0 |

Targets: 2.5 s and 0.1. The staff sign-in page varied between runs and once reached exactly the limit. A tap was answered within 40 ms. A page loads about 200 KB of scripts.

## Found and fixed
| Problem | Fix |
|---|---|
| The order page jumped while it loaded (0.25) and was slow (2.6 s) | It keeps its height and shows the payment explanation at once |
| No canonical address and no sitemap | Public pages get both when the site is built for a public address. All other pages stay out of search |
| The database kept the same index on tables twice | One removed |

## Design check
Scored against docs/02 by looking at all public pages with photographs, and at the staff pages: **18 of 20**. One point is missing for imagery, because the pictures are computer-generated and their rights are not confirmed. One is missing for motion, which is limited to a short opening. This is my own score, not an outside opinion.

Security: [review](../SECURITY-REVIEW.md). Recovery: [runbook](../RUNBOOK.md). Screenshots: [docs/evidence/phase-13](../evidence/phase-13). They show no photographs.

## Not tested
A hosted project, real phones, Safari itself, screen readers, many visitors at once, real mail, an outside security test.

No critical or high security finding is known.

## Still needed from the owner
- Confirm that Muse's terms allow public use of the images.
- Somebody who speaks Dutch to check the draft.
