"use client";

import { useState } from "react";
import { ErrorNote, useAction } from "@/components/shared/use-action";
import { useLoad } from "@/components/shared/use-load";
import { guestCount, localAt } from "@/features/reservations/request";
import { getLocation } from "@/lib/api/locations";
import {
  addReservation,
  type BookingSummary,
  type Diary,
  findStaffTimes,
  type Floor,
  getFloor,
  listReservations,
  moveReservation,
} from "@/lib/api/staff-bookings";
import { isOpen } from "./booking-words";
import { CONTROL, describe, Field, QuietButton } from "./controls";
import { useWorkspace } from "./workspace";

const MINUTE = 60_000;

/** Tables and groups with enough seats, and whether something else uses them at that time. */
function tableChoices(
  floor: Floor,
  diary: Diary,
  guests: number,
  start: string,
  minutes: number,
  except?: string,
) {
  const from = Date.parse(start);
  const to = from + minutes * MINUTE;
  const used = new Set<string>();
  const mark = (item: { startsAt: string; tables: { id: string }[] }, end: string) => {
    if (Date.parse(item.startsAt) < to && Date.parse(end) > from) {
      for (const table of item.tables) used.add(table.id);
    }
  };
  for (const booking of diary.reservations) {
    if (booking.id !== except && isOpen(booking)) mark(booking, booking.freeAt);
  }
  for (const block of diary.blocks) mark(block, block.endsAt);
  const tables = new Map(floor.tables.filter((t) => t.active).map((table) => [table.id, table]));
  const single = [...tables.values()].map((table) => ({
    ids: [table.id],
    max: table.max,
    label: table.code,
  }));
  const joined = floor.groups
    .filter((group) => group.tableIds.every((id) => tables.has(id)))
    .map((group) => ({
      ids: group.tableIds,
      max: group.max,
      label: group.tableIds
        .map((id) => tables.get(id)!.code)
        .sort()
        .join(" and "),
    }));
  return [...single, ...joined]
    .filter((choice) => choice.max >= guests)
    .map((choice) => ({ ...choice, taken: choice.ids.some((id) => used.has(id)) }));
}

/** Adds a booking, seats a walk-in or moves an existing booking. */
export function BookingForm({
  kind,
  date: firstDate,
  booking,
  onDone,
}: {
  kind: "add" | "walk-in" | "move";
  date: string;
  booking?: BookingSummary;
  onDone: (id: string) => void;
}) {
  const { branch, change } = useWorkspace();
  const id = branch.location_id;
  const walkIn = kind === "walk-in";
  const [now] = useState(() => new Date().toISOString());
  const [key] = useState(() => crypto.randomUUID());
  const [date, setDate] = useState(firstDate);
  const [guests, setGuests] = useState(String(booking?.guests ?? 2));
  const [time, setTime] = useState(booking?.startsAt ?? "");
  const [table, setTable] = useState("");
  const { run, busy, error } = useAction();
  const errors = error?.fieldErrors ?? {};
  const party = Number(guests);
  const ready = date !== "" && Number.isInteger(party) && party > 0;

  const { data, error: loadError } = useLoad(`${date} ${ready ? party : ""} ${error?.code}`, () =>
    Promise.all([
      ready && !walkIn ? findStaffTimes(id, date, party, booking?.id) : null,
      date ? listReservations(id, date, 1) : null,
      getFloor(id, null),
      getLocation(id),
    ]),
  );
  const [offer, diary, floor, settings] = data ?? [];
  const slots = (offer?.times ?? []).filter(
    (slot) => localAt(slot.startsAt, branch.time_zone).date === date,
  );
  const keepsTime =
    booking &&
    localAt(booking.startsAt, branch.time_zone).date === date &&
    !slots.some((slot) => slot.startsAt === booking.startsAt);
  const known = keepsTime
    ? [
        {
          startsAt: booking.startsAt,
          label: localAt(booking.startsAt, branch.time_zone).time,
          available: true,
        },
        ...slots,
      ]
    : slots;
  const start = walkIn ? now : known.some((slot) => slot.startsAt === time) ? time : "";
  const choices =
    floor && diary && settings && start && ready
      ? tableChoices(
          floor,
          diary,
          party,
          start,
          settings.seating_minutes + settings.turnover_minutes,
          booking?.id,
        )
      : [];
  const chosen = choices.find((choice) => choice.ids.join() === table);
  const current = new Map(floor?.tables.map((item) => [item.id, item.code]));

  return (
    <form
      noValidate
      className="grid gap-5"
      onSubmit={(event) => {
        event.preventDefault();
        const form = new FormData(event.currentTarget);
        const text = (name: string) => String(form.get(name) ?? "");
        let id2 = booking?.id ?? "";
        void run(() =>
          change(async () => {
            const tableIds = chosen?.ids ?? null;
            if (booking) await moveReservation(booking, start, party, tableIds);
            else {
              id2 = await addReservation(id, {
                startsAt: walkIn ? null : start || null,
                guests: party,
                name: text("name"),
                email: text("email"),
                phone: text("phone"),
                note: text("note"),
                tableIds,
                walkIn,
                key,
              });
            }
          }),
        ).then((done) => done && onDone(id2));
      }}
    >
      <div className="grid gap-5 sm:grid-cols-2">
        {!walkIn && (
          <Field id="booking-date" label="Date" error={errors.date}>
            <input
              {...describe("booking-date", errors.date)}
              type="date"
              value={date}
              onChange={(event) => setDate(event.target.value)}
              className={CONTROL}
            />
          </Field>
        )}
        <Field id="booking-guests" label="Guests" error={errors.guests}>
          <input
            {...describe("booking-guests", errors.guests)}
            type="number"
            min={1}
            max={30}
            value={guests}
            onChange={(event) => setGuests(event.target.value)}
            className={CONTROL}
          />
        </Field>
        {!walkIn && (
          <Field
            id="booking-time"
            label="Time"
            error={errors.time}
            help={offer && known.length === 0 ? "No service on this date." : undefined}
          >
            <select
              {...describe("booking-time", errors.time, offer !== undefined && known.length === 0)}
              value={start}
              onChange={(event) => setTime(event.target.value)}
              className={CONTROL}
            >
              <option value="">Choose a time</option>
              {known.map((slot) => (
                <option key={slot.startsAt} value={slot.startsAt}>
                  {slot.label}
                  {slot.available ? "" : ", full"}
                </option>
              ))}
            </select>
          </Field>
        )}
        <Field id="booking-table" label="Table" error={errors.table}>
          <select
            {...describe("booking-table", errors.table)}
            value={chosen ? table : ""}
            onChange={(event) => setTable(event.target.value)}
            className={CONTROL}
          >
            <option value="">Smallest free table</option>
            {choices.map((choice) => (
              <option key={choice.ids.join()} value={choice.ids.join()}>
                {choice.label}, up to {choice.max}
                {choice.taken ? ", taken" : ""}
              </option>
            ))}
          </select>
        </Field>
      </div>
      {booking && (
        <p className="text-stone">
          Now {guestCount(booking.guests)} at {localAt(booking.startsAt, branch.time_zone).time}
          {booking.tables.length > 0 &&
            `, ${booking.tables.map((item) => current.get(item.id) ?? item.code).join(" and ")}`}
          . Nothing changes unless the new time and table are free.
        </p>
      )}
      {!booking && (
        <>
          <Field
            id="name"
            label={walkIn ? "Name, optional" : "Guest name"}
            help="Use invented names. This restaurant is fictional."
            error={errors.name}
          >
            <input
              {...describe("name", errors.name, true)}
              name="name"
              maxLength={80}
              autoComplete="off"
              className={CONTROL}
            />
          </Field>
          {!walkIn && (
            <div className="grid gap-5 sm:grid-cols-2">
              <Field id="email" label="Email, optional" error={errors.email}>
                <input
                  {...describe("email", errors.email)}
                  name="email"
                  type="email"
                  autoComplete="off"
                  className={CONTROL}
                />
              </Field>
              <Field id="phone" label="Phone, optional" error={errors.phone}>
                <input
                  {...describe("phone", errors.phone)}
                  name="phone"
                  type="tel"
                  autoComplete="off"
                  className={CONTROL}
                />
              </Field>
            </div>
          )}
          <Field id="note" label="Note, optional" error={errors.note}>
            <textarea
              {...describe("note", errors.note)}
              name="note"
              rows={2}
              maxLength={400}
              className={CONTROL}
            />
          </Field>
        </>
      )}
      <ErrorNote error={error?.code === "invalid" ? null : (error ?? loadError)} />
      {walkIn && errors.time && <p className="font-semibold text-ember">{errors.time}</p>}
      <QuietButton type="submit" disabled={busy || !ready || (!walkIn && !start)}>
        {kind === "add"
          ? "Add the booking"
          : kind === "move"
            ? "Save the change"
            : "Give them a table"}
      </QuietButton>
    </form>
  );
}
