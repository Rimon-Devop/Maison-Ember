# Maison Ember
**A full-stack platform for a restaurant with several locations. Independent concept by [Sikder Creative Agency](https://github.com/Rimon-Devop), Noor Sikder Rimon.**

Maison Ember is a fictional restaurant. No real booking, order or payment is possible, and no message is sent.

![The home page](docs/evidence/phase-14/home-1440.png)

- **Live site: https://rimon-devop.github.io/Maison-Ember/** It has no backend, so forms are switched off and say so
- [Case study](docs/CASE-STUDY.md): the problem, the hard parts, the tests and the limits
- Films: [the staff area](public/recordings/house.mp4) and [a guest on a phone](public/recordings/phone.mp4), with a [walkthrough](docs/WALKTHROUGH.md)
- [Runbook](docs/RUNBOOK.md): start, test, back up, restore

## What it does
| For | Tools |
|---|---|
| Guests | Website in English with a Dutch draft, menus with diet filters, table bookings, waitlist, pickup and table orders, accounts, vouchers |
| Service | Floor plan, till, split bills, kitchen tickets |
| Management | Menus, website content, staff and roles, stock, purchases, offers, messages, reports |
| Visitors | A private demo with its own invented data |

![Reports for one restaurant](docs/evidence/phase-12/reports-1440.png)

## State
**The public site is live. Bookings, orders and the staff area work and are tested on a local database, which is not hosted.** Tests on 26 December 2026: 90 unit, over 480 browser, 284 database and 63 connected. See [Phase 13](docs/reports/PHASE-13.md), the [security review](docs/SECURITY-REVIEW.md) and the [requirements](docs/TRACEABILITY.md).

The photographs are computer-generated concept images. They do not show a real venue or real food. Their origin is in the [register](assets/ASSET_REGISTER.csv).

## Run it
Needs Node 22.13 or newer. The public pages work without a database.

```bash
npm ci
```

```bash
npm run dev
```

For bookings, the staff area and demos you also need Docker. The [runbook](docs/RUNBOOK.md) shows how.

`npm run check` runs formatting, lint, types, unit tests, the build and browser tests. Browser tests need Chromium: run `npx playwright install chromium`, or set `CHROMIUM_PATH`. `npm run test:db` and `npm run test:e2e:backend` test the database and the connected site. Both erase the local database first.

## How it is made
| Part | Choice |
|---|---|
| Pages | Next.js 16, React 19, strict TypeScript, Tailwind CSS, exported as plain files |
| Data and rules | PostgreSQL on Supabase: row rules, checked functions, no direct table access |
| Tests | Vitest, Playwright with axe, a real PostgreSQL database, GitHub Actions |

| Folder | Holds |
|---|---|
| `app`, `components`, `features`, `lib` | The site |
| `content` | Menus, page texts and the Dutch draft |
| `supabase` | Database, rules and sample data |
| `tests`, `scripts` | Tests, backup rehearsal, speed, screenshots, films |
| `automation` | An optional n8n example |
| `assets` | Wordmark, fonts and the register of image rights |
| `docs` | Requirements, 21 decisions, contracts, reports and evidence |

The requirements in `docs/01` to `docs/11`, `CLAUDE.md` and `START_PROMPT.md` guided the work with a coding agent.

Fonts are under the SIL Open Font License, see `assets/fonts`. No license is given for the rest.
