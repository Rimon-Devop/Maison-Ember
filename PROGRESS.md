# Progress: update after each working session
Project: Maison Ember, by Sikder Creative Agency
State: **Phase 1 built and tested. Gate blocked on photographs and owner sign-off.** Design prototype only; no backend.
Current gate: Phase 1 visual approval.
Branch: `claude/wonderful-newton-db0flv` (check `git log` for the latest commit). No `main` branch exists yet.
Approved phases: 0 and 1.
Architecture ADRs: 001–009 accepted.
Asset register: A21 and A22 made, awaiting approval; all photographs missing.

## Latest session, 25 Dec 2026
- Changes: toolchain, tokens, wordmark, fonts, Home, Menu, Reservations and Staff overview prototypes.
- Tests: `npm run check` passes from a clean clone on Node 24 (34 unit, 57 browser).
- Report: `docs/reports/PHASE-01.md`. Screenshots: `docs/evidence/phase-01/`.
- In the cloud container, set `CHROMIUM_PATH=/opt/pw-browsers/chromium` for browser tests.
- Blockers: photographs (Phase 1 gate); database image access (Phase 3).
- Next action: owner supplies or approves photographs. Add files under `public/`, set `src` in `lib/assets.ts`, complete the register rows, then re-run checks.

## Checkpoint history
| Date | Phase | Completed scope IDs | Tests | Open blockers | Next |
|---|---|---|---|---|---|
| 25 Dec 2026 | 0 | None; planning only | Not applicable | Assets, local database image | Owner review |
| 25 Dec 2026 | 1 | P01, P02 in progress | 34 unit, 57 browser passed | Photographs, sign-off | Close visual gate |
