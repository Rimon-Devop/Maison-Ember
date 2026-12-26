# Phase 11 report: 26 December 2026
## Scope and status
Goal: messages to guests, a Dutch draft of the public site, and an optional automation example.
**Build and tests: PASS, locally.** Nothing is deployed and no hosted project exists. Work continues with Phase 12.

## What works now
| Area | Works locally |
|---|---|
| Messages | Confirmations, changes, cancellations, orders, refunds, waitlist offers and inquiries are written and kept |
| Reminders | One, 24 hours before a visit. It moves with the booking and is dropped after a cancellation |
| Daily summary | For managers, at 8:00 on the restaurant's own clock |
| Failures | Tried again after about 1, 5 and 25 minutes, then left for staff to try again |
| Staff page | Every message, its text and what happened to it. In a demo, visitors can switch the failure on |
| Dutch | The whole public site, the booking and order pages and the messages, marked as an unchecked draft |
| n8n example | An importable workflow with invented data. The site does not use it |

No email or SMS is sent, and there is no mail service or key for one. Decisions: [ADR-018](../adr/ADR-018-messages-to-guests.md) and [ADR-019](../adr/ADR-019-dutch-draft.md). Contracts: [API](../API.md). Automation: [guide](../../automation/README.md).

## Tests
| Check | Command | Result |
|---|---|---|
| Format, lint, types, unit, build, browser | `npm run check` | Exit 0: 83 unit, 424 browser |
| Real database | `npm run test:db` | 267 passed, all migrations applied to an empty database |
| Connected site in a browser | `npm run test:e2e:backend` | 60 passed |
| Privileged keys in the built files | same command | None |
| Known vulnerabilities | `npm audit` | 0 |
| n8n example | Imported and run by hand in n8n 1.123.112 | 3 messages written, 3 skipped |

No test was skipped.

**Do the tests notice faults?** Twelve rules were removed on purpose, one at a time. Tests caught ten at once and the other two after I improved the tests. All twelve are caught now.

### Covered
- Two jobs at the same moment handle each message once.
- A newer message replaces an older one that was not written yet.
- The summary keeps its hour when the clocks change.
- Only owners and managers read messages, and only of their own restaurants. Addresses are masked.
- A test finds public text without a Dutch version, and another looks for English left on Dutch pages.
- axe and page width at 320, 390, 768, 1024, 1440 and 1920px, also in Dutch.

### Not tested
A real mail service, a hosted project, Firefox, Safari, screen readers, load. **No Dutch speaker has checked the translation.**

Screenshots: [docs/evidence/phase-11](../evidence/phase-11). They show no photographs.

## Good to know
- Staff pages are in English only.
- Text that staff write themselves, such as a new dish, stays in the language they wrote it in.
- Dutch pages have no addresses of their own, so search engines see the English site.

No critical or high security finding is known.

## Still needed from the owner
- Somebody who speaks Dutch to check the draft. Until then it keeps its notice.
- Confirm that Muse's terms allow public use of the images.
