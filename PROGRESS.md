# Progress: update after each working session
Project: Maison Ember, by Sikder Creative Agency
State: **Phase 2 public site built and tested. Phase 1 and 2 visual gates are open until photographs arrive.** No backend.
Current gate: owner review of Phases 1 and 2.
Branch: `claude/wonderful-newton-db0flv` (check `git log` for the latest commit). No `main` branch exists yet.
Approved phases: 0, 1 and 2.
Architecture ADRs: 001–009 accepted.
Asset register: A21 and A22 made, awaiting approval; all photographs missing.

## Latest session, 25 Dec 2026
- Changes: all public pages, menus per restaurant, gallery, QR card, script policy, image prompts.
- Tests: `npm run check` passes from a clean clone on Node 24 (36 unit, 180 browser).
- Reports: `docs/reports/PHASE-01.md`, `docs/reports/PHASE-02.md`.
- In the cloud container, set `CHROMIUM_PATH=/opt/pw-browsers/chromium` for browser tests.
- Blockers: photographs; database image access (Phase 3).
- Images: the owner will generate concept images in Muse from `assets/IMAGE_PROMPTS.md`. On arrival: inspect at full size, make responsive WebP files under `public/`, set `src` in `lib/assets.ts`, complete the register, add "Concept imagery" captions, re-run checks and performance.

## Checkpoint history
| Date | Phase | Completed scope IDs | Tests | Open blockers | Next |
|---|---|---|---|---|---|
| 25 Dec 2026 | 0 | None; planning only | Not applicable | Assets, local database image | Owner review |
| 25 Dec 2026 | 1 | P01, P02 in progress | 34 unit, 57 browser passed | Photographs, sign-off | Close visual gate |
| 25 Dec 2026 | 2 | P01, P02 in progress | 36 unit, 180 browser passed | Photographs, sign-off | Owner review, then Phase 3 |
