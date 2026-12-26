"use client";

import { useState } from "react";
import { ErrorNote, useAction } from "@/components/shared/use-action";
import { useLoad } from "@/components/shared/use-load";
import { guestCount, instantOf, localAt } from "@/features/reservations/request";
import { blockTables, type FloorTable, getFloor, releaseBlock } from "@/lib/api/staff-bookings";
import { BookingDrawer } from "./booking-detail";
import { STATUS_NAMES } from "./booking-words";
import { CONTROL, describe, Field, QuietButton } from "./controls";
import { Drawer } from "./drawer";
import { ArrangeFloor, TableForm } from "./floor-edit";
import { useTick } from "@/components/shared/use-tick";
import { can, NotForRole, useWorkspace } from "./workspace";

export const GRID = { columns: 24, rows: 14 };

export function FloorPage() {
  const { branch } = useWorkspace();
  if (!can(branch, "floor.read")) {
    return <NotForRole title="Floor" who="Your role does not include the floor plan." />;
  }
  return <FloorView key={branch.location_id} />;
}

type State = "free" | "seated" | "booked" | "clearing" | "blocked" | "off";
const LOOKS: Record<State, string> = {
  free: "border border-charcoal bg-white",
  seated: "border border-charcoal bg-pine text-white",
  booked: "border-2 border-charcoal bg-crease",
  clearing: "turnover border border-charcoal",
  blocked: "border border-dashed border-stone bg-paper",
  off: "border border-dotted border-stone bg-paper text-stone",
};
const STATES: Record<State, string> = {
  free: "Free",
  seated: "Seated",
  booked: "Booked",
  clearing: "Being cleared",
  blocked: "Blocked",
  off: "Not in use",
};

const stateOf = (table: FloorTable): State =>
  !table.active
    ? "off"
    : table.block
      ? "blocked"
      : !table.booking
        ? "free"
        : table.turnover
          ? "clearing"
          : table.booking.status === "seated"
            ? "seated"
            : "booked";

function FloorView() {
  const { branch, version } = useWorkspace();
  const zone = branch.time_zone;
  const tick = useTick();
  // Empty means now.
  const [chosen, setChosen] = useState("");
  const [open, setOpen] = useState<{ table: string } | { booking: string } | null>(null);
  const at = chosen ? instantOf(chosen.slice(0, 10), chosen.slice(11, 16), zone) : null;
  const { data, error } = useLoad(
    `${branch.location_id} ${version} ${at?.getTime() ?? `now ${tick}`}`,
    () => getFloor(branch.location_id, at?.toISOString() ?? null),
  );
  const edits = can(branch, "reservations.write");
  const local = localAt(data?.at ?? tick, zone);
  const clock = (instant: string) => localAt(instant, zone).time;
  const table =
    open && "table" in open ? data?.tables.find((item) => item.id === open.table) : undefined;

  const describeTable = (item: FloorTable) => {
    const state = stateOf(item);
    if (state === "free") return item.nextAt ? `Free until ${clock(item.nextAt)}` : "Free";
    if (state === "blocked")
      return `Blocked until ${clock(item.block!.endsAt)}: ${item.block!.reason}`;
    if (state === "off") return "Not in use";
    const { name, guests, freeAt, status } = item.booking!;
    if (state === "clearing") return `Being cleared until ${clock(freeAt)}`;
    return `${STATUS_NAMES[status]}: ${name}, ${guestCount(guests)}, until ${clock(item.booking!.endsAt)}`;
  };

  return (
    <>
      <h1 className="text-2xl font-bold">Floor, {branch.city}</h1>
      <div className="mt-5 flex flex-wrap items-end gap-x-5 gap-y-3">
        <div>
          <label htmlFor="at" className="mb-1.5 block font-semibold">
            Show the floor at
          </label>
          <input
            id="at"
            type="datetime-local"
            value={chosen || `${local.date}T${local.time}`}
            onChange={(event) => setChosen(event.target.value)}
            className={CONTROL}
          />
        </div>
        <button
          type="button"
          disabled={!chosen}
          onClick={() => setChosen("")}
          className="link min-h-11 disabled:text-stone disabled:no-underline"
        >
          {chosen ? "Back to now" : "Showing now"}
        </button>
      </div>
      <div className="mt-5 grid gap-6">
        <ErrorNote error={error} />
        {!data && !error && <p role="status">Loading the floor</p>}
        {data?.closure && (
          <p className="border-l-3 border-ember pl-4">Closed at this time: {data.closure}</p>
        )}
        {data?.areas.map((area) => {
          const tables = data.tables.filter((item) => item.areaId === area.id);
          return (
            <section
              key={area.id}
              aria-labelledby={`area-${area.id}`}
              className="border border-hairline bg-white"
            >
              <h2
                id={`area-${area.id}`}
                className="border-b border-hairline px-4 py-3 text-lg font-semibold md:px-5"
              >
                {area.name}
              </h2>
              {tables.length === 0 && (
                <p className="px-4 py-3 text-stone md:px-5">No tables here.</p>
              )}
              {tables.length > 0 && (
                <div className="grid xl:grid-cols-[minmax(0,3fr)_minmax(20rem,2fr)]">
                  {/* The list says everything the plan shows, so assistive technology reads it once. */}
                  <div
                    aria-hidden
                    className="hidden self-start p-4 md:block md:p-5 xl:sticky xl:top-0"
                  >
                    <Plan tables={tables} />
                  </div>
                  <ul className="xl:border-l xl:border-hairline">
                    {tables.map((item) => (
                      <li
                        key={item.id}
                        className="flex gap-4 border-b border-hairline px-4 py-1.5 last:border-0 md:px-5"
                      >
                        <p className="w-14 shrink-0 py-1.5">
                          {edits ? (
                            <button
                              type="button"
                              aria-label={`Table ${item.code}`}
                              onClick={() => setOpen({ table: item.id })}
                              className="link min-h-6 font-semibold"
                            >
                              {item.code}
                            </button>
                          ) : (
                            <strong className="font-semibold">{item.code}</strong>
                          )}
                        </p>
                        <p className="min-w-0 flex-1 py-1.5 break-words">
                          {describeTable(item)}
                          <span className="block text-stone">
                            {item.min === item.max ? item.max : `${item.min} to ${item.max}`} guests
                            {!item.autoBook && item.active && ", not booked online"}
                          </span>
                        </p>
                      </li>
                    ))}
                  </ul>
                </div>
              )}
            </section>
          );
        })}
        {data && data.tables.length > 0 && <Legend />}
        {data && can(branch, "branch.write") && <ArrangeFloor floor={data} />}
      </div>
      {table && data && (
        <Drawer title={`Table ${table.code}`} onClose={() => setOpen(null)}>
          <div className="grid gap-7">
            <div>
              <p className="text-lg">{describeTable(table)}</p>
              {table.booking && (
                <QuietButton
                  className="mt-3"
                  onClick={() => setOpen({ booking: table.booking!.id })}
                >
                  Open the booking
                </QuietButton>
              )}
            </div>
            <Block key={`${table.id} ${table.block?.id}`} table={table} at={data.at} />
            {can(branch, "branch.write") && (
              <section aria-labelledby="edit-table">
                <h3 id="edit-table" className="mb-3 text-lg font-semibold">
                  Edit the table
                </h3>
                <TableForm key={table.version} areas={data.areas} table={table} />
              </section>
            )}
          </div>
        </Drawer>
      )}
      {open && "booking" in open && (
        <BookingDrawer id={open.booking} onClose={() => setOpen(null)} />
      )}
    </>
  );
}

function Plan({ tables }: { tables: readonly FloorTable[] }) {
  return (
    <div
      className="relative w-full border border-hairline bg-paper"
      style={{ aspectRatio: `${GRID.columns} / ${GRID.rows}` }}
    >
      {tables.map((table) => {
        const round = table.shape === "round";
        const width = round ? 2.4 : table.max <= 4 ? 3.4 : table.max <= 6 ? 4.6 : 6;
        const height = round ? 2.4 : 2;
        return (
          <div
            key={table.id}
            className={`absolute flex items-center justify-center overflow-hidden text-sm font-semibold ${round ? "rounded-full" : "rounded-control"} ${LOOKS[stateOf(table)]}`}
            style={{
              left: `${(Math.min(table.x, GRID.columns - width) / GRID.columns) * 100}%`,
              top: `${(Math.min(table.y, GRID.rows - height) / GRID.rows) * 100}%`,
              width: `${(width / GRID.columns) * 100}%`,
              height: `${(height / GRID.rows) * 100}%`,
            }}
          >
            <span className={stateOf(table) === "clearing" ? "bg-white px-1" : ""}>
              {table.code}
            </span>
          </div>
        );
      })}
    </div>
  );
}

function Legend() {
  return (
    <ul aria-hidden className="hidden flex-wrap gap-x-6 gap-y-1 md:flex">
      {(Object.keys(STATES) as State[]).map((state) => (
        <li key={state} className="flex items-center gap-2">
          <span className={`inline-block h-4 w-6 ${LOOKS[state]}`} />
          {STATES[state]}
        </li>
      ))}
    </ul>
  );
}

function Block({ table, at }: { table: FloorTable; at: string }) {
  const { branch, change } = useWorkspace();
  const { run, busy, error } = useAction();
  const zone = branch.time_zone;
  const errors = error?.fieldErrors ?? {};
  const field = (instant: number) => {
    const local = localAt(instant, zone);
    return `${local.date}T${local.time}`;
  };
  const read = (value: FormDataEntryValue | null) => {
    const text = String(value ?? "");
    return /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}/.test(text)
      ? instantOf(text.slice(0, 10), text.slice(11, 16), zone).toISOString()
      : "";
  };
  if (table.block) {
    const { id } = table.block;
    return (
      <div className="grid justify-items-start gap-3">
        <ErrorNote error={error} />
        <QuietButton
          disabled={busy}
          onClick={() => void run(() => change(() => releaseBlock(branch.location_id, id)))}
        >
          Lift the block
        </QuietButton>
      </div>
    );
  }
  if (!table.active) return null;
  const start = Date.parse(at);
  return (
    <section aria-labelledby="block-title">
      <h3 id="block-title" className="text-lg font-semibold">
        Block the table
      </h3>
      <form
        noValidate
        className="mt-3 grid gap-4 sm:grid-cols-2"
        onSubmit={(event) => {
          event.preventDefault();
          const form = new FormData(event.currentTarget);
          void run(() =>
            change(() =>
              blockTables(
                branch.location_id,
                [table.id],
                read(form.get("from")),
                read(form.get("to")),
                String(form.get("reason")),
              ),
            ),
          );
        }}
      >
        <Field id="block-from" label="From" error={errors.from}>
          <input
            {...describe("block-from", errors.from)}
            name="from"
            type="datetime-local"
            defaultValue={field(start)}
            className={CONTROL}
          />
        </Field>
        <Field id="block-to" label="To" error={errors.to}>
          <input
            {...describe("block-to", errors.to)}
            name="to"
            type="datetime-local"
            defaultValue={field(start + 7_200_000)}
            className={CONTROL}
          />
        </Field>
        <div className="sm:col-span-2">
          <Field id="block-reason" label="Reason" error={errors.reason}>
            <input
              {...describe("block-reason", errors.reason)}
              name="reason"
              maxLength={120}
              className={CONTROL}
            />
          </Field>
        </div>
        <div className="grid justify-items-start gap-3 sm:col-span-2">
          <ErrorNote error={error?.code === "invalid" ? null : error} />
          <QuietButton type="submit" disabled={busy}>
            Block the table
          </QuietButton>
        </div>
      </form>
    </section>
  );
}
