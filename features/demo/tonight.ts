/** Invented layout data for reviewing the staff overview. Not read from any system. */
export const SERVICE_START = 17 * 60 + 30;
export const SERVICE_END = 22 * 60 + 30;
export const DINNER_MIN = 120;
export const TURNOVER_MIN = 15;
export const SAMPLE_NOW = 18 * 60 + 42;

export interface SampleTable {
  code: string;
  seats: number;
  blocked?: string;
}

export interface SampleBooking {
  table: string;
  start: number;
  guest: string;
  party: number;
  status: "seated" | "confirmed";
}

export const TABLES: readonly SampleTable[] = [
  { code: "T1", seats: 2 },
  { code: "T2", seats: 2 },
  { code: "T3", seats: 2 },
  { code: "T4", seats: 2 },
  { code: "T5", seats: 2 },
  { code: "T6", seats: 2, blocked: "Chair repair" },
  { code: "F1", seats: 4 },
  { code: "F2", seats: 4 },
  { code: "F3", seats: 4 },
  { code: "F4", seats: 4 },
  { code: "F5", seats: 4 },
  { code: "S1", seats: 6 },
  { code: "S2", seats: 6 },
  { code: "PR", seats: 10, blocked: "Private room, by inquiry" },
];

const at = (hour: number, minute: number) => hour * 60 + minute;

export const BOOKINGS: readonly SampleBooking[] = [
  { table: "T1", start: at(17, 30), guest: "Sample A", party: 2, status: "seated" },
  { table: "T1", start: at(20, 0), guest: "Sample K", party: 2, status: "confirmed" },
  { table: "T2", start: at(18, 0), guest: "Sample B", party: 2, status: "seated" },
  { table: "T3", start: at(19, 0), guest: "Sample F", party: 1, status: "confirmed" },
  { table: "T4", start: at(20, 30), guest: "Sample M", party: 2, status: "confirmed" },
  { table: "F1", start: at(17, 30), guest: "Sample C", party: 4, status: "seated" },
  { table: "F1", start: at(20, 0), guest: "Sample L", party: 3, status: "confirmed" },
  { table: "F2", start: at(19, 0), guest: "Sample G", party: 4, status: "confirmed" },
  { table: "F3", start: at(18, 30), guest: "Sample D", party: 3, status: "seated" },
  { table: "F4", start: at(19, 30), guest: "Sample H", party: 4, status: "confirmed" },
  { table: "S1", start: at(18, 0), guest: "Sample E", party: 6, status: "seated" },
  { table: "S2", start: at(19, 30), guest: "Sample J", party: 5, status: "confirmed" },
];

export function summarize(bookings: readonly SampleBooking[], tables: readonly SampleTable[]) {
  const seated = bookings.filter((b) => b.status === "seated").length;
  return {
    reservations: bookings.length,
    guests: bookings.reduce((sum, b) => sum + b.party, 0),
    seated,
    toArrive: bookings.length - seated,
    blocked: tables.filter((t) => t.blocked).length,
  };
}

/** Position within the service as a percentage, clipped to the visible window. */
export function span(start: number, minutes: number): { left: number; width: number } {
  const total = SERVICE_END - SERVICE_START;
  const from = Math.max(start, SERVICE_START);
  const to = Math.min(start + minutes, SERVICE_END);
  return {
    left: ((from - SERVICE_START) / total) * 100,
    width: (Math.max(0, to - from) / total) * 100,
  };
}
