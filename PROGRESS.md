# Progress: update after each working session
Project: Maison Ember, by Sikder Creative Agency
State: **Phase 4 restaurants and owner administration built and tested locally.** Nothing is hosted or deployed.
Current gate: owner review of Phase 4. The visual gates of Phases 1 and 2 stay open until image rights and the design are confirmed.
Branch: `claude/wonderful-newton-db0flv` (check `git log` for the latest commit). No `main` branch exists yet.
Approved phases: 0, 1, 2, 3 and 4.
Architecture ADRs: 001–010 accepted; 011 proposed.
Asset register: A21 and A22 made, awaiting approval; 18 photographs reviewed, rights to publish not confirmed.

## Latest session, 25 Dec 2026
- Changes: restaurant settings, hours, publishing, archiving, invitations, second sign-in step, staff pages, live public restaurant pages.
- Tests: 45 unit, 252 browser, 116 database, 17 connected browser. See `docs/reports/PHASE-04.md`.
- Start locally: `npm run db:start`, then `npm run test:db` and `npm run test:e2e:backend`. Both reset the local database.
- In the cloud container: start Docker first, and set `CHROMIUM_PATH=/opt/pw-browsers/chromium`.
- Photographs: `public/photos/` is ignored by Git. To rebuild it, run `node scripts/optimize-photos.mjs <folder with the originals>` and build with `NEXT_PUBLIC_PHOTOS=on`. After rights are confirmed: remove the ignore line, commit the files, turn them on by default and update the register.
- Screenshots for this public repository must come from a build without photographs.
- Before Phase 5: owner review. Before a hosted demo: the checks in ADR-010.

## Checkpoint history
| Date | Phase | Completed scope IDs | Tests | Open blockers | Next |
|---|---|---|---|---|---|
| 25 Dec 2026 | 0 | None; planning only | Not applicable | Assets, local database image | Owner review |
| 25 Dec 2026 | 1 | P01, P02 in progress | 34 unit, 57 browser passed | Photographs, sign-off | Close visual gate |
| 25 Dec 2026 | 2 | P01, P02 in progress | 36 unit, 180 browser passed | Photographs, sign-off | Owner review, then Phase 3 |
| 25 Dec 2026 | 3 | P10, P24 in progress | 41 unit, 212 browser, 89 database, 9 connected | Image rights, sign-off | Security review, then Phase 4 |
| 25 Dec 2026 | 4 | P03, P11, P24 in progress | 45 unit, 252 browser, 116 database, 17 connected | Image rights, sign-off | Owner review, then Phase 5 |
