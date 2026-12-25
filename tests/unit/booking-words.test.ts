import { describe, expect, it } from "vitest";
import { nextSteps } from "@/components/dashboard/booking-detail";
import { countDay, place, plural, tableNames } from "@/components/dashboard/booking-words";
import type { BookingSummary } from "@/lib/api/staff-bookings";

const booking = (status: BookingSummary["status"], guests = 2) =>
  ({ status, guests }) as BookingSummary;

describe("countDay", () => {
  it("leaves out guests who are not coming", () => {
    expect(
      countDay([
        booking("confirmed", 4),
        booking("seated", 3),
        booking("completed"),
        booking("pending_request", 1),
        booking("cancelled", 6),
        booking("no_show", 6),
        booking("expired", 6),
      ]),
    ).toEqual({ bookings: 4, guests: 10, seated: 1, toArrive: 2, waiting: 1 });
  });
});

describe("place", () => {
  const window = { start: 100, end: 300 };
  it("positions a block and cuts it at the edges", () => {
    expect(place(150, 200, window)).toEqual({ left: 25, width: 25 });
    expect(place(50, 150, window)).toEqual({ left: 0, width: 25 });
    expect(place(250, 900, window)).toEqual({ left: 75, width: 25 });
    expect(place(10, 50, window).width).toBe(0);
  });
});

describe("nextSteps", () => {
  const now = Date.parse("2027-01-14T18:00:00Z");
  const steps = (status: BookingSummary["status"], startsAt: string) =>
    nextSteps({ status, startsAt }, now).map((step) => step.to);
  it("offers only what the server accepts at that moment", () => {
    expect(steps("pending_request", "2027-01-15T18:00:00Z")).toEqual(["confirmed", "cancelled"]);
    expect(steps("confirmed", "2027-01-15T18:00:00Z")).toEqual(["cancelled"]);
    expect(steps("confirmed", "2027-01-14T19:00:00Z")).toEqual(["seated", "cancelled"]);
    expect(steps("confirmed", "2027-01-14T17:45:00Z")).toEqual(["seated", "no_show", "cancelled"]);
    expect(steps("seated", "2027-01-14T17:45:00Z")).toEqual(["completed"]);
    expect(steps("cancelled", "2027-01-14T17:45:00Z")).toEqual([]);
  });
});

it("names tables and counts in words", () => {
  expect(tableNames([])).toBe("no table");
  expect(tableNames([{ code: "F1" }])).toBe("table F1");
  expect(tableNames([{ code: "T5" }, { code: "T6" }])).toBe("tables T5 and T6");
  expect([plural(1, "party", "parties"), plural(2, "party", "parties")]).toEqual([
    "1 party",
    "2 parties",
  ]);
});
