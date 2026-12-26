import type { Report } from "@/lib/api/reports";

const DAY = 86_400_000;
export const daysBetween = (from: string, to: string) =>
  Math.round((Date.parse(`${to}T00:00:00Z`) - Date.parse(`${from}T00:00:00Z`)) / DAY) + 1;

export const MAX_DAYS = 92;

/** Early feedback only. The server repeats every rule. */
export function checkPeriod(from: string, to: string): string | null {
  if (!from || !to) return "Choose a first and a last day.";
  if (from > to) return "Choose a last day that is not before the first.";
  if (daysBetween(from, to) > MAX_DAYS) return `Choose at most ${MAX_DAYS} days.`;
  return null;
}

/** Round axis values around the data, always with zero. */
export function scaleFor(values: readonly number[]) {
  const top = Math.max(0, ...values);
  const bottom = Math.min(0, ...values);
  const rough = Math.max(top - bottom, 1) / 3;
  const power = 10 ** Math.floor(Math.log10(rough));
  const step = Math.max(1, [1, 2, 5, 10].find((size) => size * power >= rough)! * power);
  const first = Math.floor(bottom / step);
  const last = Math.max(Math.ceil(top / step), 1);
  const ticks = Array.from({ length: last - first + 1 }, (_, index) => (first + index) * step);
  return { low: first * step, high: last * step, ticks };
}

export interface Span {
  from: string;
  to: string;
  guests: number;
  /** Paid minus given back. */
  money: number;
}
/** Days, or weeks from Monday when there are too many days to tell apart. */
export function toSpans(days: Report["days"]): Span[] {
  const weekly = days.length > 35;
  const spans: Span[] = [];
  for (const { day, guests, taken, returned } of days) {
    const last = spans.at(-1);
    if (last && weekly && new Date(`${day}T00:00:00Z`).getUTCDay() !== 1) {
      last.to = day;
      last.guests += guests;
      last.money += taken - returned;
    } else {
      spans.push({ from: day, to: day, guests, money: taken - returned });
    }
  }
  return spans;
}

/** Guests for every weekday and hour in use, Monday first. */
export function toPeak(peak: Report["peak"]) {
  if (peak.length === 0) return null;
  const hours = peak.map((cell) => cell.hour);
  const first = Math.min(...hours);
  const columns = Array.from({ length: Math.max(...hours) - first + 1 }, (_, i) => first + i);
  const most = Math.max(...peak.map((cell) => cell.guests));
  return {
    hours: columns,
    most,
    rows: [1, 2, 3, 4, 5, 6, 0].map((weekday) => ({
      weekday,
      cells: columns.map(
        (hour) => peak.find((cell) => cell.weekday === weekday && cell.hour === hour)?.guests ?? 0,
      ),
    })),
  };
}
