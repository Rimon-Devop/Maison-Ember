# 03 — Original sample content & seed plan
All copy and data below are editable fictional portfolio fixtures, not a claim about an actual business. Owner can adjust voice before visual gate. Agency attribution: "Independent concept by Sikder Creative Agency" (never Raymond Studio). No fake rating/testimonial/award, physical address or real contact. Sample restaurant names/locations need explicit fictional labels; no real Google Business profile or structured data that implies real venue.

## Brand copy
Tagline: Where fire meets finesse.
Home hero subline: Seasonal ingredients, open-fire cooking and an unhurried evening at the table.
About: At Maison Ember, the hearth is the starting point. A changing menu brings produce, seafood and carefully prepared cuts together with smoke, heat and patient craftsmanship. Every plate is built around the ingredient, not the spectacle.
Experience: From the first ember to the final course, our approach is simple: cook with care, serve with warmth and give the evening room to unfold.
Menu intro: A seasonal selection shaped by the fire. Choose individual plates or explore the tasting menu.
Private dining: Gather around one table. Celebrate a milestone, host a quiet business dinner or plan an evening for a group. Send us your preferred date and details; an inquiry is not a confirmed booking.
Reservation microcopy: Select your restaurant, party and date. Available times reflect the current demo inventory. A confirmed booking will include a reference and management link.
Footer: Maison Ember is a fictional hospitality concept. The booking, ordering and operational features are demonstration systems; no real dining reservations or payments.
Empty/failure: "No tables match this date and party size. Try a different time or join the waitlist." "Availability is temporarily unavailable. Try again before continuing." "Your inquiry was recorded in the demo. No restaurant has been contacted." "Your payment is a sandbox simulation; no money was charged."
Use actual API states; don't show confirmation when only pending; avoid faux luxury prose overload.

## Menu seed (London GBP minor units, sample prices, not nutrition or safety guarantees)
EUR sample pricing for Paris/Amsterdam must be separately configured (e.g., 1800/1900 for 18/19 EUR) not auto currency conversion. Allergens are fictional ingredient metadata; explicitly say ask staff, cross-contact not guaranteed. Never advise that a dish is medically safe. Verify all seed allergens against recipes, do not silently infer unknown allergens as safe. Example tags vegetarian/vegan conditional on ingredients. No claim of halal/gluten-free certification. Quantities/recipes synthetic; actual menu and allergen policy would need restaurant verification.
| Code | Category | Name | Description | GBP minor | Tags | Sample allergens |
|---|---|---|---|---:|---|---|
| S01 | To begin | Ember-roasted beetroot | Goat cheese, walnut, garden herbs | 1600 | vegetarian | milk, nuts |
| S02 | To begin | Hearth bread | Cultured butter, smoked sea salt | 800 | vegetarian | wheat, milk |
| S03 | To begin | Seared scallops | Cauliflower, browned butter, chive | 2100 | pescatarian | molluscs, milk |
| S04 | To begin | Charred leeks | Hazelnut, preserved lemon, herb oil | 1400 | vegan | nuts |
| F01 | From the fire | Wood-fired sea bass | Seasonal greens, preserved lemon | 3400 | pescatarian | fish |
| F02 | From the fire | Dry-aged beef ribeye | Mushroom jus, ember potato | 4800 | — | celery, milk (jus/side recipe) |
| F03 | From the fire | Fire-roasted chicken | Thyme, roasted garlic, pan jus | 2900 | — | celery |
| F04 | From the fire | Charred aubergine | Tahini, chickpeas, pomegranate | 2300 | vegan | sesame |
| F05 | From the fire | Wild mushroom risotto | Aged cheese, mushroom stock | 2600 | vegetarian | milk, celery |
| V01 | Sides | Ember potatoes | Rosemary, sea salt | 850 | vegan | verify oil |
| V02 | Sides | Charred greens | Lemon, toasted almonds | 900 | vegan | nuts |
| V03 | Sides | Roast carrots | Thyme, yoghurt, dukkah | 1000 | vegetarian | milk, sesame, nuts |
| D01 | Sweet | Dark chocolate crémeux | Smoked caramel, hazelnut | 1400 | vegetarian | milk, egg, nuts |
| D02 | Sweet | Roasted pear | Vanilla, almond crumble | 1200 | vegetarian | wheat, milk, nuts |
| D03 | Sweet | Seasonal sorbet | Orchard fruit | 850 | vegan | verify cross-contact |
| T01 | Tasting | The Hearth Experience | Five seasonal courses, advance booking | 8500 | ask about adaptations | varies; staff confirmation |
| B01 | Drinks | House botanical spritz | Citrus, rosemary, sparkling water | 800 | non-alcoholic | verify |
| B02 | Drinks | Seasonal pressed juice | Apple and ginger | 650 | non-alcoholic | verify |
| B03 | Drinks | Filter coffee | Single-origin roast | 450 | vegan as served | none declared; verify |
Use at least 5 ingredients with base units & recipe mappings for stock-tracked dishes (e.g. F02 beef 0.25kg, potato 0.15kg, mushroom 0.05kg; F01 sea bass 0.20kg, greens 0.08kg, lemon 0.02kg; F04 aubergine 0.30kg, tahini 0.025kg, chickpeas 0.08kg; S01 beetroot 0.15kg, cheese 0.04kg, walnut 0.02kg; S02 flour 0.12kg, butter 0.04kg). Configure all sellable tracked items before inventory QA. Tasting courses can use explicit composed recipe or not sell through POS until configured; UI explains.
Modifier examples: side upgrade £2.00; no added garnish £0; do not promise allergen removal. Availability changes in branch admin. Promo demo EMBER10 eligibility sample 10% off selected pickup items, max usage, one promo/order; not actual offer. Gift voucher sample GBP 50/EUR 50, masked random code, expiry 12 demo months, simulated only. No real card entry. Sample tax 0% or explicit illustrative 10% configured demo; not actual tax/legal guidance.

## Private events
1. The Hearth Table: up to 10 guests, private room inquiry, seasonal shared menu.
2. After Hours: exclusive dining inquiry, availability reviewed by manager; no guaranteed full venue.
3. Celebration Menu: birthday/anniversary inquiry, special dietary needs review.
Workflow stage: New → Reviewing → Quoted (optional sample, not binding) → Accepted/Declined → Archived; accepted inquiry requires separate reservation allocation if booked.

## Translation
EN default. NL proposal second language for international showcase; owner can approve another language. Use message keys, ICU/date/number locale formatting, lang attribute, fallback EN clearly on missing translations. Translate nav/forms/status/errors/policies, not just homepage. Example seed:
| Key | EN | NL (draft, review) |
|---|---|---|
| nav.menu | Menu | Menu |
| nav.experience | Dining experience | Dinerervaring |
| nav.reserve | Reserve a table | Reserveer een tafel |
| nav.locations | Locations | Locaties |
| reservation.guests | Guests | Gasten |
| reservation.date | Date | Datum |
| reservation.time | Time | Tijd |
| common.cancel | Cancel | Annuleren |
| common.confirm | Confirm | Bevestigen |
| status.confirmed | Confirmed | Bevestigd |
| status.pending | Pending | In behandeling |
Do not label draft as professional translation. Review NL content with language reviewer before public launch; until then explicit draft/fallback. Locale not tied to currency. Currency in DB from branch; format Intl with actual ISO code. Text with long translation and RTL readiness as extension; no RTL support claim until tested. Static SEO localized pages metadata/rebuild decision; no fake hreflang.
