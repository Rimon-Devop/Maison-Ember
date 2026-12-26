# Phase 14 report: 26 December 2026
## Scope and status
Goal: publish the site and hand the project over.
**Everything is ready to publish. Nothing is published yet**, because the last step belongs to the owner. There is no public address to report.

## What is ready
| Item | Where |
|---|---|
| Publishing, by hand and only from `main` | `.github/workflows/publish.yml`, [ADR-021](../adr/ADR-021-publishing.md) |
| Page about the demo, with two films | `/demo/`, `public/recordings` |
| Case study, walkthrough, readme | [Case study](../CASE-STUDY.md), [walkthrough](../WALKTHROUGH.md), [readme](../../README.md) |
| Starting, testing, restoring, publishing | [Runbook](../RUNBOOK.md) |

## Tests
| Check | Command | Result |
|---|---|---|
| Format, lint, types, unit, build, browser | `npm run check` | Exit 0: 90 unit, 497 browser |
| The exact build to publish: photographs, no backend, public address | `npm run build`, then `npm run test:e2e` | 496 passed |
| Real database | `npm run test:db` | 284 passed |
| Connected site in a browser | `npm run test:e2e:backend` | 63 passed |
| Known vulnerabilities | `npm audit` | 0 |

### Found late and fixed
| Problem | Fix |
|---|---|
| A guest who chose a restaurant on the home page before its scripts had loaded was switched back to London. A test in Safari's engine failed because of it, in two of four runs | The choice is kept. A new test slows the scripts down to prove it |
| Opening a demo took longer with each open demo: from 1.0 to over 2 seconds after a dozen. Each stock change looked at the dishes of all restaurants | Only the dishes concerned are looked at. It takes 0.7 seconds, also with 28 open demos. A new test counts the work |
| CI could not start the database twice, because the runner had used one of its ports | The ports are reserved before the tests begin |

The run with photographs came before the first fix, so it counts 496.

The films were checked picture by picture. They were not played inside a browser, because the test browser here cannot play this video format.

Screenshots: [docs/evidence/phase-14](../evidence/phase-14).

## The photographs
On 26 December 2026 the owner confirmed that Muse's terms allow the 18 images in public. This is the owner's statement; the terms were not found online. The images are now in the repository and in every build. The footer says that they are computer-generated and show no real venue.

## Still needed from the owner
In the repository settings, under Pages, choose **GitHub Actions** as the source. Then run Publish on `main`.

## Not done
| Part | Why |
|---|---|
| A public demo with bookings and the staff area | Needs the owner's Supabase account and the hosted checks in ADR-010 |
| Checks on the public address: headers, deep links, old copies in the cache | Only possible after publishing |
| A checked Dutch translation | Needs a Dutch speaker |

No critical or high security finding is known. The limits are listed in the [security review](../SECURITY-REVIEW.md).
