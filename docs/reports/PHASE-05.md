# Phase 5 report: 25 December 2026
## Scope and status
Goal: menus and website content that staff can edit and publish.
**Build and tests: PASS, locally.** Nothing is deployed and no hosted project exists. The owner gave standing approval for all phases on 25 December, so work continues with Phase 6.

## What works now
| Area | Works locally |
|---|---|
| Menu editor | Sections, dishes, prices, diets, allergens, choices with extra prices, order |
| Sold out | One click, visible to guests at once |
| Website editor | Text and photographs of six pages, an announcement and the footer |
| Publishing | Draft, publish, last 20 versions, restore |
| New restaurants | Get their own menu page and QR card, or start from a copied menu |
| Photographs | Upload, rights note, owner approval, withdrawal |
| Public pages | Show the published version, or the built copy with a note during an outage |

Decisions and differences from the plan: [ADR-012](../adr/ADR-012-menus-and-website-content.md). Contracts: [API](../API.md).

## Tests
| Check | Command | Result |
|---|---|---|
| Format, lint, types, unit, build, browser | `npm run check` | Exit 0: 56 unit, 284 browser |
| Real database | `npm run test:db` | 130 passed, all migrations applied to an empty database |
| Connected site in a browser | `npm run test:e2e:backend` | 22 passed |
| Privileged keys in the 281 built files | same command | None |
| Known vulnerabilities | `npm audit` | 0 |

No test was skipped. The browser tests with photographs on ran only for the connected pages in this phase.

**Do the tests notice faults?** Four rules were weakened on purpose: the role check, the version check, the photograph check and the hiding of old versions. Four tests failed, one for each. The database was then rebuilt.

### Covered
- An edit stays hidden until it is published, and restoring brings the old menu back.
- Kitchen staff, another restaurant's editor, a stranger and a signed-out visitor cannot save or publish.
- Two editors cannot overwrite each other.
- Prices below 0.01, fractions of a penny, unknown allergens and a vegan dish with milk are refused.
- Markup typed into a dish is shown as text and does not run.
- PNG, WebP, SVG, HTML, a disguised script, camera details, cut-off files, added data and wrong sizes are refused as uploads.
- Another restaurant's dish cannot be placed on a menu. A demo changes only its own copy.
- The editor and the database agree on the fields of every page.
- axe on both editors at 320, 390, 768, 1440 and 1920px.

### Not tested
A hosted project, real phones, Firefox, Safari (its picture shrinking may differ), screen readers, load.

Screenshots at five widths: [docs/evidence/phase-05](../evidence/phase-05). They show placeholders where photographs will go.

## Good to know
- Search titles change only after `node scripts/pull-content.mjs` and a new build. The editor says so.
- Dutch text can be stored, but its editor comes with Phase 11.
- Dishes have no photograph of their own yet. Sections do.

No critical or high security finding is known. Open points from [Phase 4](PHASE-04.md) still stand.

## Still needed from the owner
Confirm that Muse's terms allow public use of the images. Until then they stay out of the repository.
