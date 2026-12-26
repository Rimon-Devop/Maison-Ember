# Progress: update after each working session
Project: Maison Ember, by Sikder Creative Agency
State: **All phases built and tested locally. Ready to publish, not published.**
Current gate: publishing. The owner must confirm the image rights and set Pages to GitHub Actions.
Branches: work on `claude/wonderful-newton-db0flv`; `main` holds the same tested state.
Approved phases: all, 0 to 14 (owner, 25 Dec 2026). Each phase still needs its tests, evidence and report.
Architecture ADRs: 001–021 accepted.
Asset register: A21 and A22 made, awaiting approval; 18 photographs reviewed, rights to publish not confirmed.

## Latest session, 26 Dec 2026
- Changes: full test round, security review, films, demo page, case study, runbook, publishing workflow.
- Tests and results: see `docs/reports/PHASE-14.md`.
- After changing a migration, run `npm run db:types` and commit its output as it is. CI compares it.
- Start locally: `npm run db:start`, then `npm run test:db` and `npm run test:e2e:backend`. Both reset the local database.
- In the cloud container: start Docker first, and set `CHROMIUM_PATH=/opt/pw-browsers/chromium`.
- Photographs: `public/photos/` is ignored by Git. To rebuild it, run `node scripts/optimize-photos.mjs <folder with the originals>` and build with `NEXT_PUBLIC_PHOTOS=on`. After rights are confirmed: remove the ignore line, commit the files, turn them on by default and update the register.
- Screenshots for this public repository must come from a build without photographs.
- Edited content reaches search titles only after `node scripts/pull-content.mjs` and a build. After editing `content/`, run `node scripts/build-seed.mjs`.
- Every public text needs a Dutch version in `content/nl.json`. A unit test names the missing ones.
- Before a hosted demo: the checks in ADR-010.

## Checkpoint history
| Date | Phase | Completed scope IDs | Tests | Open blockers | Next |
|---|---|---|---|---|---|
| 25 Dec 2026 | 0 | None; planning only | Not applicable | Assets, local database image | Owner review |
| 25 Dec 2026 | 1 | P01, P02 in progress | 34 unit, 57 browser passed | Photographs, sign-off | Close visual gate |
| 25 Dec 2026 | 2 | P01, P02 in progress | 36 unit, 180 browser passed | Photographs, sign-off | Owner review, then Phase 3 |
| 25 Dec 2026 | 3 | P10, P24 in progress | 41 unit, 212 browser, 89 database, 9 connected | Image rights, sign-off | Security review, then Phase 4 |
| 25 Dec 2026 | 4 | P03, P11, P24 in progress | 45 unit, 252 browser, 116 database, 17 connected | Image rights, sign-off | Owner review, then Phase 5 |
| 25 Dec 2026 | 5 | P02, P09 in progress | 56 unit, 284 browser, 130 database, 22 connected | Image rights | Phase 6 |
| 25 Dec 2026 | 6 | P04–P08 in progress | 62 unit, 316 browser, 162 database, 31 connected | Image rights | Phase 7 |
| 26 Dec 2026 | 7 | P12, P13 in progress | 69 unit, 324 browser, 189 database, 40 connected | Image rights | Phase 8 |
| 26 Dec 2026 | 8 | P14, P15 in progress | 73 unit, 356 browser, 205 database, 46 connected | Image rights | Phase 9 |
| 26 Dec 2026 | 9 | P16, P17 in progress | 75 unit, 372 browser, 221 database, 50 connected | Image rights | Phase 10 |
| 26 Dec 2026 | 10 | P18–P20 in progress | 75 unit, 388 browser, 250 database, 56 connected | Image rights | Phase 11 |
| 26 Dec 2026 | 11 | P21, P22, P26 in progress | 83 unit, 424 browser, 267 database, 60 connected | Image rights, Dutch reviewer | Phase 12 |
| 26 Dec 2026 | 12 | P23 in progress | 87 unit, 432 browser, 277 database, 62 connected | Image rights, Dutch reviewer | Phase 13 |
| 26 Dec 2026 | 13 | P24, P27 local pass | 90 unit, 485 browser, 283 database, 63 connected, 944 in other browsers | Image rights, Dutch reviewer | Phase 14 |
| 26 Dec 2026 | 14 | P25 in progress | 90 unit, 496 browser, 283 database, 63 connected | Image rights, Pages setting | Publish, then check the address |
