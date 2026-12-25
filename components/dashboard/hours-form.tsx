"use client";

import { useState } from "react";
import { useAction } from "@/components/shared/use-action";
import { DAY_NAMES, fromClock, toClock, WEEK, type Service } from "@/features/locations/hours";
import { saveHours } from "@/lib/api/locations";
import { ApiError } from "@/lib/api/errors";
import { CONTROL, describe, Field, Panel, QuietButton, Saved } from "./controls";
import { FormError, type FormProps } from "./settings-page";
import { useWorkspace } from "./workspace";

interface Row {
  key: number;
  day: number;
  start: string;
  end: string;
}
let lastKey = 0;
const row = (service: Service): Row => ({
  key: (lastKey += 1),
  day: service.day,
  start: toClock(service.start),
  end: toClock(service.end),
});

export function HoursForm({ data, save, reload }: FormProps) {
  const { branch } = useWorkspace();
  const [rows, setRows] = useState(() => data.hours.map(row));
  const [saved, setSaved] = useState(false);
  const { run, busy, error } = useAction();
  const errors = error?.fieldErrors ?? {};

  const edit = (key: number, change: Partial<Row>) =>
    setRows(rows.map((item) => (item.key === key ? { ...item, ...change } : item)));

  return (
    <Panel title="Opening hours">
      <p className="mt-1 text-stone">
        Local time in {branch.city}. A service must end by midnight.
      </p>
      <form
        noValidate
        className="mt-3 grid gap-5"
        onSubmit={async (event) => {
          event.preventDefault();
          const form = new FormData(event.currentTarget);
          setSaved(false);
          setSaved(
            await run(() => {
              const hours = rows.map(({ day, start, end }) => ({
                day,
                start: fromClock(start),
                end: fromClock(end, true),
              }));
              if (
                !hours.every((item): item is Service => item.start !== null && item.end !== null)
              ) {
                throw new ApiError("invalid", "Check the highlighted fields.", undefined, {
                  hours: "Fill in every opening and closing time.",
                });
              }
              return save((version) =>
                saveHours(branch.location_id, version, {
                  hours,
                  slotMinutes: Number(form.get("slot")),
                  seatingMinutes: Math.round(Number(form.get("seating"))),
                  turnoverMinutes: Math.round(Number(form.get("turnover"))),
                }),
              );
            }),
          );
        }}
      >
        <div>
          {WEEK.map((day) => {
            const today = rows.filter((item) => item.day === day);
            return (
              <div
                key={day}
                role="group"
                aria-label={DAY_NAMES[day]}
                className="grid gap-x-5 gap-y-2 border-t border-hairline py-3 sm:grid-cols-[7rem_minmax(0,1fr)_auto] sm:items-start"
              >
                <p className="font-semibold sm:py-2.5">{DAY_NAMES[day]}</p>
                <div className="grid gap-2">
                  {today.length === 0 && <p className="text-stone sm:py-2.5">Closed</p>}
                  {today.map((item) => (
                    <div key={item.key} className="flex flex-wrap items-center gap-2.5">
                      <input
                        type="time"
                        aria-label={`${DAY_NAMES[day]} opens`}
                        value={item.start}
                        onChange={(event) => edit(item.key, { start: event.target.value })}
                        className="min-h-11 rounded-control border border-stone bg-white px-2.5"
                      />
                      <span>to</span>
                      <input
                        type="time"
                        aria-label={`${DAY_NAMES[day]} closes`}
                        value={item.end}
                        onChange={(event) => edit(item.key, { end: event.target.value })}
                        className="min-h-11 rounded-control border border-stone bg-white px-2.5"
                      />
                      <button
                        type="button"
                        aria-label={`Remove ${DAY_NAMES[day]} ${item.start} to ${item.end}`}
                        onClick={() => setRows(rows.filter((other) => other.key !== item.key))}
                        className="link min-h-11 px-1"
                      >
                        Remove
                      </button>
                    </div>
                  ))}
                </div>
                <button
                  type="button"
                  aria-label={`Add service on ${DAY_NAMES[day]}`}
                  onClick={() =>
                    setRows([
                      ...rows,
                      row(
                        today.length
                          ? { day, start: 720, end: 900 }
                          : { day, start: 1050, end: 1350 },
                      ),
                    ])
                  }
                  className="link min-h-11 justify-self-start"
                >
                  Add service
                </button>
              </div>
            );
          })}
          <p role="alert" className="font-semibold text-ember">
            {errors.hours}
          </p>
        </div>
        <div className="grid gap-5 sm:grid-cols-3">
          <Field id="slot" label="Start times every" error={errors.slotMinutes}>
            <select
              {...describe("slot", errors.slotMinutes)}
              name="slot"
              defaultValue={data.slot_minutes}
              className={CONTROL}
            >
              {[15, 30, 60].map((value) => (
                <option key={value} value={value}>
                  {value} minutes
                </option>
              ))}
            </select>
          </Field>
          <Field id="seating" label="Time per table, minutes" error={errors.seatingMinutes}>
            <input
              {...describe("seating", errors.seatingMinutes)}
              name="seating"
              type="number"
              min={30}
              max={360}
              step={15}
              defaultValue={data.seating_minutes}
              className={CONTROL}
            />
          </Field>
          <Field id="turnover" label="Reset time, minutes" error={errors.turnoverMinutes}>
            <input
              {...describe("turnover", errors.turnoverMinutes)}
              name="turnover"
              type="number"
              min={0}
              max={120}
              step={5}
              defaultValue={data.turnover_minutes}
              className={CONTROL}
            />
          </Field>
        </div>
        <FormError error={error} reload={reload} />
        <div className="flex flex-wrap items-center gap-x-5 gap-y-2">
          <QuietButton type="submit" disabled={busy}>
            Save hours
          </QuietButton>
          <Saved>{saved && "Hours saved."}</Saved>
        </div>
      </form>
    </Panel>
  );
}
