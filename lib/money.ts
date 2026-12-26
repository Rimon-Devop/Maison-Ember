import { currentLocale } from "./words";

export type Currency = "GBP" | "EUR";

/** Formats integer minor units, such as 1600 → £16.00. */
export function formatMinor(
  amountMinor: number,
  currency: Currency,
  locale = currentLocale(),
): string {
  if (!Number.isSafeInteger(amountMinor)) throw new RangeError("amountMinor must be an integer");
  return new Intl.NumberFormat(locale, { style: "currency", currency }).format(amountMinor / 100);
}

/** Reads a typed price such as 16, 16.5 or 16,50 into minor units. -1 is never a valid price. */
export function toPrice(text: string): number | null {
  const typed = text.trim();
  if (typed === "") return null;
  const match = /^(\d{1,5})(?:[.,](\d{1,2}))?$/.exec(typed);
  return match ? Number(match[1]) * 100 + Number((match[2] ?? "").padEnd(2, "0")) : -1;
}

export const fromPrice = (minor: number | null): string =>
  minor === null ? "" : `${Math.floor(minor / 100)}.${String(minor % 100).padStart(2, "0")}`;
