import { describe, expect, test } from "vitest";
import { checkPeriod, daysBetween, scaleFor, toPeak, toSpans } from "@/features/reports/report";
import type { Report } from "@/lib/api/reports";

test("a period has a first and a last day and at most 92 days", () => {
  expect(daysBetween("2026-03-28", "2026-03-30")).toBe(3);
  expect(checkPeriod("2026-01-01", "2026-04-02")).toBeNull();
  expect(checkPeriod("2026-01-01", "2026-04-03")).toBe("Choose at most 92 days.");
  expect(checkPeriod("2026-01-02", "2026-01-01")).toMatch(/not before the first/);
  expect(checkPeriod("", "2026-01-01")).toBe("Choose a first and a last day.");
});

describe("axis", () => {
  test("round numbers, zero included, and every value fits", () => {
    expect(scaleFor([0, 7, 42]).ticks).toEqual([0, 20, 40, 60]);
    expect(scaleFor([]).ticks).toEqual([0, 1]);
    expect(scaleFor([123_456, 98_000]).ticks).toEqual([0, 50_000, 100_000, 150_000]);
    for (const values of [[1], [3, 9], [-250, 900], [-5], [10_000_000]]) {
      const { low, high, ticks } = scaleFor(values);
      expect(ticks).toContain(0);
      expect(low).toBeLessThanOrEqual(Math.min(...values));
      expect(high).toBeGreaterThanOrEqual(Math.max(...values));
      expect(ticks.length).toBeLessThan(7);
    }
  });
});

const day = (date: string, guests: number, taken = 0, returned = 0) =>
  ({ day: date, guests, taken, returned }) as Report["days"][number];

test("long periods are shown in weeks from Monday, and nothing is lost", () => {
  expect(toSpans([day("2026-12-25", 4, 900, 1000)])).toEqual([
    { from: "2026-12-25", to: "2026-12-25", guests: 4, money: -100 },
  ]);
  const start = Date.parse("2026-10-01T00:00:00Z"); // a Thursday
  const days = Array.from({ length: 40 }, (_, index) =>
    day(new Date(start + index * 86_400_000).toISOString().slice(0, 10), index, 100, 1),
  );
  const weeks = toSpans(days);
  expect(weeks.map(({ from, to }) => [from, to]).slice(0, 2)).toEqual([
    ["2026-10-01", "2026-10-04"],
    ["2026-10-05", "2026-10-11"],
  ]);
  expect(weeks.at(-1)?.to).toBe("2026-11-09");
  expect(weeks.reduce((sum, week) => sum + week.guests, 0)).toBe(780);
  expect(weeks.reduce((sum, week) => sum + week.money, 0)).toBe(3960);
});

test("arrivals start the week on Monday and fill the quiet hours with zero", () => {
  expect(toPeak([])).toBeNull();
  const peak = toPeak([
    { weekday: 0, hour: 18, guests: 5 },
    { weekday: 1, hour: 20, guests: 9 },
  ]);
  expect(peak?.hours).toEqual([18, 19, 20]);
  expect(peak?.most).toBe(9);
  expect(peak?.rows[0]).toEqual({ weekday: 1, cells: [0, 0, 9] });
  expect(peak?.rows[6]).toEqual({ weekday: 0, cells: [5, 0, 0] });
});
