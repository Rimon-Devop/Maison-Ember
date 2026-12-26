# Security review, 26 December 2026
A review by the people who built this, with tests that anyone can run. It is not an outside audit, not a certification, and it covers the local system only. Reference: OWASP ASVS 5.0.

**No critical or high finding is known.** Hosted checks are listed at the end and must pass before a hosted backend opens.

## Controls and proof
| Control | How it works | Proof in `tests/integration` unless named |
|---|---|---|
| SEC01 Sign-in | Supabase Auth. Owners and managers need a second step. A sign-out, ban or password change ends access on the next request | `auth`, `invitations` |
| SEC02 Roles and places | Each function asks the membership tables for the right at that restaurant | `access`, and "who may do what" in each module |
| SEC03 Database rights | Browsers reach one schema with listed views and functions. Tables have row rules and no grants | `catalogue`, `access` |
| SEC04 Secrets | Only the publishable key is in the build. The build is searched on every run | `scripts/test-backend-ui.mjs`; gitleaks on the full history and on the build |
| SEC05 Input | Types, limits and allowed fields are checked in the database | `hostile`: over 3,000 bad requests, as a visitor and as an owner |
| SEC06 Scripts | No HTML from people is rendered. Each page allows only its own scripts | `content`; "the script policy" in `tests/e2e` |
| SEC07 Other sites | No cookies are used. The token stays in the site's own storage | `hostile` |
| SEC08 Abuse | Limits for each address and account, kept in the database, with a waiting time | `auth`, `demo`, `guest-tokens`, `money` |
| SEC09 Private links | Random, stored only as a keyed hash, for one booking or order, with an end date | `guest-tokens`, `bookings`, `orders` |
| SEC10 One result | Locks, unique keys and an overlap rule. Tested with real simultaneous connections | `bookings`, `stock`, `money`, `till` |
| SEC11 Payments | Simulated only. No card field and no provider exists. Late, repeated and failed answers are handled | `money` |
| SEC12 Messages | Written to a table only. There is no mail or SMS service and no key for one | `messages` |
| SEC13 Photographs | JPEG only, checked by its content, and an owner approves each one | `content` |
| SEC14 Privacy | Contact details are masked by role and erased on a schedule | `bookings`, `orders`, `invitations` |
| SEC15 Spreadsheet files | Cells that could run as a formula are made plain | `reports` |
| SEC16 Records | Who did what is stored. Nobody can change or delete a record | `access` |
| SEC17 Demos | Each visitor has a private copy with limits and an end time | `demo` |
| SEC18 Packages | Exact versions, `npm audit`, fixed CI actions with read-only rights | `.github/workflows/ci.yml` |
| SEC19 Headers | Script rules are in each page. The other headers depend on the host | **Partly.** See below |
| SEC20 Recovery | A backup is restored into an empty database and compared | `npm run test:restore` |
| SEC21 Live updates | Screens ask again every few seconds. No live channel exists, so none can leak | ADR-015 |
| SEC22 Limits | Lists have pages, periods have a maximum, errors never show internals | `hostile`, `access`, `reports` |

## ASVS chapters
| Chapter | Applies | Where |
|---|---|---|
| V1 Encoding, V2 Validation and business logic | Yes | SEC05, SEC06, SEC10, SEC15 |
| V3 Web frontend, V4 API | Yes | SEC06, SEC07, SEC19, SEC22 |
| V5 Files | Yes | SEC13 |
| V6 Authentication, V7 Sessions, V8 Authorization | Yes | SEC01, SEC02, SEC03, SEC17 |
| V9 Tokens, V11 Cryptography | Yes | SEC01, SEC09 |
| V10 OAuth | No sign-in with other services | - |
| V12 Secure communication, V13 Configuration | At the host | SEC04, SEC19 |
| V14 Data protection | Yes | SEC14 |
| V15 Secure coding, V16 Logging and errors | Yes | SEC16, SEC18, SEC22 |
| V17 WebRTC | Not used | - |

## Open points
| Point | Weight | What to do |
|---|---|---|
| GitHub Pages cannot send a header against framing | Medium for staff pages with a backend, low without one | Host the connected site where headers can be set (ADR-006) |
| Limits for each address trust a header that the hosted gateway must set | Unknown until hosted | Test on the hosted project before opening it (ADR-010) |
| The session token is in browser storage, so a script flaw could read it | Low: scripts from others are blocked | Keep the script rules |
| Style attributes are allowed in the page policy | Low | Accepted |
| No outside penetration test | - | Needed before a real restaurant uses this |

## Before a hosted backend opens
Address header, scheduled cleanup, sign-in limits, exact redirect addresses, headers of the real host, and two demos that try to reach each other.
