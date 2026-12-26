/** The code from the card on a table. It stands after # and stays in this tab. */

const KEY = "maison-ember-table";
const SHAPE = /^[0-9a-f]{32}[A-Za-z0-9_-]{43}$/;
let kept: string | null = null;

export const tableAddress = (code: string) =>
  `${window.location.origin}${process.env.NEXT_PUBLIC_BASE_PATH ?? ""}/order/#table=${code}`;

export function codeInAddress(hash: string): string | null {
  const code = new URLSearchParams(hash.replace(/^#/, "")).get("table");
  return code === null ? null : SHAPE.test(code) ? code : "";
}

export function keepTable(code: string): void {
  kept = code;
  try {
    sessionStorage.setItem(KEY, code);
  } catch {
    // Without storage the table lasts until the page closes.
  }
}

export function keptTable(): string {
  try {
    return kept ?? sessionStorage.getItem(KEY) ?? "";
  } catch {
    return kept ?? "";
  }
}
