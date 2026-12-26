"use client";

import { useState } from "react";
import { ErrorNote, useAction } from "@/components/shared/use-action";
import { useLoad } from "@/components/shared/use-load";
import { DAY_NAMES } from "@/features/locations/hours";
import { checkPeriod, daysBetween, toPeak, toSpans } from "@/features/reports/report";
import { addDays, localToday } from "@/features/reservations/request";
import { formatAmount } from "@/features/stock/amount";
import {
  exportReport,
  getReport,
  type Report,
  type ReportTable,
  type Scope,
  type Totals,
} from "@/lib/api/reports";
import { formatMinor } from "@/lib/money";
import { Columns } from "./columns";
import { CONTROL, describe, Field, Panel, QuietButton, Saved } from "./controls";
import { can, NotForRole, useWorkspace } from "./workspace";

const PERIODS = [
  ["7", "Last 7 days"],
  ["28", "Last 28 days"],
  ["90", "Last 90 days"],
  ["own", "Choose dates"],
] as const;
const METHODS = {
  card: "Card, simulated",
  cash: "Cash, simulated",
  online: "Online, simulated",
  voucher: "Voucher",
};
const CHANNELS = {
  online: "Website, for pickup",
  table: "Guest at the table",
  staff: "Staff at the till",
};
const HEAD = "px-2 py-2 font-semibold";
const CELL = "px-2 py-2 text-right tabular-nums";

const number = new Intl.NumberFormat("en-GB");
const percent = (value: number | null) =>
  value === null
    ? "N/A"
    : new Intl.NumberFormat("en-GB", { style: "percent", maximumFractionDigits: 1 }).format(value);
const dayName = (date: string, options: Intl.DateTimeFormatOptions) =>
  new Intl.DateTimeFormat("en-GB", { timeZone: "UTC", ...options }).format(
    new Date(`${date}T00:00:00Z`),
  );
const short = (date: string) => dayName(date, { day: "numeric", month: "short" });
const long = (date: string) =>
  dayName(date, { weekday: "short", day: "numeric", month: "short", year: "numeric" });

export function AnalyticsPage() {
  const { branch } = useWorkspace();
  if (!can(branch, "reports.read")) {
    return <NotForRole title="Reports" who="Only owners and managers can see them." />;
  }
  return <Reports key={branch.location_id} />;
}

function Reports() {
  const { branch, branches, version } = useWorkspace();
  const [period, setPeriod] = useState("28");
  const [today] = useState(() => localToday(branch.time_zone, new Date()));
  const [own, setOwn] = useState({ from: addDays(today, -27), to: today });
  const [where, setWhere] = useState(branch.location_id);

  const allowed = branches.filter((item) => can(item, "reports.read"));
  const groups = (["GBP", "EUR"] as const)
    .map((currency) => ({ currency, items: allowed.filter((item) => item.currency === currency) }))
    .filter(({ items }) => items.length > 1);
  const dates = period === "own" ? own : { from: addDays(today, 1 - Number(period)), to: today };
  const problem = checkPeriod(dates.from, dates.to);
  const place = allowed.find((item) => item.location_id === where);
  const scope: Scope = {
    ...dates,
    locationId: place?.location_id ?? null,
    currency: place?.currency ?? (where as Scope["currency"]),
  };

  // Dates that cannot be used keep the last good report on the page.
  const [good, setGood] = useState(scope);
  const wanted = problem ? good : scope;
  if (!problem && JSON.stringify(good) !== JSON.stringify(scope)) setGood(scope);
  const key = `${JSON.stringify(wanted)} ${version}`;
  const { data, error } = useLoad(key, async () => ({
    key,
    scope: wanted,
    report: await getReport(wanted),
  }));
  const old = data?.key !== key || problem !== null;
  return (
    <>
      <h1 className="text-2xl font-bold">Reports</h1>
      <p className="mt-2 max-w-[65ch]">
        Counted from the bookings, orders, payments and stock at this moment. A day is a day on the
        restaurant&apos;s own clock. Payments are simulated.
      </p>
      <div className="mt-5 flex flex-wrap items-start gap-4">
        <Field id="period" label="Period">
          <select
            {...describe("period")}
            className={CONTROL}
            value={period}
            onChange={(event) => setPeriod(event.target.value)}
          >
            {PERIODS.map(([value, label]) => (
              <option key={value} value={value}>
                {label}
              </option>
            ))}
          </select>
        </Field>
        {period === "own" && (
          <>
            <Field id="from" label="First day">
              <input
                {...describe("from")}
                type="date"
                className={CONTROL}
                value={own.from}
                onChange={(event) => setOwn({ ...own, from: event.target.value })}
              />
            </Field>
            <Field id="to" label="Last day" error={problem ?? undefined}>
              <input
                {...describe("to", problem ?? undefined)}
                type="date"
                className={CONTROL}
                value={own.to}
                onChange={(event) => setOwn({ ...own, to: event.target.value })}
              />
            </Field>
          </>
        )}
        <Field id="where" label="Restaurants">
          <select
            {...describe("where")}
            className={CONTROL}
            value={where}
            onChange={(event) => setWhere(event.target.value)}
          >
            {allowed.map((item) => (
              <option key={item.location_id} value={item.location_id}>
                {item.city}
              </option>
            ))}
            {groups.map(({ currency, items }) => (
              <option key={currency} value={currency}>
                All {items.length} in {currency === "GBP" ? "pounds" : "euros"}
              </option>
            ))}
          </select>
        </Field>
      </div>
      <ErrorNote error={error} />
      {!data && !error && (
        <p role="status" className="mt-6">
          Counting
        </p>
      )}
      {data && (
        <div
          aria-busy={old && !error}
          data-testid="report"
          className={`mt-6 grid grid-cols-1 gap-6 ${old ? "opacity-60" : ""}`}
        >
          <Sheet report={data.report} scope={data.scope} />
        </div>
      )}
    </>
  );
}

function Sheet({ report, scope }: { report: Report; scope: Scope }) {
  const { totals, currency } = report;
  const money = (minor: number) => formatMinor(minor, currency);
  const axis = (minor: number) =>
    new Intl.NumberFormat("en-GB", {
      style: "currency",
      currency,
      maximumFractionDigits: 0,
      ...(Math.abs(minor) >= 1_000_000 && { notation: "compact" }),
    }).format(minor / 100);
  const spans = toSpans(report.days);
  const weekly = spans.length < report.days.length;
  const columns = (value: (span: (typeof spans)[number]) => number) =>
    spans.map((span) => ({
      key: span.from,
      short: short(span.from),
      long: span.from === span.to ? long(span.from) : `${short(span.from)} to ${long(span.to)}`,
      value: value(span),
    }));
  const each = weekly ? "week" : "day";
  const empty = totals.bookings + totals.cancelled + totals.missed + totals.orders === 0;
  return (
    <>
      <Numbers totals={totals} money={money} />
      {empty && totals.taken === 0 ? (
        <Panel title="Nothing to show yet">
          <p className="mt-2">
            There were no bookings, orders or payments between {long(scope.from)} and{" "}
            {long(scope.to)}. Choose another period or restaurant.
          </p>
        </Panel>
      ) : (
        <>
          <div className="grid gap-6 xl:grid-cols-2">
            <Panel title={`Money taken by ${each}`}>
              <Columns
                label={`Money taken by ${each}`}
                columns={columns((span) => span.money)}
                format={money}
                axis={axis}
                summary={`${money(totals.taken - totals.returned)} in ${daysBetween(scope.from, scope.to)} days, after refunds`}
              />
            </Panel>
            <Panel title={`Guests by ${each}`}>
              <Columns
                label={`Guests by ${each}`}
                columns={columns((span) => span.guests)}
                format={(value) => `${number.format(value)} ${value === 1 ? "guest" : "guests"}`}
                axis={(value) => number.format(value)}
                summary={`${number.format(totals.guests)} guests in ${number.format(totals.bookings)} bookings`}
              />
            </Panel>
          </div>
          {weekly && (
            <p className="-mt-3 text-stone">
              Weeks start on Monday. The first and the last week can be shorter.
            </p>
          )}
          <Peak report={report} />
          <div className="grid items-start gap-6 xl:grid-cols-2">
            <Dishes report={report} money={money} />
            <div className="grid min-w-0 gap-6">
              <Channels report={report} />
              <Methods report={report} money={money} />
            </div>
          </div>
        </>
      )}
      <Stock report={report} />
      {report.places.length > 1 && <Places report={report} money={money} />}
      <Daily report={report} money={money} />
      <Exports scope={scope} />
      <How />
    </>
  );
}

function Numbers({ totals, money }: { totals: Totals; money: (minor: number) => string }) {
  const items = [
    ["Money taken", money(totals.taken - totals.returned), `${money(totals.returned)} given back`],
    ["Guests", number.format(totals.guests), `${number.format(totals.bookings)} bookings`],
    [
      "Tables in use",
      percent(totals.occupancy),
      totals.occupancy === null ? "No open hours in this period" : "of the open table time",
    ],
    [
      "Cancelled",
      percent(totals.cancelRate),
      `${number.format(totals.cancelled)} bookings, and ${number.format(totals.missed)} no\u2011shows`,
    ],
    [
      "Average order",
      totals.average === null ? "N/A" : money(totals.average),
      `${number.format(totals.finished)} finished orders`,
    ],
  ] as const;
  return (
    <dl className="grid border border-hairline bg-white sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-5">
      {items.map(([label, value, note]) => (
        <div
          key={label}
          className="border-hairline px-4 py-4 max-sm:border-b max-sm:last:border-0 md:px-5"
        >
          <dt className="text-stone">{label}</dt>
          <dd className="mt-1 text-2xl font-semibold">{value}</dd>
          <dd className="text-stone">{note}</dd>
        </div>
      ))}
    </dl>
  );
}

/** A table of guests, with darker cells for busier hours. The numbers are in the cells. */
function Peak({ report }: { report: Report }) {
  const peak = toPeak(report.peak);
  if (!peak) return null;
  const steps = ["", "bg-pine/12", "bg-pine/28", "bg-pine/75 text-white", "bg-pine text-white"];
  return (
    <Panel title="When guests arrive">
      <p className="mt-1 text-stone">
        Guests by day of the week and hour of arrival. Darker means busier.
      </p>
      <div className="mt-3 overflow-x-auto" tabIndex={0} role="group" aria-label="Arrivals table">
        <table className="w-full border-separate border-spacing-0.5">
          <caption className="sr-only">Guests by day of the week and hour of arrival</caption>
          <thead>
            <tr>
              <td />
              {peak.hours.map((hour) => (
                <th key={hour} scope="col" className="min-w-9 pb-1 text-sm font-normal text-stone">
                  {String(hour).padStart(2, "0")}:00
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {peak.rows.map(({ weekday, cells }) => (
              <tr key={weekday}>
                <th scope="row" className="pr-3 text-left font-normal">
                  <span aria-hidden="true">{DAY_NAMES[weekday]!.slice(0, 3)}</span>
                  <span className="sr-only">{DAY_NAMES[weekday]}</span>
                </th>
                {cells.map((guests, index) => (
                  <td
                    key={peak.hours[index]}
                    className={`h-9 text-center tabular-nums ${guests === 0 ? "bg-paper text-stone" : steps[Math.ceil((guests / peak.most) * 4)]}`}
                  >
                    {guests}
                  </td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </Panel>
  );
}

function Bars({
  caption,
  heads,
  rows,
}: {
  caption: string;
  heads: readonly [string, string, string?];
  rows: readonly { name: string; value: number; extra?: string }[];
}) {
  const most = Math.max(1, ...rows.map((row) => row.value));
  return (
    <table className="mt-2 w-full">
      <caption className="sr-only">{caption}</caption>
      <thead>
        <tr className="border-b border-hairline text-left">
          <th scope="col" className="py-2 font-semibold">
            {heads[0]}
          </th>
          <th scope="col" className={`${HEAD} text-right`}>
            {heads[1]}
          </th>
          {heads[2] && (
            <th scope="col" className={`${HEAD} pr-0 text-right`}>
              {heads[2]}
            </th>
          )}
        </tr>
      </thead>
      <tbody>
        {rows.map(({ name, value, extra }) => (
          <tr key={name}>
            <th scope="row" className="w-full py-2 text-left font-normal">
              {name}
              <span
                aria-hidden="true"
                className="mt-1 block h-2 rounded-r-[4px] bg-pine"
                style={{ width: `${(value / most) * 100}%` }}
              />
            </th>
            <td className={`${CELL} align-top`}>{number.format(value)}</td>
            {extra && <td className={`${CELL} pr-0 align-top`}>{extra}</td>}
          </tr>
        ))}
      </tbody>
    </table>
  );
}

function Dishes({ report, money }: { report: Report; money: (minor: number) => string }) {
  return (
    <Panel title="Most ordered dishes">
      {report.dishes.length === 0 ? (
        <p className="mt-2">No dish was ordered in this period.</p>
      ) : (
        <Bars
          caption="Most ordered dishes"
          heads={["Dish", "Sold", "Amount"]}
          rows={report.dishes.map(({ name, quantity, amount }) => ({
            name,
            value: quantity,
            extra: money(amount),
          }))}
        />
      )}
    </Panel>
  );
}

function Channels({ report }: { report: Report }) {
  return (
    <Panel title="How orders came in">
      {report.channels.length === 0 ? (
        <p className="mt-2">There were no orders in this period.</p>
      ) : (
        <Bars
          caption="Orders by the way they came in"
          heads={["From", "Orders"]}
          rows={report.channels.map(({ channel, orders }) => ({
            name: CHANNELS[channel],
            value: orders,
          }))}
        />
      )}
      {report.totals.ordersCancelled > 0 && (
        <p className="mt-2 text-stone">
          Not counted: {number.format(report.totals.ordersCancelled)} cancelled or refused.
        </p>
      )}
    </Panel>
  );
}

function Methods({ report, money }: { report: Report; money: (minor: number) => string }) {
  return (
    <Panel title="How guests paid">
      {report.methods.length === 0 ? (
        <p className="mt-2">There were no payments in this period.</p>
      ) : (
        <Table
          caption="Payments and refunds by method"
          heads={["Method", "Paid", "Given back"]}
          rows={report.methods.map(({ method, taken, returned }) => [
            METHODS[method],
            money(taken),
            money(returned),
          ])}
        />
      )}
    </Panel>
  );
}

function Stock({ report }: { report: Report }) {
  const several = report.places.length > 1;
  return (
    <Panel title="Low stock and waste">
      {report.stock.length === 0 ? (
        <p className="mt-2">Nothing is low now, and no waste was recorded in this period.</p>
      ) : (
        <Table
          caption="Ingredients that are low now or were wasted in this period"
          heads={["Ingredient", "Wasted", "Used by orders", "In stock now", "Level"]}
          rows={report.stock.map((item) => [
            several ? `${item.name}, ${item.city}` : item.name,
            formatAmount(item.wasted, item.unit),
            formatAmount(item.used, item.unit),
            formatAmount(item.balance, item.unit),
            item.low ? "Low" : "Enough",
          ])}
        />
      )}
    </Panel>
  );
}

const figureCells = (figures: Totals, money: (minor: number) => string) => [
  number.format(figures.bookings),
  number.format(figures.guests),
  percent(figures.occupancy),
  number.format(figures.cancelled),
  number.format(figures.missed),
  number.format(figures.orders),
  figures.average === null ? "N/A" : money(figures.average),
  money(figures.taken),
  money(figures.returned),
];
const FIGURE_HEADS = [
  "Bookings",
  "Guests",
  "Tables in use",
  "Cancelled",
  "No-shows",
  "Orders",
  "Average order",
  "Paid",
  "Given back",
];

function Places({ report, money }: { report: Report; money: (minor: number) => string }) {
  return (
    <Panel title="Restaurants side by side">
      <Table
        caption="Restaurants side by side"
        heads={["Restaurant", ...FIGURE_HEADS]}
        rows={report.places.map((place) => [place.city, ...figureCells(place, money)])}
      />
    </Panel>
  );
}

function Daily({ report, money }: { report: Report; money: (minor: number) => string }) {
  return (
    <details className="min-w-0 border border-hairline bg-white px-4 md:px-5">
      <summary className="flex min-h-12 items-center text-lg font-semibold underline underline-offset-4">
        Every day as a table
      </summary>
      <div className="pb-4">
        <Table
          caption="Figures by day"
          heads={["Day", ...FIGURE_HEADS]}
          rows={report.days.map((day) => [long(day.day), ...figureCells(day, money)])}
        />
      </div>
    </details>
  );
}

function Table({
  caption,
  heads,
  rows,
}: {
  caption: string;
  heads: readonly string[];
  rows: readonly (readonly string[])[];
}) {
  return (
    <div className="overflow-x-auto" tabIndex={0} role="group" aria-label={`${caption}, table`}>
      <table className="mt-2 w-full">
        <caption className="sr-only">{caption}</caption>
        <thead>
          <tr className="border-b border-charcoal align-bottom">
            {heads.map((head, index) => (
              <th
                key={head}
                scope="col"
                className={`${HEAD} ${index === 0 ? "pl-0 text-left" : "text-right whitespace-nowrap"}`}
              >
                {head}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {rows.map((row) => (
            <tr key={row[0]} className="border-b border-hairline last:border-0">
              <th
                scope="row"
                className="py-2 pr-2 text-left font-normal sm:whitespace-nowrap max-sm:min-w-28"
              >
                {row[0]}
              </th>
              {row.slice(1).map((cell, index) => (
                <td key={heads[index + 1]} className={`${CELL} whitespace-nowrap`}>
                  {cell}
                </td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

const FILES: readonly [ReportTable, string][] = [
  ["days", "Figures by day"],
  ["dishes", "All dishes"],
  ["stock", "All ingredients"],
];
function Exports({ scope }: { scope: Scope }) {
  const { run, busy, error } = useAction();
  const [said, setSaid] = useState("");
  const save = (table: ReportTable, name: string) => {
    setSaid("");
    void run(async () => {
      const text = await exportReport(table, scope);
      const link = document.createElement("a");
      // The mark at the start makes spreadsheets read accents correctly.
      link.href = URL.createObjectURL(new Blob(["\uFEFF", text], { type: "text/csv" }));
      link.download = `maison-ember-${table}-${scope.from}-to-${scope.to}.csv`;
      link.click();
      setTimeout(() => URL.revokeObjectURL(link.href), 10_000);
      setSaid(`${name}: the file is ready.`);
    });
  };
  return (
    <Panel title="Files for a spreadsheet">
      <p className="mt-1 text-stone">
        CSV files of the period and restaurants above, without guest names. Each download is kept in
        the record of changes.
      </p>
      <div className="mt-3 flex flex-wrap gap-3">
        {FILES.map(([table, name]) => (
          <QuietButton key={table} disabled={busy} onClick={() => save(table, name)}>
            Download {name.toLowerCase()}
          </QuietButton>
        ))}
      </div>
      <ErrorNote error={error} />
      <Saved>{said}</Saved>
    </Panel>
  );
}

function How() {
  return (
    <Panel title="How these numbers are made">
      <ul className="mt-2 grid max-w-[75ch] list-disc gap-1.5 pl-5">
        <li>
          Bookings and guests are counted on the day of the visit, orders on the day they were made,
          and payments and refunds on the day they happened.
        </li>
        <li>
          Tables in use: the booked time of all tables, divided by the time those tables could be
          used. Closed dates and blocked tables are left out. Past days use today&apos;s opening
          hours and tables.
        </li>
        <li>The size of a group does not change the tables in use. It is counted under guests.</li>
        <li>Cancelled: cancelled bookings, divided by all bookings of the period, kept or not.</li>
        <li>Average order: finished orders only, with tax and after discounts.</li>
        <li>
          Payments by voucher count when the voucher is used. Selling a voucher is not counted.
        </li>
        <li>Pounds and euros are never added together.</li>
      </ul>
    </Panel>
  );
}
