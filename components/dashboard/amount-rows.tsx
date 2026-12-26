"use client";

import { toAmount, type BaseUnit, UNITS, unitName } from "@/features/stock/amount";
import type { AmountLine, Ingredient } from "@/lib/api/stock";
import { fromPrice, toPrice } from "@/lib/money";
import { CONTROL, describe, Field, QuietButton } from "./controls";

export interface AmountRow {
  key: string;
  ingredientId: string;
  quantity: string;
  unit: string;
  price: string;
}
export const newRow = (): AmountRow => ({
  key: crypto.randomUUID(),
  ingredientId: "",
  quantity: "",
  unit: "g",
  price: "",
});
/** Shows a stored amount in the unit in which it is easiest to read. */
export function toRow(
  ingredientId: string,
  quantity: number,
  unit: BaseUnit,
  price?: number | null,
) {
  const [name, size] = (quantity >= 1000 && UNITS[unit].at(-1)) || UNITS[unit][0]!;
  return {
    key: crypto.randomUUID(),
    ingredientId,
    quantity: String(Number((quantity / size).toFixed(6))),
    unit: name,
    price: fromPrice(price ?? null),
  };
}
export const toLines = (rows: readonly AmountRow[], priced: boolean): AmountLine[] =>
  rows.map((row) => ({
    ingredientId: row.ingredientId,
    quantity: toAmount(row.quantity),
    unit: row.unit,
    ...(priced && { price: toPrice(row.price) }),
  }));

/** A list of ingredients with amounts, for a recipe or a purchase. */
export function AmountRows({
  rows,
  setRows,
  ingredients,
  errors,
  priceLabel,
}: {
  rows: readonly AmountRow[];
  setRows: (rows: AmountRow[]) => void;
  ingredients: readonly Ingredient[];
  errors: Record<string, string>;
  /** Shows a price for each line. */
  priceLabel?: string;
}) {
  const change = (key: string, values: Partial<AmountRow>) =>
    setRows(rows.map((row) => (row.key === key ? { ...row, ...values } : row)));
  return (
    <div>
      <ol>
        {rows.map((row, index) => {
          const chosen = ingredients.find((item) => item.id === row.ingredientId);
          const units = chosen ? UNITS[chosen.unit] : UNITS.g;
          const name = chosen?.name ?? `ingredient ${index + 1}`;
          return (
            <li key={row.key} className="border-b border-hairline py-3">
              <Field
                id={`${row.key}-item`}
                label={`Ingredient ${index + 1}`}
                error={errors[`ingredient${index}`]}
              >
                <select
                  {...describe(`${row.key}-item`, errors[`ingredient${index}`])}
                  value={row.ingredientId}
                  onChange={(event) => {
                    const next = ingredients.find((item) => item.id === event.target.value);
                    change(row.key, {
                      ingredientId: event.target.value,
                      unit: next ? UNITS[next.unit][0]![0] : "g",
                    });
                  }}
                  className={CONTROL}
                >
                  <option value="">Choose</option>
                  {ingredients
                    .filter((item) => !item.archived || item.id === row.ingredientId)
                    .map((item) => (
                      <option key={item.id} value={item.id}>
                        {item.name}
                      </option>
                    ))}
                </select>
              </Field>
              <div className="mt-3 flex flex-wrap items-end gap-3">
                <div className="flex-1 basis-32">
                  <Field id={`${row.key}-amount`} label="Amount">
                    <input
                      {...describe(`${row.key}-amount`, errors[`quantity${index}`])}
                      aria-label={`Amount of ${name}`}
                      inputMode="decimal"
                      value={row.quantity}
                      onChange={(event) => change(row.key, { quantity: event.target.value })}
                      className={CONTROL}
                    />
                  </Field>
                </div>
                <select
                  aria-label={`Unit of ${name}`}
                  value={row.unit}
                  onChange={(event) => change(row.key, { unit: event.target.value })}
                  className={`${CONTROL} w-24!`}
                >
                  {units.map(([unit]) => (
                    <option key={unit} value={unit}>
                      {unitName(unit)}
                    </option>
                  ))}
                </select>
                {priceLabel && (
                  <div className="flex-1 basis-32">
                    <Field id={`${row.key}-price`} label={priceLabel}>
                      <input
                        {...describe(`${row.key}-price`, errors[`price${index}`])}
                        aria-label={`${priceLabel}, ${name}`}
                        inputMode="decimal"
                        value={row.price}
                        onChange={(event) => change(row.key, { price: event.target.value })}
                        className={CONTROL}
                      />
                    </Field>
                  </div>
                )}
                <button
                  type="button"
                  aria-label={`Remove ${name}`}
                  onClick={() => setRows(rows.filter((item) => item.key !== row.key))}
                  className="link min-h-11 px-1"
                >
                  Remove
                </button>
              </div>
              {(["quantity", "price"] as const).map(
                (field) =>
                  errors[`${field}${index}`] && (
                    <p
                      key={field}
                      id={`${row.key}-${field === "quantity" ? "amount" : "price"}-error`}
                      className="mt-1 font-semibold text-ember"
                    >
                      {errors[`${field}${index}`]}
                    </p>
                  ),
              )}
            </li>
          );
        })}
      </ol>
      <QuietButton onClick={() => setRows([...rows, newRow()])} className="mt-3">
        Add an ingredient
      </QuietButton>
    </div>
  );
}
