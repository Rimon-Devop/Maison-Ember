import { describe, expect, it } from "vitest";
import { findLocation } from "@/features/demo/locations";
import {
  addDays,
  checkRequest,
  formatDate,
  localToday,
  serviceStartTimes,
} from "@/features/reservations/request";

const london = findLocation("london");
const now = new Date("2027-01-06T12:00:00Z"); // Wednesday
const check = (guests: string | null, date: string | null, at = now) =>
  checkRequest(london, guests, date, at);

describe("checkRequest", () => {
  it("accepts an open day in range", () => {
    expect(check("2", "2027-01-14")).toEqual({
      ok: true,
      request: { guests: 2, date: "2027-01-14" },
    });
  });

  it.each([null, "", "0", "7", "2.5", "abc", "-1"])("rejects a party of %s", (guests) => {
    expect(check(guests, "2027-01-14")).toMatchObject({ ok: false, field: "guests" });
  });

  it.each([null, "", "2027-02-30", "14/01/2027", "2027-1-4", "2027-01-05"])(
    "rejects the date %s",
    (date) => {
      expect(check("2", date)).toMatchObject({ ok: false, field: "date" });
    },
  );

  it("rejects Mondays and Tuesdays", () => {
    for (const date of ["2027-01-11", "2027-01-12"]) {
      expect(check("2", date)).toMatchObject({ message: expect.stringContaining("closed") });
    }
    expect(check("2", "2027-01-13").ok).toBe(true);
  });

  it("accepts the last bookable day and rejects the next", () => {
    expect(addDays("2027-01-06", 45)).toBe("2027-02-20");
    expect(check("2", "2027-02-20").ok).toBe(true);
    expect(check("2", "2027-02-21").ok).toBe(false);
  });
});

describe("localToday", () => {
  it("uses the restaurant's date, not UTC", () => {
    const lateEvening = new Date("2027-07-01T22:30:00Z");
    expect(localToday("Europe/London", lateEvening)).toBe("2027-07-01");
    expect(localToday("Europe/Paris", lateEvening)).toBe("2027-07-02");
  });
});

describe("formatDate", () => {
  it("reads the same in every browser", () => {
    expect(formatDate("2027-01-15")).toBe("Friday 15 January 2027");
  });
});

describe("serviceStartTimes", () => {
  it("offers seven starts ending two hours before closing", () => {
    expect(serviceStartTimes()).toEqual([
      "17:30",
      "18:00",
      "18:30",
      "19:00",
      "19:30",
      "20:00",
      "20:30",
    ]);
  });
});
