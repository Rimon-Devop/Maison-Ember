# Phase 14 report: 26 December 2026
## Scope and status
Goal: publish the site and hand the project over.
**Everything is ready to publish. Nothing is published yet**, because two steps belong to the owner. There is no public address to report.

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
| Format, lint, types, unit, build, browser | `npm run check` | Exit 0: 90 unit, 496 browser |
| The exact build to publish: photographs, no backend, public address | `npm run build`, then `npm run test:e2e` | 496 passed |
| Real database | `npm run test:db` | 283 passed |
| Connected site in a browser | `npm run test:e2e:backend` | 63 passed |
| Known vulnerabilities | `npm audit` | 0 |

The films were checked picture by picture. They were not played inside a browser, because the test browser here cannot play this video format.

Screenshots: [docs/evidence/phase-14](../evidence/phase-14).

## Still needed from the owner
1. **Image rights.** Confirm that Muse's terms allow the 18 images on a public website. A search on 26 December found only terms for other Meta products, and they disagree. After a yes, the images go into the repository and the register is updated. The publishing workflow refuses to run before that.
2. **One setting.** In the repository settings, under Pages, choose **GitHub Actions** as the source.

## Not done
| Part | Why |
|---|---|
| A public demo with bookings and the staff area | Needs the owner's Supabase account and the hosted checks in ADR-010 |
| Checks on the public address: headers, deep links, old copies in the cache | Only possible after publishing |
| A checked Dutch translation | Needs a Dutch speaker |

No critical or high security finding is known. The limits are listed in the [security review](../SECURITY-REVIEW.md).
