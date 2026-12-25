import { describe, expect, it } from "vitest";
import {
  BOOKINGS,
  DINNER_MIN,
  SERVICE_END,
  SERVICE_START,
  TABLES,
  TURNOVER_MIN,
  span,
  summarize,
} from "@/features/demo/tonight";

describe("sample staff data", () => {
  it("matches the specified 54 seats", () => {
    expect(TABLES.reduce((sum, table) => sum + table.seats, 0)).toBe(54);
  });

  it("keeps parties within their table and off blocked tables", () => {
    for (const booking of BOOKINGS) {
      const table = TABLES.find((t) => t.code === booking.table);
      expect(table?.seats).toBeGreaterThanOrEqual(booking.party);
      expect(table?.blocked).toBeUndefined();
    }
  });

  it("contains no overlapping bookings, including turnover", () => {
    for (const a of BOOKINGS) {
      for (const b of BOOKINGS) {
        if (a === b || a.table !== b.table || a.start > b.start) continue;
        expect(a.start + DINNER_MIN + TURNOVER_MIN).toBeLessThanOrEqual(b.start);
      }
    }
  });

  it("computes the headline totals from the bookings", () => {
    expect(summarize(BOOKINGS, TABLES)).toEqual({
      reservations: 12,
      guests: 38,
      seated: 5,
      toArrive: 7,
      blocked: 2,
    });
  });
});

describe("span", () => {
  it("covers the full service", () => {
    expect(span(SERVICE_START, SERVICE_END - SERVICE_START)).toEqual({ left: 0, width: 100 });
  });

  it("clips anything after closing", () => {
    expect(span(SERVICE_END, TURNOVER_MIN)).toEqual({ left: 100, width: 0 });
  });
});
