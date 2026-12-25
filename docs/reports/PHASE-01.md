# Phase 1 report: 25 December 2026
> Later note, 25 Dec 2026: the photographs have arrived and were reviewed. See the Phase 3 report.

## Scope and status
Goal: visual foundation. Built: toolchain, design tokens, wordmark, licensed fonts, and four review routes (Home, Menu, Reservations, Staff overview).
**Gate: BLOCKED on photographs and owner sign-off.** All technical checks pass. No feature P01–P27 is complete; P01 and P02 are in progress.

## What works and what does not
| Screen | Works | Not connected |
|---|---|---|
| Home | Navigation, booking controls, city picker | Private dining inquiries |
| Menu | Sections, diet and allergen filters, print layout | Paris and Amsterdam menus, live content |
| Reservations | Request form, date rules, sample times | Availability, guest details, booking. Continue is disabled and says why |
| Staff overview | Timeline and list views | All actions are disabled. Data is invented and labelled |

Every page is labelled as a prototype and asks search engines not to index it.

## Tests
Final run: fresh clone, `npm ci`, Node 24.24, Chrome for Testing 159, base path `/Maison-Ember`, `npm run check`, exit 0.

| Check | Result |
|---|---|
| Format, lint, types, static build | Pass |
| Unit | 34 passed |
| Browser | 57 passed, 0 skipped |
| Layout at 320, 390, 768, 1024, 1440, 1920px | No overflow, clipped elements or console errors |
| axe, WCAG A and AA rules, 390 and 1440px | No violations, including open menu and filters |
| Links and anchors, 404, reduced motion, keyboard menu | Pass |
| Build at the domain root | Pass |
| `npm audit` | 0 known vulnerabilities |
| Secret pattern search in Git history and build | No matches. A pattern search only; gitleaks is not installed |

Evidence: 25 screenshots in [docs/evidence/phase-01](../evidence/phase-01), captured from the static build by `scripts/capture-evidence.mjs`. Dates in tests and screenshots are fixed to January 2027.

### Lab performance, one run per page
390px, 4x CPU slowdown, about 1.6 Mbit/s. These are **without photographs**, so the figures will get worse.

| Page | LCP | CLS |
|---|---|---|
| Home | 1.20 s | 0.000 |
| Menu | 1.14 s | 0.000 |
| Reservations | 1.16 s | 0.046 |
| Staff overview | 1.20 s | 0.000 |

INP was not measured.

### Not tested
Firefox, Safari, physical phones, screen readers, 200% browser zoom, and printed output. Automated accessibility checks do not prove WCAG conformance.

## Defects found by visual review and fixed
Booking fields cut off at 320 and 768px; brass line past the last photo; caption overlap at 320px; the "now" line crossing guest names; arrivals buried on phones; date punctuation differing between browsers.

## Design rubric, self-assessment
| Item | Score | Note |
|---|---|---|
| Hierarchy | 2 | |
| Typography | 2 | |
| Original composition | 2 | Booking on the brass line |
| Realistic imagery | **0** | No photographs yet |
| Palette and contrast | 2 | |
| Responsive layout | 2 | |
| Motion | 1 | One opening sequence only |
| Copy | 2 | |
| Honest status | 2 | |
| Dashboard density | 2 | |

Total 17/20, but any zero fails the rubric, so it does **not** pass until photographs are in place. This is a self-assessment; the owner decides.

## Security
No backend, accounts, secrets, trackers or third-party requests. Fonts are self-hosted. The strict script policy (CSP) is not in place yet; it is due with the public site in Phase 2.

## Known issues
| Issue | Severity | Plan |
|---|---|---|
| ESLint 9 no longer supported upstream | Low, development only | Move when Next's lint plugins support 10 |
| At 320px the temporary photo label sits close to the hero text | Low | Disappears with the photograph |
| Commits carry a platform signature | Information | Author and committer are correct |

## Owner decisions
1. Photographs: source and approval for A01, A02, A03, A05, A08, A09, A12. A04 is now used on Reservations as well, and the city picker uses A15 and A16.
2. Approve or change the wordmark (A21) and typography (A22).
3. Approve or change the four screens.
4. GitHub made `claude/wonderful-newton-db0flv` the default branch because it was the first one pushed. Decide whether to create `main`.

## Next
Add approved photographs, re-run the checks, and close this gate. Phase 2 follows only after explicit approval.
