import { describe, expect, test } from "vitest";
import { minutesBetween, splitEqually, toBoard } from "@/features/till/till";
import type { Ticket } from "@/lib/api/kitchen";

describe("equal shares", () => {
  test("shares are whole, differ by one unit at most and add up", () => {
    expect(splitEqually(1000, 3)).toEqual([334, 333, 333]);
    expect(splitEqually(1, 3)).toEqual([1, 0, 0]);
    for (const amount of [1, 99, 1000, 4567, 1_000_000]) {
      for (let people = 1; people <= 20; people += 1) {
        const shares = splitEqually(amount, people);
        expect(shares.reduce((sum, share) => sum + share, 0)).toBe(amount);
        expect(Math.max(...shares) - Math.min(...shares)).toBeLessThanOrEqual(1);
      }
    }
  });
  test("paying share after share ends at zero", () => {
    let due = 4567;
    for (let people = 7; people > 0; people -= 1) due -= splitEqually(due, people)[0] ?? 0;
    expect(due).toBe(0);
  });
});

const NOW = Date.parse("2026-12-26T18:00:00Z");
const ticket = (status: Ticket["status"], dueAt: string | null = null) =>
  ({ id: `${status} ${dueAt}`, status, dueAt }) as Ticket;

test("tickets are sorted into the kitchen's columns", () => {
  const board = toBoard(
    [
      ticket("accepted"),
      ticket("accepted", "2026-12-26T19:00:00Z"),
      ticket("accepted", "2026-12-26T19:01:00Z"),
      ticket("preparing", "2026-12-27T19:01:00Z"),
      ticket("ready"),
      ticket("served"),
      ticket("completed"),
      ticket("cancelled"),
    ],
    NOW,
  );
  expect(Object.values(board).map((list) => list.length)).toEqual([1, 2, 1, 1, 1, 2]);
});

test("waiting time never runs backwards", () => {
  expect(minutesBetween("2026-12-26T17:40:01Z", NOW)).toBe(19);
  expect(minutesBetween("2026-12-26T18:00:05Z", NOW)).toBe(0);
});
