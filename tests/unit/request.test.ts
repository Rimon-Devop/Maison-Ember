import { describe, expect, it } from "vitest";
import { BUILT_LOCATIONS } from "@/features/locations/public";
import {
  addDays,
  checkRequest,
  formatDate,
  localToday,
  guestCount,
  instantOf,
  localAt,
} from "@/features/reservations/request";

const london = BUILT_LOCATIONS[0]!;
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

describe("restaurant rules", () => {
  it("follow the party size and window of the restaurant", () => {
    const small = { ...london, maxParty: 4, windowDays: 10 };
    expect(checkRequest(small, "5", "2027-01-14", now)).toMatchObject({
      message: "Choose between 1 and 4 guests.",
    });
    expect(checkRequest(small, "4", "2027-01-17", now)).toMatchObject({
      message: "Tables open 10 days ahead. Choose an earlier date.",
    });
  });
});

describe("instantOf", () => {
  it.each([
    ["2027-01-14", "19:30", "Europe/London", "2027-01-14T19:30:00.000Z"],
    ["2027-07-14", "19:30", "Europe/Paris", "2027-07-14T17:30:00.000Z"],
    // Clocks go forward from 01:00 to 02:00, so 01:30 does not exist and becomes 02:30.
    ["2027-03-28", "01:30", "Europe/London", "2027-03-28T01:30:00.000Z"],
    ["2027-03-28", "12:00", "Europe/London", "2027-03-28T11:00:00.000Z"],
    // Clocks go back from 03:00 to 02:00, so 02:30 happens twice and the first one counts.
    ["2027-10-31", "02:30", "Europe/Paris", "2027-10-31T00:30:00.000Z"],
    ["2027-10-31", "12:00", "Europe/Paris", "2027-10-31T11:00:00.000Z"],
  ])("reads %s %s in %s", (date, time, zone, expected) => {
    expect(instantOf(date, time, zone).toISOString()).toBe(expected);
  });

  it("returns to the same clock time", () => {
    for (const zone of ["Europe/London", "Europe/Paris", "Asia/Dhaka", "America/New_York"]) {
      for (const date of ["2027-01-14", "2027-07-14"]) {
        expect(localAt(instantOf(date, "21:45", zone), zone)).toEqual({ date, time: "21:45" });
      }
    }
  });
});

it("counts guests in words", () => {
  expect([1, 2].map(guestCount)).toEqual(["1 guest", "2 guests"]);
});
