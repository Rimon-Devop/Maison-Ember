# Requirements traceability
Updated: 26 Dec 2026, Phase 14. "Local pass" means that it works and is tested on a local backend. Nothing is hosted, so nothing is marked as passed. Status values: planned, in progress, local pass, passed, blocked.
"Limitations" records known constraints now, so they are not discovered at release.

## Features
| ID | Feature | Phase | Routes / module | Tests | Status | Evidence | Limitations |
|---|---|---|---|---|---|---|---|
| P01 | Brand & content | 1-2 | `/`, `/experience/`, `/gallery/`, `/contact/`, `/policies/`; brand | Q01 Q02 Q38 Q39 | In progress | [Phase 1](reports/PHASE-01.md), [Phase 2](reports/PHASE-02.md) | Photograph rights unconfirmed; wordmark awaits approval |
| P02 | Menus | 2, 5 | `/menu/`, `/qr-menu/`, `/admin/menu/`; menus | Q03 Q14 Q18 | Local pass | [Phase 1](reports/PHASE-01.md), [Phase 2](reports/PHASE-02.md), [Phase 5](reports/PHASE-05.md) | Allergen data is sample only |
| P03 | Locations | 4 | `/locations/`, `/location/?slug=`, `/admin/locations/`; locations | Q04 Q10 Q16 | Local pass | [Phase 4](reports/PHASE-04.md) | Fictional cities, no addresses. Closures and tables: [Phase 6](reports/PHASE-06.md) |
| P04 | Reservations | 6 | `/reservations/`; reservations | Q05 Q06 Q07 Q08 Q10 | Local pass | [Phase 6](reports/PHASE-06.md) | Tested on real Postgres. Deposits: Phase 10 |
| P05 | Manage bookings | 6 | `/manage-booking/`, `/admin/reservations/` | Q09 Q17 | Local pass | [Phase 6](reports/PHASE-06.md) | No online change within 24h |
| P06 | Table floor plan | 6 | `/admin/floor/` | Q08 Q38 | Local pass | [Phase 6](reports/PHASE-06.md) | The list holds everything the plan shows |
| P07 | Waitlist | 6 | `/reservations/`, `/admin/waitlist/` | Q12 | Local pass | [Phase 6](reports/PHASE-06.md) | Offers shown on the private page, not sent |
| P08 | Events | 6 | `/private-dining/`, `/admin/events/` | Q13 | Local pass | [Phase 6](reports/PHASE-06.md) | An inquiry never books |
| P09 | CMS | 5 | `/admin/cms/`; cms | Q14 Q33 | Local pass | [Phase 5](reports/PHASE-05.md) | Metadata needs rebuild |
| P10 | Auth | 3-4 | `/account/*`, `/auth/callback/`, `/admin/access/`; auth | Q15 Q16 Q17 | Local pass | [Phase 3](reports/PHASE-03.md) | Hosted signup email needs mail provider |
| P11 | Central admin | 4-5 | `/admin/*`; dashboard | Q04 Q15 Q16 | Local pass | [Phase 4](reports/PHASE-04.md), [Phase 5](reports/PHASE-05.md) | Core only; other modules follow |
| P12 | Guest portal | 7 | `/account/`; guest | Q17 Q19 | Local pass | [Phase 7](reports/PHASE-07.md) | Email accounts tested locally only. Vouchers: Phase 10 |
| P13 | Online ordering | 7 | `/order/`, `/order/status/`; orders | Q18 Q19 | Local pass | [Phase 7](reports/PHASE-07.md), [10](reports/PHASE-10.md) | Payment is simulated |
| P14 | POS | 8 | `/admin/pos/`; till | Q20 Q22 | Local pass | [Phase 8](reports/PHASE-08.md) | Simulated payments. Not a fiscal device. Discounts: [Phase 10](reports/PHASE-10.md) |
| P15 | KDS | 8 | `/admin/kitchen/`; kitchen | Q21 | Local pass | [Phase 8](reports/PHASE-08.md) | Asks every five seconds, no push |
| P16 | Inventory | 9 | `/admin/inventory/`; inventory | Q23 Q24 Q25 | Local pass | [Phase 9](reports/PHASE-09.md) | Choices take no stock of their own |
| P17 | Suppliers | 9 | `/admin/suppliers/` | Q26 | Local pass | [Phase 9](reports/PHASE-09.md) | A record only, no vendor integration |
| P18 | Deposits | 10 | `/reservations/`, `/admin/payments/`; payments | Q11 Q29 | Local pass | [Phase 10](reports/PHASE-10.md) | Simulator only |
| P19 | Gift vouchers | 10 | `/admin/offers/`, `/account/` | Q27 | Local pass | [Phase 10](reports/PHASE-10.md) | No real value |
| P20 | Promotions | 10 | `/admin/offers/`, `/order/` | Q28 | Local pass | [Phase 10](reports/PHASE-10.md) | No stacking |
| P21 | Notifications | 11 | `/admin/notifications/`; worker | Q30 | Local pass | [Phase 11](reports/PHASE-11.md) | Capture only |
| P22 | Multilingual | 11 | all public and guest routes; locale | Q31 | In progress | [Phase 11](reports/PHASE-11.md) | Dutch is an unreviewed draft |
| P23 | Analytics | 12 | `/admin/analytics/`; reports | Q32 | Local pass | [Phase 12](reports/PHASE-12.md) | Currencies kept separate |
| P24 | Security/platform | 3-13 | database, functions, all routes | SEC01-22 Q16 Q34 Q35 Q37 | Local pass | [Phase 3](reports/PHASE-03.md), [Phase 4](reports/PHASE-04.md), [Phase 6](reports/PHASE-06.md), [Phase 13](reports/PHASE-13.md) | - |
| P25 | Portfolio | 14 | README, case study, `/demo/` | Q40 Q41 Q42 | In progress | [Phase 14](reports/PHASE-14.md) | Deployment needs approval |
| P26 | Automation demo | 11 | optional n8n export | Q30 | Local pass | [Phase 11](reports/PHASE-11.md) | Run once in n8n 1.123. Sample data only |
| P27 | Operational reliability | all | cross-cutting | Q01-42 as applicable, Q36 Q37 | Local pass | [Phase 13](reports/PHASE-13.md) | - |

## Acceptance gates
| ID | Gate | Phase | Status | Evidence |
|---|---|---|---|---|
| Q01 | Public responsive routes | 1, 2 | Local pass | [Phase 1](reports/PHASE-01.md), [Phase 2](reports/PHASE-02.md) |
| Q02 | Assets and gallery | 1, 2 | In progress | [Phase 1](reports/PHASE-01.md), [Phase 2](reports/PHASE-02.md) |
| Q03 | Menu filter, QR, print | 2, 5 | Local pass | [Phase 2](reports/PHASE-02.md), [Phase 5](reports/PHASE-05.md) |
| Q04 | Location creation | 4 | Local pass | [Phase 4](reports/PHASE-04.md), [Phase 5](reports/PHASE-05.md) |
| Q05 | Valid booking | 6 | Local pass | [Phase 6](reports/PHASE-06.md) |
| Q06 | Invalid booking | 6 | Local pass | [Phase 6](reports/PHASE-06.md) |
| Q07 | Concurrent last table | 6 | Local pass | [Phase 6](reports/PHASE-06.md) |
| Q08 | Allocation, group, block race | 6 | Local pass | [Phase 6](reports/PHASE-06.md) |
| Q09 | Cancel and reschedule | 6 | Local pass | [Phase 6](reports/PHASE-06.md) |
| Q10 | Timezones and DST | 6 | Local pass | [Phase 6](reports/PHASE-06.md) |
| Q11 | Deposit hold | 10 | Local pass | [Phase 10](reports/PHASE-10.md) |
| Q12 | Waitlist | 6 | Local pass | [Phase 6](reports/PHASE-06.md) |
| Q13 | Events and contact | 6 | Local pass | [Phase 6](reports/PHASE-06.md) |
| Q14 | Menu CMS | 5 | Local pass | [Phase 5](reports/PHASE-05.md) |
| Q15 | Role authorization | 3, 4 | Local pass | [Phase 3](reports/PHASE-03.md), [Phase 4](reports/PHASE-04.md) |
| Q16 | RLS and forged IDs | 3, 4 | Local pass | [Phase 3](reports/PHASE-03.md), [Phase 4](reports/PHASE-04.md) |
| Q17 | Guest token | 3, 6, 7 | Local pass | [Phase 3](reports/PHASE-03.md), [Phase 6](reports/PHASE-06.md), [Phase 7](reports/PHASE-07.md) |
| Q18 | Cart quote | 7 | Local pass | [Phase 7](reports/PHASE-07.md). Promotions: Phase 10 |
| Q19 | Online order | 7 | Local pass | [Phase 7](reports/PHASE-07.md) |
| Q20 | POS order | 8 | Local pass | [Phase 8](reports/PHASE-08.md) |
| Q21 | Kitchen display | 8 | Local pass | [Phase 8](reports/PHASE-08.md) |
| Q22 | Split tender | 8, 10 | Local pass | [Phase 8](reports/PHASE-08.md), [10](reports/PHASE-10.md) |
| Q23 | Inventory ledger | 9 | Local pass | [Phase 9](reports/PHASE-09.md) |
| Q24 | Concurrent stock | 9 | Local pass | [Phase 9](reports/PHASE-09.md) |
| Q25 | Cancel, void, waste | 9 | Local pass | [Phase 9](reports/PHASE-09.md) |
| Q26 | Suppliers and receiving | 9 | Local pass | [Phase 9](reports/PHASE-09.md) |
| Q27 | Voucher redemption | 10 | Local pass | [Phase 10](reports/PHASE-10.md) |
| Q28 | Promotions | 10 | Local pass | [Phase 10](reports/PHASE-10.md) |
| Q29 | Sandbox payments | 10 | Local pass | [Phase 10](reports/PHASE-10.md) |
| Q30 | Notifications | 11 | Local pass | [Phase 11](reports/PHASE-11.md) |
| Q31 | Language | 11 | Local pass | [Phase 11](reports/PHASE-11.md) |
| Q32 | Analytics | 12 | Local pass | [Phase 12](reports/PHASE-12.md) |
| Q33 | Roles and uploads | 5 | Local pass | [Phase 5](reports/PHASE-05.md) |
| Q34 | Abuse, secrets, security | 3-13 | Local pass | [Phase 3](reports/PHASE-03.md), [Phase 6](reports/PHASE-06.md), [Phase 13](reports/PHASE-13.md) |
| Q35 | Demo isolation | 4, 13 | Local pass | [Phase 3](reports/PHASE-03.md), [Phase 4](reports/PHASE-04.md), [Phase 13](reports/PHASE-13.md) |
| Q36 | Backend paused or offline | 4, 13 | Local pass | [Phase 4](reports/PHASE-04.md), [Phase 13](reports/PHASE-13.md) |
| Q37 | Migration and restore | 3, 13 | Local pass | [Phase 3](reports/PHASE-03.md), [Phase 13](reports/PHASE-13.md) |
| Q38 | Accessibility | 1-13 | Local pass | [Phase 1](reports/PHASE-01.md), [Phase 2](reports/PHASE-02.md), [Phase 3](reports/PHASE-03.md), [Phase 13](reports/PHASE-13.md) |
| Q39 | Performance and SEO | 2, 13 | Local pass | [Phase 2](reports/PHASE-02.md), [Phase 13](reports/PHASE-13.md) |
| Q40 | Hosting and build | 2, 3, 14 | In progress | [Phase 2](reports/PHASE-02.md), [Phase 3](reports/PHASE-03.md), [Phase 14](reports/PHASE-14.md) |
| Q41 | End-to-end evidence | 13, 14 | Local pass | [Phase 13](reports/PHASE-13.md) |
| Q42 | Release regression | 13, 14 | In progress | [Phase 14](reports/PHASE-14.md) |

## Security controls
All controls were tested again in Phase 13.

| ID | Control | First tested | Status | Evidence |
|---|---|---|---|---|
| SEC01 | Authentication | 3 | Local pass | [Phase 3](reports/PHASE-03.md), [Review](SECURITY-REVIEW.md) |
| SEC02 | Role and scope enforcement | 3-4 | Local pass | [Phase 3](reports/PHASE-03.md), [Review](SECURITY-REVIEW.md) |
| SEC03 | RLS and grants | 3 | Local pass | [Phase 3](reports/PHASE-03.md), [Review](SECURITY-REVIEW.md) |
| SEC04 | Secret handling | 3 | Local pass | [Phase 3](reports/PHASE-03.md), [Review](SECURITY-REVIEW.md) |
| SEC05 | Input validation | 3 | Local pass | [Phase 3](reports/PHASE-03.md), [Review](SECURITY-REVIEW.md) |
| SEC06 | XSS and CSP | 2, 5 | Local pass | [Phase 2](reports/PHASE-02.md), [Phase 3](reports/PHASE-03.md), [Phase 5](reports/PHASE-05.md), [Review](SECURITY-REVIEW.md) |
| SEC07 | CORS and CSRF | 3 | Local pass | [Phase 3](reports/PHASE-03.md), [Review](SECURITY-REVIEW.md) |
| SEC08 | Rate limits | 3 | Local pass | [Phase 3](reports/PHASE-03.md), [Review](SECURITY-REVIEW.md) |
| SEC09 | Guest tokens | 3, 6 | Local pass | [Phase 3](reports/PHASE-03.md), [Review](SECURITY-REVIEW.md) |
| SEC10 | Transactional integrity | 6, 9, 10 | Local pass | [Review](SECURITY-REVIEW.md) |
| SEC11 | Sandbox payments | 10 | Local pass | [Review](SECURITY-REVIEW.md) |
| SEC12 | Capture-only outbox | 11 | Local pass | [Review](SECURITY-REVIEW.md) |
| SEC13 | Media upload | 5 | Local pass | [Phase 5](reports/PHASE-05.md) |
| SEC14 | Privacy and retention | 3, 6 | Local pass | [Phase 3](reports/PHASE-03.md), [Review](SECURITY-REVIEW.md) |
| SEC15 | CSV export | 12 | Local pass | [Phase 12](reports/PHASE-12.md) |
| SEC16 | Audit | 3, 4 | Local pass | [Phase 3](reports/PHASE-03.md), [Review](SECURITY-REVIEW.md) |
| SEC17 | Demo session isolation | 3-4 | Local pass | [Phase 3](reports/PHASE-03.md), [Review](SECURITY-REVIEW.md) |
| SEC18 | Dependencies and CI | 1, 3 | Local pass | [Phase 1](reports/PHASE-01.md), [Phase 3](reports/PHASE-03.md), [Review](SECURITY-REVIEW.md) |
| SEC19 | Headers and cache | 3, 14 | In progress | [Review](SECURITY-REVIEW.md) |
| SEC20 | Recovery | 3, 13 | Local pass | [Review](SECURITY-REVIEW.md) |
| SEC21 | Realtime scope | 8 | Local pass | [Review](SECURITY-REVIEW.md) |
| SEC22 | API resource limits | 3 | Local pass | [Phase 3](reports/PHASE-03.md), [Review](SECURITY-REVIEW.md) |
