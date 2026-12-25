"use client";

import { useState } from "react";
import { ErrorNote, useAction } from "@/components/shared/use-action";
import { useLoad } from "@/components/shared/use-load";
import { formatDate, instantOf, localAt } from "@/features/reservations/request";
import { getLocation, setManualConfirmation } from "@/lib/api/locations";
import { addClosure, removeClosure } from "@/lib/api/staff-bookings";
import { CONTROL, describe, Field, Panel, QuietButton, Saved } from "./controls";
import { FormError, type FormProps } from "./settings-page";
import { useWorkspace } from "./workspace";

export function ConfirmationPanel({ data, save, reload }: FormProps) {
  const { branch } = useWorkspace();
  const { run, busy, error } = useAction();
  const [manual, setManual] = useState(data.confirm_manually);
  const [saved, setSaved] = useState(false);
  return (
    <Panel title="Confirming online bookings">
      <label className="mt-2 flex items-start gap-3">
        <input
          type="checkbox"
          checked={manual}
          disabled={busy}
          onChange={async (event) => {
            const next = event.target.checked;
            setManual(next);
            setSaved(false);
            const done = await run(() =>
              save((version) => setManualConfirmation(branch.location_id, version, next)),
            );
            if (!done) setManual(!next);
            setSaved(done);
          }}
          className="mt-0.5 size-5 shrink-0 accent-charcoal"
        />
        <span>
          Staff confirm each online booking. The table is kept for up to 24 hours while the guest
          waits.
        </span>
      </label>
      <div className="mt-2">
        <FormError error={error} reload={reload} />
        <Saved>{saved && "Saved."}</Saved>
      </div>
    </Panel>
  );
}

/** Loads on its own, so adding a closure does not touch unsaved text in the other forms. */
export function ClosuresPanel() {
  const { branch, version, change } = useWorkspace();
  const id = branch.location_id;
  const zone = branch.time_zone;
  const { data, error: loadError } = useLoad(`${id} ${version}`, () => getLocation(id));
  const { run, busy, error } = useAction();
  const [copy, setCopy] = useState(0);
  const errors = error?.fieldErrors ?? {};
  const stamp = (instant: string) => {
    const at = localAt(instant, zone);
    return `${formatDate(at.date)}, ${at.time}`;
  };
  const read = (form: FormData, name: string) => {
    const text = String(form.get(name));
    return /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}/.test(text)
      ? instantOf(text.slice(0, 10), text.slice(11, 16), zone).toISOString()
      : (null as unknown as string);
  };
  return (
    <Panel title="Closed dates">
      <ErrorNote error={loadError} />
      {data?.closures.length === 0 && <p className="mt-2 text-stone">None planned.</p>}
      <ul className="mt-1">
        {data?.closures.map((closure) => (
          <li
            key={closure.id}
            className="flex items-start justify-between gap-4 border-b border-hairline py-2"
          >
            <span className="min-w-0 break-words">
              {closure.reason}
              <span className="block text-stone">
                {stamp(closure.startsAt)} to {stamp(closure.endsAt)}
              </span>
            </span>
            <button
              type="button"
              disabled={busy}
              aria-label={`Remove ${closure.reason}`}
              onClick={() => void run(() => change(() => removeClosure(id, closure.id)))}
              className="link min-h-11"
            >
              Remove
            </button>
          </li>
        ))}
      </ul>
      <form
        key={copy}
        noValidate
        aria-label="Add a closure"
        className="mt-4 grid gap-4"
        onSubmit={async (event) => {
          event.preventDefault();
          const form = new FormData(event.currentTarget);
          const done = await run(() =>
            change(() =>
              addClosure(
                id,
                read(form, "from"),
                read(form, "to"),
                String(form.get("closureReason")),
                form.get("keep") === "on",
              ),
            ),
          );
          if (done) setCopy((current) => current + 1);
        }}
      >
        <Field id="closure-from" label="Closed from" error={errors.from}>
          <input
            {...describe("closure-from", errors.from)}
            name="from"
            type="datetime-local"
            className={CONTROL}
          />
        </Field>
        <Field id="closure-to" label="Closed until" error={errors.to}>
          <input
            {...describe("closure-to", errors.to)}
            name="to"
            type="datetime-local"
            className={CONTROL}
          />
        </Field>
        <Field id="closure-reason" label="Reason" error={errors.reason}>
          <input
            {...describe("closure-reason", errors.reason)}
            name="closureReason"
            maxLength={120}
            className={CONTROL}
          />
        </Field>
        {errors.keep && (
          <div role="alert" className="border-l-3 border-ember pl-4">
            <p>{errors.keep}</p>
            <label className="mt-2 flex min-h-9 items-center gap-3">
              <input type="checkbox" name="keep" className="size-5 accent-charcoal" />
              Close anyway
            </label>
          </div>
        )}
        <ErrorNote error={error?.code === "invalid" ? null : error} />
        <QuietButton type="submit" disabled={busy} className="justify-self-start">
          Add the closure
        </QuietButton>
      </form>
    </Panel>
  );
}
