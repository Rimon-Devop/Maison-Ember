# ADR-012: Menus and website content
Status: **accepted under the owner's standing approval, 25 Dec 2026**.

## Decisions
1. **One draft and publish system for both.** A document is one restaurant's menu or one website page. Staff save a draft. Publishing stores a version that nobody can change, and guests see only the current one. Restoring publishes an old version again under a new number.
2. **Each restaurant has its own menu.** docs/05 plans shared dishes with local prices. A shared dish would let one restaurant's editor change another's menu, and undoing one menu would have changed the others. Copying a published menu covers the common case.
3. **Prices are never converted.** Copying between currencies leaves prices empty and drops choices with extra prices.
4. **Every dish keeps a permanent row.** Orders and recipes point at it. Its price comes from the published menu, never from a browser.
5. **Sold out works at once**, without publishing, and does not change the menu version.
6. **Allergens start as not verified.** Changing the list clears the check. Guests then read "Allergens not verified, ask staff". A diet that contradicts the allergens is refused.
7. **Website pages belong to the group.** Owners, managers and content editors at any restaurant may change them. Every change is recorded and can be undone.
8. **Fixed fields, no formatting and no links.** Text is stored and shown as plain text. The privacy policy is not editable, because it describes what the software does.
9. **Uploads are plain JPEG files in the database.** The browser shrinks each picture. The database reads the file's own structure and refuses anything else, including hidden camera details. A photograph needs a rights note and an owner's approval. A photograph that guests can see cannot be withdrawn. Demos cannot upload.
10. **What guests see during an outage** is the copy in `content/`, with a note on menus. `scripts/pull-content.mjs` refreshes that copy before a build. Search titles change only then, and the editor says so.

## Differences from docs/05
- `documents` and `document_versions` replace the separate category, item and page tables.
- The database limits a photograph to 700 KB. File storage is worth reconsidering for a site with hundreds of photographs.
- Dutch versions can be stored, but the editor for them comes with the translation work in Phase 11.
