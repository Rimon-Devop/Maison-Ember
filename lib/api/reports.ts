import * as z from "zod/mini";
import { call } from "./call";

const Figures = {
  bookings: z.int(),
  guests: z.int(),
  cancelled: z.int(),
  missed: z.int(),
  /** Between 0 and 1. Empty when the restaurants had no open hours. */
  occupancy: z.nullable(z.number()),
  cancelRate: z.nullable(z.number()),
  orders: z.int(),
  ordersCancelled: z.int(),
  finished: z.int(),
  average: z.nullable(z.int()),
  taken: z.int(),
  returned: z.int(),
};
const Report = z.object({
  currency: z.enum(["GBP", "EUR"]),
  timeZones: z.array(z.string()),
  totals: z.object(Figures),
  days: z.array(z.object({ ...Figures, day: z.string() })),
  places: z.array(z.object({ ...Figures, locationId: z.string(), city: z.string() })),
  methods: z.array(
    z.object({
      method: z.enum(["cash", "card", "voucher", "online"]),
      taken: z.int(),
      returned: z.int(),
    }),
  ),
  channels: z.array(z.object({ channel: z.enum(["online", "table", "staff"]), orders: z.int() })),
  peak: z.array(z.object({ weekday: z.int(), hour: z.int(), guests: z.int() })),
  dishes: z.array(z.object({ name: z.string(), quantity: z.int(), amount: z.int() })),
  stock: z.array(
    z.object({
      city: z.string(),
      name: z.string(),
      unit: z.enum(["g", "ml", "each"]),
      used: z.number(),
      wasted: z.number(),
      balance: z.number(),
      low: z.boolean(),
    }),
  ),
});
export type Report = z.infer<typeof Report>;
export type Totals = Report["totals"];

/** One restaurant, or every restaurant of one currency. Currencies are never added together. */
export interface Scope {
  from: string;
  to: string;
  locationId: string | null;
  currency: "GBP" | "EUR";
}
const params = ({ from, to, locationId, currency }: Scope) => ({
  p_from: from,
  p_to: to,
  ...(locationId ? { p_location_id: locationId } : { p_currency: currency }),
});
export const getReport = (scope: Scope) => call((c) => c.rpc("get_report", params(scope)), Report);

export type ReportTable = "days" | "dishes" | "stock";
export const exportReport = (table: ReportTable, scope: Scope) =>
  call((c) => c.rpc("export_report", { p_table: table, ...params(scope) }), z.string());
