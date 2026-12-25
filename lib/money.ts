export type Currency = "GBP" | "EUR";

/** Formats integer minor units, such as 1600 → £16.00. */
export function formatMinor(amountMinor: number, currency: Currency, locale = "en-GB"): string {
  if (!Number.isSafeInteger(amountMinor)) throw new RangeError("amountMinor must be an integer");
  return new Intl.NumberFormat(locale, { style: "currency", currency }).format(amountMinor / 100);
}
