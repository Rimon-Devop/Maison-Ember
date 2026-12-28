# ADR-005: Design direction, routes and assets
Status: **accepted by the owner, 25 Dec 2026**. Visual sign-off of the built screens is the Phase 1 gate. These are layout studies, not screenshots of working software.

- [Home](layouts/home.png), [Menu](layouts/menu.png), [Reservations](layouts/reserve.png), [Staff overview](layouts/admin.png). Each shows 1440px desktop and 390px mobile.

## Idea: the pass
In a kitchen, the pass is the counter where fire meets service. One brass line runs through the public site as that counter. Photographs stand on it, dish names sit beneath it, and on the home page the booking controls are placed directly on it. Guests can start a booking in the first screen instead of clicking a decorative button.

The approved charcoal, ivory, serif and rust palette is a common restaurant look, so distinction comes from strict rules:
- **Charcoal is the room.** It carries atmosphere and photography.
- **Ivory is paper.** It appears only where guests read or write: menu, booking, policies, private-dining details.
- **Ember means one thing:** the main action on guest pages, and "now" in staff tools. Never decoration.
- **Brass is the line only,** plus small labels on charcoal. Never text on ivory.
- Unequal photograph heights share one baseline. No rows of identical cards.
- Sentence case throughout. No badges, statistics, decorative icons, or labels above headings.

Locations are set as large city names, with the photograph following the selected city. The menu is a real text list; one featured dish photo changes with the section being read.

## Staff tools
Light, dense and plain. "Tonight" opens on a table timeline drawn from the same occupancy records that prevent double booking, including turnover and blocks. Floor plan and list are equal alternatives. Status always has text or pattern as well as colour. Phones get an arrivals list.

## Type
**Replaced on 28 Dec 2026 by [ADR-022](ADR-022-typeface.md).** The first choice was:

Cormorant Garamond for display at 25px and above, weight 500–600, because its thin strokes weaken at small sizes. Manrope for everything else, 16px minimum on public pages. Both are under the SIL Open Font License 1.1 (licence files checked in the Google Fonts repository). Phase 1 self-hosts subset WOFF2 files with licences.

## Contrast, calculated with the WCAG formula
| Pair | Ratio | Rule |
|---|---|---|
| Ivory on charcoal | 14.88 | Any text |
| Bone on ember | 5.94 | Buttons |
| Brass on charcoal | 6.71 | Small labels and line |
| Stone on ivory | 4.64 | Secondary text; no lighter |
| Brass on ivory | 2.22 | **Never text or meaningful controls** |
| Ember on charcoal | 2.86 | **Never text.** Buttons rely on their bone label |
| Stone on charcoal | 3.21 | Large text only; use #B9B1A2 for body |
| Hairline on white | 1.39 | Dividers only; inputs use stone borders |

## Motion
One opening sequence on Home: the brass line draws across and the hero photo settles, under 600ms. City and dish photos crossfade when selected. Reduced motion removes all of it. No GSAP, scroll effects or hero video in the first release.

## Routes
- **Public:** `/`, `/menu/`, `/experience/`, `/gallery/`, `/locations/`, `/location/?slug=`, `/private-dining/`, `/contact/`, `/policies/`, `/qr-menu/?slug=`, `/demo/`
- **Guest actions:** `/reservations/`, `/manage-booking/`, `/order/`, `/order/status/`, `/account/`, `/login/`, `/auth/callback/`, `/auth/reset/`
- **Admin:** `/admin/` plus locations, reservations, floor, waitlist, events, orders, menu, cms, inventory, suppliers, guests, vouchers, promotions, payments, notifications, analytics, staff, settings, audit
- **Staff:** `/staff/pos/`, `/staff/kitchen/`

- **Phase 2 change:** menus, location details and QR cards are built as pages (`/menu/paris/`, `/location/paris/`, `/qr-menu/paris/`), so the right content shows before scripts load. `/location/?slug=` still works. Phase 4 must decide how branches added later get their menu page.

Private routes are `noindex`. Hiding a route is never treated as security.

## Assets still missing
Every item in the register is missing; no file, right or approval exists.

| Priority | Items |
|---|---|
| Needed for the Phase 1 gate | A01, A02 hero; A03 hearth; A05 private room; A08 beetroot; A09 sea bass; A12 chocolate; A21 wordmark; A22 fonts |
| Needed for Phase 2 | A10 ribeye, A11 aubergine, A15 Paris, A16 Amsterdam |
| Recommended | A04 table detail (used in the booking study), A06, A07, A13, A14, A17, A18 |
| Optional | A19, A20 |

I can create A21 and prepare A22 in Phase 1. The photographs need an owner decision.

**Recommendation:** licensed photography from one photographer or one tightly matched series per setting. A01, A02, A05 and A18 must look like the same room, which is hard to source from mixed stock. The alternative is reviewed generated imagery captioned "Concept imagery". It is easier to keep consistent, but carries more risk of looking artificial. Each file needs a completed register row before use.
