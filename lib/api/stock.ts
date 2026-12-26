import * as z from "zod/mini";
import { call, Nothing } from "./call";

/** Ingredients, recipes, the stock ledger, suppliers and purchases of one restaurant. */

const Unit = z.enum(["g", "ml", "each"]);
const Ingredient = z.object({
  id: z.uuid(),
  name: z.string(),
  unit: Unit,
  threshold: z.number(),
  balance: z.number(),
  version: z.int(),
  low: z.boolean(),
  archived: z.boolean(),
  fixedUnit: z.boolean(),
  sold: z.number(),
  wasted: z.number(),
  coming: z.number(),
});
const Dish = z.object({
  id: z.uuid(),
  code: z.string(),
  name: z.string(),
  /** 0 when nobody has set a recipe yet. */
  number: z.int(),
  /** Empty for a dish that does not use tracked stock. */
  portions: z.nullable(z.int()),
  lines: z.array(z.object({ ingredientId: z.uuid(), quantity: z.number() })),
});
const Stock = z.object({ ingredients: z.array(Ingredient), dishes: z.array(Dish) });
const Movement = z.object({
  id: z.int(),
  ingredient: z.string(),
  unit: Unit,
  kind: z.enum(["receipt", "sale", "return", "waste", "count"]),
  quantity: z.number(),
  balance: z.number(),
  reason: z.nullable(z.string()),
  at: z.string(),
  actor: z.string(),
  order: z.nullable(z.string()),
  purchase: z.nullable(z.string()),
});
export type Ingredient = z.infer<typeof Ingredient>;
export type StockDish = z.infer<typeof Dish>;
export type Stock = z.infer<typeof Stock>;
export type Movement = z.infer<typeof Movement>;

const Supplier = z.object({
  id: z.uuid(),
  name: z.string(),
  email: z.nullable(z.string()),
  phone: z.nullable(z.string()),
  note: z.nullable(z.string()),
  active: z.boolean(),
  version: z.int(),
});
const Purchase = z.object({
  id: z.uuid(),
  reference: z.string(),
  status: z.enum(["draft", "ordered", "received", "cancelled"]),
  version: z.int(),
  supplierId: z.uuid(),
  supplier: z.string(),
  expectedOn: z.nullable(z.string()),
  note: z.nullable(z.string()),
  currency: z.enum(["GBP", "EUR"]),
  createdAt: z.string(),
  lines: z.array(
    z.object({
      id: z.uuid(),
      ingredientId: z.uuid(),
      name: z.string(),
      unit: Unit,
      quantity: z.number(),
      price: z.nullable(z.int()),
      received: z.number(),
    }),
  ),
  receipts: z.array(
    z.object({
      id: z.uuid(),
      at: z.string(),
      note: z.nullable(z.string()),
      actor: z.string(),
      lines: z.array(z.object({ name: z.string(), unit: Unit, quantity: z.number() })),
    }),
  ),
});
const Purchases = z.object({ suppliers: z.array(Supplier), purchases: z.array(Purchase) });
export type Supplier = z.infer<typeof Supplier>;
export type Purchase = z.infer<typeof Purchase>;

/** One typed line of a recipe or a purchase. The server turns it into the ingredient's own unit. */
export interface AmountLine {
  ingredientId: string;
  quantity: number;
  unit: string;
  price?: number | null;
}
const toJson = (lines: readonly AmountLine[]) => lines.map((line) => ({ ...line }));

export const getStock = (locationId: string) =>
  call((c) => c.rpc("get_stock", { p_location_id: locationId }), Stock);
export const listMovements = (locationId: string, ingredientId: string | null, before?: number) =>
  call(
    (c) =>
      c.rpc("list_movements", {
        p_location_id: locationId,
        // The generated types do not know that these may be empty.
        p_ingredient_id: ingredientId as string,
        p_before: (before ?? null) as number,
      }),
    z.array(Movement),
  );
export const saveIngredient = (
  locationId: string,
  ingredient: { id: string | null; version: number | null },
  values: { name: string; unit: string; threshold: number; archived: boolean },
) =>
  call(
    (c) =>
      c.rpc("save_ingredient", {
        p_location_id: locationId,
        p_ingredient_id: ingredient.id as string,
        p_version: ingredient.version as number,
        p_name: values.name,
        p_unit: values.unit,
        p_threshold: values.threshold,
        p_archived: values.archived,
      }),
    z.uuid(),
  );
export const adjustStock = (
  ingredientId: string,
  change: { kind: "waste" | "count"; quantity: number; unit: string; reason: string },
  key: string,
) =>
  call(
    (c) =>
      c.rpc("adjust_stock", {
        p_ingredient_id: ingredientId,
        p_kind: change.kind,
        p_quantity: change.quantity,
        p_unit: change.unit,
        p_reason: change.reason,
        p_key: key,
      }),
    Nothing,
  );
export const saveRecipe = (
  locationId: string,
  dish: { id: string; number: number },
  lines: readonly AmountLine[],
) =>
  call(
    (c) =>
      c.rpc("save_recipe", {
        p_location_id: locationId,
        p_item_id: dish.id,
        p_number: dish.number,
        p_lines: toJson(lines),
      }),
    Nothing,
  );

export const getPurchases = (locationId: string) =>
  call((c) => c.rpc("get_purchases", { p_location_id: locationId }), Purchases);
export const saveSupplier = (
  locationId: string,
  supplier: { id: string | null; version: number | null },
  values: { name: string; email: string; phone: string; note: string; active: boolean },
) =>
  call(
    (c) =>
      c.rpc("save_supplier", {
        p_location_id: locationId,
        p_supplier_id: supplier.id as string,
        p_version: supplier.version as number,
        p_name: values.name,
        p_email: values.email,
        p_phone: values.phone,
        p_note: values.note,
        p_active: values.active,
      }),
    z.uuid(),
  );
export const savePurchase = (
  locationId: string,
  purchase: { id: string | null; version: number | null },
  values: { supplierId: string; expectedOn: string; note: string; lines: readonly AmountLine[] },
) =>
  call(
    (c) =>
      c.rpc("save_purchase", {
        p_location_id: locationId,
        p_purchase_id: purchase.id as string,
        p_version: purchase.version as number,
        p_supplier_id: (values.supplierId || null) as string,
        p_expected_on: (values.expectedOn || null) as string,
        p_note: values.note,
        p_lines: toJson(values.lines),
      }),
    z.uuid(),
  );
export const setPurchaseStatus = (
  purchase: { id: string; version: number },
  status: "ordered" | "cancelled",
) =>
  call(
    (c) =>
      c.rpc("set_purchase_status", {
        p_purchase_id: purchase.id,
        p_version: purchase.version,
        p_status: status,
      }),
    Nothing,
  );
export const receivePurchase = (
  id: string,
  lines: { lineId: string; quantity: number }[],
  note: string,
  key: string,
) =>
  call(
    (c) =>
      c.rpc("receive_purchase", { p_purchase_id: id, p_lines: lines, p_note: note, p_key: key }),
    Nothing,
  );
