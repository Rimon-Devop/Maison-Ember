import type { Ticket } from "@/lib/api/kitchen";

/** Splits an amount into equal whole shares. The first shares are one unit larger if it does not divide. */
export function splitEqually(amount: number, people: number): number[] {
  const low = Math.floor(amount / people);
  const extra = amount - low * people;
  return Array.from({ length: people }, (_, index) => low + (index < extra ? 1 : 0));
}

/** Whole minutes between two moments, never below zero. */
export const minutesBetween = (from: string | number, to: number) =>
  Math.max(0, Math.floor((to - (typeof from === "string" ? Date.parse(from) : from)) / 60_000));

/** A pickup further away than this waits in its own list. */
export const LATER_MINUTES = 60;
/** After this long a ticket is marked as slow. */
export const SLOW_MINUTES = 20;

export interface Board {
  cancelled: Ticket[];
  new: Ticket[];
  cooking: Ticket[];
  ready: Ticket[];
  later: Ticket[];
  handed: Ticket[];
}

export function toBoard(tickets: readonly Ticket[], now: number): Board {
  const board: Board = { cancelled: [], new: [], cooking: [], ready: [], later: [], handed: [] };
  for (const ticket of tickets) {
    if (ticket.status === "cancelled") board.cancelled.push(ticket);
    else if (ticket.status === "preparing") board.cooking.push(ticket);
    else if (ticket.status === "ready") board.ready.push(ticket);
    else if (ticket.status !== "accepted") board.handed.push(ticket);
    else if (ticket.dueAt && Date.parse(ticket.dueAt) - now > LATER_MINUTES * 60_000) {
      board.later.push(ticket);
    } else board.new.push(ticket);
  }
  return board;
}
