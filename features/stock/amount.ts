/** Stock is kept in grams, millilitres or pieces. Larger units exist only for typing and reading. */
export type BaseUnit = "g" | "ml" | "each";

/** Units a person may type for each base unit, with their size in base units. */
export const UNITS: Record<BaseUnit, readonly (readonly [string, number])[]> = {
  g: [
    ["g", 1],
    ["kg", 1000],
  ],
  ml: [
    ["ml", 1],
    ["l", 1000],
  ],
  each: [["each", 1]],
};
export const UNIT_NAMES: Record<string, string> = { each: "pieces" };
export const unitName = (unit: string) => UNIT_NAMES[unit] ?? unit;

const NUMBER = new Intl.NumberFormat("en-GB", { maximumFractionDigits: 3 });

/** 1500 g becomes "1.5 kg", 12 pieces become "12". */
export function formatAmount(amount: number, unit: BaseUnit): string {
  if (unit === "each") return NUMBER.format(amount);
  return Math.abs(amount) >= 1000
    ? `${NUMBER.format(amount / 1000)} ${unit === "g" ? "kg" : "l"}`
    : `${NUMBER.format(amount)} ${unit}`;
}

/** Reads 250, 0.25 or 0,25. -1 is never a valid amount, so the server's message can show. */
export function toAmount(text: string): number {
  const match = /^(\d{1,8})(?:[.,](\d{1,3}))?$/.exec(text.trim());
  return match ? Number(`${match[1]}.${match[2] ?? "0"}`) : -1;
}
