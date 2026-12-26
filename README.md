# Maison Ember — Claude Code project starter
**Sikder Creative Agency · Noor Sikder Rimon · Specification v1.0 · 25 Dec 2026**

This is the approved expanded product scope and implementation instruction kit, NOT a working website, not deployed software, and not a claim of a security audit. It supersedes the original smaller Maison Ember concept where they conflict. Preserve the original requirements, including n8n as an optional workflow demonstration, and add all approved platform modules.

## Local development
The public site, table bookings, waitlist, inquiries, pickup and table orders, guest accounts, till, kitchen tickets, stock, recipes, purchases, deposits, vouchers, offers, messages to guests, a Dutch draft, reports, restaurant administration, floor, menus, website content, staff permissions and private demos work locally. All payments are simulated, no message is sent, and nothing is deployed. Requires Node 22.13 or newer (`.nvmrc` pins 24).

```bash
npm ci
```

```bash
npm run dev
```

`npm run check` runs formatting, lint, types, unit tests, the static build and browser tests. Browser tests need Chromium: run `npx playwright install chromium`, or set `CHROMIUM_PATH` to an installed copy. Set `NEXT_PUBLIC_BASE_PATH=/Maison-Ember` to build for a project page.

### With the local backend
Requires Docker. Everything runs on your computer, and email is captured instead of sent.

```bash
npm run db:start
```

Copy `.env.example` to `.env.local` and fill in the address and publishable key that the command prints. Then run `npm run dev` and open `http://localhost:3000/admin/access/`.

`npm run test:db` and `npm run test:e2e:backend` test the database and the connected site. Both erase the local database first.

## Start
1. Extract this ZIP. Copy the CONTENTS of this folder into the root of a new dedicated repository/folder named `maison-ember` (GitHub owner: Rimon-Devop). Do not put it inside an unrelated repository. If the repo already contains work, copy only missing documents after reviewing conflicts; do not overwrite code.
2. Open that folder in Claude Code (local or cloud repo workspace). Keep ordinary permission prompts enabled; never use an unsafe permission bypass. Do not provide secrets in a chat or commit them.
3. Open `START_PROMPT.md`, paste it into Claude Code. The first run is a planning and architecture/visual gate, not an instruction to implement everything at once.
4. Review Phase 0 output. If accepted, approve Phase 1 only. Continue using the phase prompts in `docs/09_IMPLEMENTATION_PHASES.md`. Keep the full vision but limit each task to one tested vertical slice. Resume via `PROGRESS.md`; do not restart/rebuild the project at session boundaries.
5. Provide licensed/approved imagery using `assets/ASSET_REGISTER.csv` and `assets/ASSET_GUIDE.md`. The image brief and production prompts are included; photographs, footage, final logo files, fonts and credentials are NOT bundled. Do not publish a placeholder or unlicensed photo. A polished initial visual prototype can use clearly marked local placeholder blocks temporarily, but the asset gate is mandatory before the visual foundation is approved.

## File map
| File | Purpose |
|---|---|
| CLAUDE.md | Persistent hard rules and source-of-truth hierarchy |
| START_PROMPT.md | First message to paste into Claude Code |
| PROGRESS.md | Continuation/checkpoint template |
| docs/01_MASTER_BLUEPRINT.md | Approved scope, roles, release and business rules |
| docs/02_BRAND_AND_UI.md | Anti-AI-slop art direction and screen-by-screen UI |
| docs/03_CONTENT_AND_LOCALIZATION.md | Original fictional content, menu, branches, language rules |
| docs/04_TECHNICAL_ARCHITECTURE.md | Technical decisions, folders, runtime & deployment tradeoffs |
| docs/05_DATA_AND_API.md | Database specification, state machines, API contracts & invariants |
| docs/06_SECURITY_AND_PRIVACY.md | Threat model and security controls |
| docs/07_WORKFLOWS_AND_AUTOMATION.md | End-to-end flows, payments, email, stock, reporting |
| docs/08_QA_ACCEPTANCE.md | Functional/security/visual/accessibility acceptance matrix |
| docs/09_IMPLEMENTATION_PHASES.md | Phase-by-phase copy/paste instructions with gates |
| docs/10_DEPLOYMENT_AND_HANDOFF.md | Local + hosted environment, CI, Git ownership, demo release |
| docs/11_REFERENCES.md | Official docs/reference links; verify runtime versions again |
| docs/TRACEABILITY.md | Initial 27-feature tracking matrix to maintain each phase |
| assets/ASSET_GUIDE.md | Asset list, prompts, source/rights, asset quality checks |
| assets/ASSET_REGISTER.csv | Manually complete before asset use |
| templates/env.example.txt | Safe env variable planning template; no credentials |
| templates/PHASE_REPORT.md | Mandatory handoff evidence per phase |

## Important constraints
- Full scope is intentionally ambitious. The release is phased; unfinished modules must never be passed off as functional. Internal prototype, isolated demo and production are different deployment states.
- $0 additional recurring cost is a target for a small portfolio sandbox, not a guarantee or suitable production SLA. Obtain approval before any paid services, account creation, real payments/email, external account changes or deployment.
- Security and testing gates reduce risk, but cannot guarantee a bug-free or breach-proof application. No claim of compliance, formal audit, real clients, revenue or restaurant operation.
- All suggestions here are chosen implementation defaults where the previous discussion did not explicitly fix details (e.g., fictional cities, stack, seed data, role matrix); validate or update via an ADR before coding.
