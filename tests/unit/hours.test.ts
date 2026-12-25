import { expect, test } from "vitest";
import { HOURS_TEXT } from "@/features/demo/locations";
import { describeHours, fromClock, localNow, toClock } from "@/features/locations/hours";
import { BUILT_LOCATIONS } from "@/features/locations/public";

test("the built details match the sentence used across the site", () => {
  for (const location of BUILT_LOCATIONS) {
    expect(describeHours(location.hours)).toEqual([HOURS_TEXT]);
  }
});

test("groups days with the same services and keeps the others apart", () => {
  const lunch = { start: 720, end: 900 };
  const dinner = { start: 1080, end: 1440 };
  expect(
    describeHours([
      { day: 1, ...dinner },
      { day: 1, ...lunch },
      { day: 2, ...lunch },
      { day: 2, ...dinner },
      { day: 4, ...dinner },
      { day: 0, ...dinner },
    ]),
  ).toEqual([
    "Monday and Tuesday, 12:00 to 15:00 and 18:00 to 00:00",
    "Thursday, 18:00 to 00:00",
    "Sunday, 18:00 to 00:00",
  ]);
  expect(describeHours([])).toEqual([]);
});

test("reads time fields, with midnight as a closing time", () => {
  expect(fromClock("17:30")).toBe(1050);
  expect(fromClock("00:00")).toBe(0);
  expect(fromClock("00:00", true)).toBe(1440);
  for (const bad of ["", "24:00", "7:30", "12:60"]) expect(fromClock(bad)).toBeNull();
  expect(toClock(1440)).toBe("00:00");
});

test("uses the restaurant's day and time, also across midnight and clock changes", () => {
  expect(localNow("Europe/Paris", new Date("2027-01-06T23:30:00Z"))).toEqual({
    day: 4,
    time: "00:30",
  });
  expect(localNow("Europe/London", new Date("2027-01-06T23:30:00Z")).day).toBe(3);
  // The night clocks go forward in 2027: 01:00 UTC is 03:00 in Paris, one hour after 01:59.
  expect(localNow("Europe/Paris", new Date("2027-03-28T00:59:00Z")).time).toBe("01:59");
  expect(localNow("Europe/Paris", new Date("2027-03-28T01:00:00Z")).time).toBe("03:00");
});
