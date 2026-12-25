# Phase 2 report: 25 December 2026
> Later note, 25 Dec 2026: the photographs have arrived and were reviewed. See the Phase 3 report.

## Scope and status
Goal: the complete public website, with nothing connected to a backend yet.
**Build and tests: PASS. Gate: BLOCKED on photographs and owner review.** The owner asked to continue while images are prepared, so the Phase 1 visual gate is still open too.

## Pages
| Page | Works | Not connected |
|---|---|---|
| Home | Booking controls, city picker | - |
| Menu: London, Paris, Amsterdam | Own prices, currency and availability; filters; print | Live content |
| QR card, one per restaurant | Printable; the code was decoded and opened in tests | - |
| Experience, Locations, location details | All links | - |
| Gallery | Filters, enlarged view, keyboard | Photographs |
| Private dining, Contact | Information and questions | Forms are switched off and say why |
| Policies | Section links | Describes planned booking rules |
| Order, Account, Manage booking | Explanation and links | Everything else |
| Reservations | Unchanged from Phase 1 | Availability and booking |

## Tests
Fresh clone, `npm ci`, Node 24, Chrome for Testing 159, base path `/Maison-Ember`, `npm run check`: exit 0.

| Check | Result |
|---|---|
| Format, lint, types, static build | Pass |
| Unit | 36 passed |
| Browser | 180 passed, 0 skipped |
| 19 addresses at 320, 390, 768, 1024, 1440, 1920px | No overflow, clipped elements or console errors |
| axe WCAG A and AA rules, 390 and 1440px, plus the open gallery | No violations |
| Menus with scripts off | Correct prices and currency |
| Script policy | Injected inline script blocked |
| Links and anchors | All resolve |
| `npm audit`; secret pattern search of the build | 0 known vulnerabilities; no matches |

Screenshots: [docs/evidence/phase-02](../evidence/phase-02), 14 pages at five widths. They are colour-reduced to keep the repository small. Printed menu and card were checked as A4 PDFs.

### Lab performance, one run per page
390px, 4x CPU slowdown, about 1.6 Mbit/s: LCP 1.23 to 1.29 s, CLS 0 to 0.042 on 12 pages. **Measured without photographs**, so it must be repeated once they are in. INP was not measured.

### Not tested
Firefox, Safari, physical phones, screen readers, 200% zoom, paper printing, and scanning the QR code with a phone.

## Found and fixed in review
- A Paris menu link briefly showed London prices until scripts loaded. Each city now has a pre-built menu page.
- Location details and the QR card loaded in about 3.5 s in the lab. Pre-building them brought this to about 1.25 s.
- QR page overflow at 320px, gallery button names, and two stacked photos on phones.

## Security
Every page has a policy that allows only the site's own scripts. Inline styles are still allowed because React sets some. Protection against other sites framing pages needs response headers from the host, which is a Phase 14 item. New runtime dependency: `uqr` 0.1.3 (MIT, no dependencies). `jsqr` and `pngjs` are test-only.

## Known issues
| Issue | Severity | Plan |
|---|---|---|
| 18 photographs missing | Blocks the visual gate | `assets/IMAGE_PROMPTS.md` |
| Canonical links and sitemap need a public address | Low | Add when the host is chosen; pages stay `noindex` until then |
| Branches added later have no pre-built menu page | Low | Decide in Phase 4 |
| Sample access details and euro prices are invented | Information | Owner may edit |

## Owner decisions
1. Supply the images, with the Muse plan and its usage terms.
2. Approve or change the design and these pages.
3. Phase 3 needs a real test database. Allow `d2glxqk2uabbnd.cloudfront.net` for this environment, or run database tests in GitHub Actions.
4. Whether to create a `main` branch.

## Next
Phase 3: database, sign-in and access rules. It starts only after explicit approval.
