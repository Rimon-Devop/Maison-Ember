# ADR-009: Language, CMS and SEO
Status: **accepted by the owner, 25 Dec 2026**.

- **Languages:** English first, Dutch second as a draft. Interface text uses typed message keys. A missing translation shows English marked with the correct language attribute. A build check lists missing keys.
- **Dutch review:** Dutch policies and pages stay labelled "draft" until a fluent reviewer signs off. No claim of professional translation.
- **Language does not change currency.** Currency and timezone come from the branch.
- **CMS:** structured fields and approved asset IDs only; no raw HTML. Each publish creates an immutable version. Restoring copies an old version forward and records it in the audit log.
- **Live content:** menus and page copy are fetched after publishing. Search titles, descriptions and the paused-backend snapshot change only after a rebuild. The CMS says this at the point of publishing.
- **SEO:** the static English pages have a canonical address and a sitemap when the site is built with `NEXT_PUBLIC_SITE_ORIGIN`. Without it every page stays `noindex`, and private pages always do. Language switching happens in the browser, so no `hreflang` is published unless separate static Dutch pages are approved. No Restaurant structured data, because the venue is fictional.
- **Unknown allergens:** marked "not verified, ask staff". Such dishes are removed when a guest filters out an allergen; the system never treats unknown as safe. This affects V01, D03, T01, B01, B02 and B03 in the seed.
