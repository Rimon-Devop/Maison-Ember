# ADR-016: Stock, recipes and purchases
Status: **accepted under the owner's standing approval, 26 Dec 2026**. Continues [ADR-015](ADR-015-till-and-kitchen.md).

## Decisions
1. **Each restaurant keeps its own ingredients.** Their stock, suppliers and warning levels differ, and one restaurant's staff cannot see another's.
2. **Three base units:** grams, millilitres and pieces. Kilograms and litres are only for typing. The server converts them and refuses a unit that does not fit. An ingredient in use keeps its unit.
3. **Every change is a line in a ledger**, with the balance it leaves. Lines are never edited or deleted. One database function writes them, and the balance cannot fall below zero.
4. **Accepting an order takes its stock, all or nothing.** The lock from ADR-013 makes orders wait for each other, so the last portion is sold once. An order that cannot be made stays new, and staff see what is missing.
5. **Recipes have versions.** An order remembers the version it used, so a cancelled order returns what it took. If cooking had begun, the same amount is recorded as waste.
6. **A dish that cannot be made shows as sold out** in the menu, online and at the till. This is separate from the switch that staff use, so a delivery does not undo a choice they made.
7. **A dish without a recipe still sells** and is marked in the list. "Does not use tracked stock" is a separate, deliberate choice.
8. **Choices and extras take no stock of their own.** Recipes would need one version for every combination, which this project does not need.
9. **A purchase is a record only.** Nothing is sent to a supplier. Each delivery has a key, so a repeated request counts once, and more than was ordered is refused.
10. **A count records the difference**, with a reason. It does not overwrite anything.
