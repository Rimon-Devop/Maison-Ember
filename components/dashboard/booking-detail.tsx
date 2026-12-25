"use client";

import { useState } from "react";
import { ErrorNote, useAction } from "@/components/shared/use-action";
import { useLoad } from "@/components/shared/use-load";
import { formatDate, guestCount, localAt } from "@/features/reservations/request";
import type { ReservationStatus } from "@/lib/api/bookings";
import {
  type BookingDetail,
  correctReservation,
  getReservation,
  type GuestContact,
  setReservationStatus,
} from "@/lib/api/staff-bookings";
import { BookingForm } from "./booking-form";
import { SOURCE_NAMES, STATUS_NAMES, tableNames } from "./booking-words";
import { CONTROL, describe, Field, QuietButton } from "./controls";
import { Drawer } from "./drawer";
import { can, useWorkspace } from "./workspace";

const TOPICS: Record<string, string> = {
  "booking.confirmed": "Confirmation",
  "booking.requested": "Request received",
  "booking.changed": "Change notice",
  "booking.cancelled": "Cancellation notice",
  "booking.reminder": "Reminder",
  "booking.expired": "Request expired",
};

export function ContactLines({ contact }: { contact: GuestContact }) {
  if (contact.erased) return <p>Contact details erased after the visit.</p>;
  if (!contact.email && !contact.phone) return <p>No contact details.</p>;
  return (
    <>
      <p className="break-words">{[contact.email, contact.phone].filter(Boolean).join(", ")}</p>
      {!contact.full && (
        <p className="text-stone">Your role sees only part of these. Managers see them in full.</p>
      )}
    </>
  );
}

export function BookingDrawer({ id, onClose }: { id: string; onClose: () => void }) {
  const { version } = useWorkspace();
  const { data, error } = useLoad(`${id} ${version}`, () => getReservation(id));
  return (
    <Drawer title={data ? `Booking ${data.reference}` : "Booking"} onClose={onClose}>
      <ErrorNote error={error} />
      {!data && !error && <p role="status">Loading the booking</p>}
      {data && <Detail key={data.version} booking={data} />}
    </Drawer>
  );
}

interface Step {
  to: ReservationStatus;
  label: string;
  /** Asks for a reason first. */
  why?: boolean;
}

/** The next steps that make sense now. The server checks them again. */
export function nextSteps(booking: { status: ReservationStatus; startsAt: string }, now: number) {
  const start = Date.parse(booking.startsAt);
  const steps: Step[] = [];
  if (booking.status === "pending_request") steps.push({ to: "confirmed", label: "Confirm" });
  if (booking.status === "confirmed") {
    if (start <= now + 7_200_000) steps.push({ to: "seated", label: "Seat" });
    if (start <= now) steps.push({ to: "no_show", label: "Mark as no-show" });
  }
  if (booking.status === "seated") steps.push({ to: "completed", label: "Finish" });
  if (["pending_request", "confirmed", "held"].includes(booking.status)) {
    steps.push({
      to: "cancelled",
      label: booking.status === "pending_request" ? "Decline" : "Cancel booking",
      why: true,
    });
  }
  return steps;
}

const CORRECTIONS: Partial<Record<ReservationStatus, ReservationStatus[]>> = {
  cancelled: ["confirmed"],
  no_show: ["confirmed", "seated"],
  completed: ["seated"],
  seated: ["confirmed"],
};

function Detail({ booking }: { booking: BookingDetail }) {
  const { branch, change } = useWorkspace();
  const { run, busy, error } = useAction();
  const [panel, setPanel] = useState<"move" | "correct" | Step | null>(null);
  const [now] = useState(() => Date.now());
  const zone = branch.time_zone;
  const start = localAt(booking.startsAt, zone);
  const stamp = (instant: string) => {
    const at = localAt(instant, zone);
    return `${formatDate(at.date)}, ${at.time}`;
  };
  const set = (step: Step, reason = "") =>
    void run(() => change(() => setReservationStatus(booking, step.to, reason)));
  const steps = nextSteps(booking, now);
  const fixes = can(branch, "branch.write") ? CORRECTIONS[booking.status] : undefined;
  const asks = panel !== null && typeof panel === "object" ? panel : null;

  return (
    <div className="grid gap-6">
      <div>
        <p className="text-2xl font-bold break-words">{booking.name}</p>
        <p className="mt-1 text-lg">
          {guestCount(booking.guests)}, {formatDate(start.date)}, {start.time} to{" "}
          {localAt(booking.endsAt, zone).time}
        </p>
        <p role="status" className="mt-1 text-lg">
          <strong className="font-semibold">{STATUS_NAMES[booking.status]}</strong>
          {booking.tables.length > 0 && `, ${tableNames(booking.tables)}`}.{" "}
          {SOURCE_NAMES[booking.source]}.
        </p>
        {booking.expiresAt && booking.status === "pending_request" && (
          <p className="mt-1">Answer before {stamp(booking.expiresAt)}, or it expires.</p>
        )}
      </div>

      {(steps.length > 0 || fixes) && (
        <div className="grid gap-4">
          <div className="flex flex-wrap gap-2.5">
            {steps.map((step) => (
              <QuietButton
                key={step.to}
                disabled={busy}
                aria-expanded={step.why ? asks?.to === step.to : undefined}
                onClick={() => (step.why ? setPanel(asks ? null : step) : set(step))}
              >
                {step.label}
              </QuietButton>
            ))}
            {["pending_request", "confirmed"].includes(booking.status) && (
              <QuietButton
                disabled={busy}
                aria-expanded={panel === "move"}
                onClick={() => setPanel(panel === "move" ? null : "move")}
              >
                Move
              </QuietButton>
            )}
            {fixes && (
              <QuietButton
                disabled={busy}
                aria-expanded={panel === "correct"}
                onClick={() => setPanel(panel === "correct" ? null : "correct")}
              >
                Correct a mistake
              </QuietButton>
            )}
          </div>
          {asks && (
            <form
              className="grid gap-4 border-l-3 border-ember pl-4"
              onSubmit={(event) => {
                event.preventDefault();
                set(asks, String(new FormData(event.currentTarget).get("reason")));
              }}
            >
              <Field id="reason" label="Reason, optional" error={error?.fieldErrors.reason}>
                <input
                  {...describe("reason", error?.fieldErrors.reason)}
                  name="reason"
                  maxLength={200}
                  className={CONTROL}
                />
              </Field>
              <QuietButton type="submit" disabled={busy} className="justify-self-start">
                {asks.label === "Decline"
                  ? "Yes, decline and free the table"
                  : "Yes, cancel and free the table"}
              </QuietButton>
            </form>
          )}
          {panel === "correct" && fixes && (
            <form
              className="grid gap-4 border-l-3 border-ember pl-4"
              onSubmit={(event) => {
                event.preventDefault();
                const form = new FormData(event.currentTarget);
                void run(() =>
                  change(() =>
                    correctReservation(
                      booking,
                      String(form.get("status")) as ReservationStatus,
                      String(form.get("reason")),
                    ),
                  ),
                );
              }}
            >
              <Field id="correct-status" label="It should be">
                <select id="correct-status" name="status" className={CONTROL}>
                  {fixes.map((status) => (
                    <option key={status} value={status}>
                      {STATUS_NAMES[status]}
                    </option>
                  ))}
                </select>
              </Field>
              <Field id="reason" label="Reason" error={error?.fieldErrors.reason}>
                <input
                  {...describe("reason", error?.fieldErrors.reason)}
                  name="reason"
                  maxLength={200}
                  className={CONTROL}
                />
              </Field>
              <QuietButton type="submit" disabled={busy} className="justify-self-start">
                Save the correction
              </QuietButton>
            </form>
          )}
          {panel === "move" && (
            <div className="border-l-3 border-ember pl-4">
              <BookingForm
                kind="move"
                date={start.date}
                booking={booking}
                onDone={() => setPanel(null)}
              />
            </div>
          )}
          <ErrorNote error={error?.code === "invalid" ? null : error} />
        </div>
      )}

      {booking.note && (
        <section aria-labelledby="note-title">
          <h3 id="note-title" className="font-semibold">
            Note
          </h3>
          <p className="break-words whitespace-pre-line">{booking.note}</p>
        </section>
      )}
      <section aria-labelledby="contact-title">
        <h3 id="contact-title" className="font-semibold">
          Contact
        </h3>
        <ContactLines contact={booking.contact} />
      </section>
      <section aria-labelledby="history-title">
        <h3 id="history-title" className="font-semibold">
          History
        </h3>
        <ol className="mt-1">
          {booking.events.map((event) => (
            <li key={event.id} className="border-b border-hairline py-2 last:border-0">
              {event.kind === "created" && `Booked as ${STATUS_NAMES[event.to].toLowerCase()}`}
              {event.kind === "moved" && "Date, time, guests or table changed"}
              {event.kind === "status" && STATUS_NAMES[event.to]}
              {event.kind === "corrected" && `Corrected to ${STATUS_NAMES[event.to].toLowerCase()}`}
              {event.reason && `: ${event.reason}`}
              <span className="block text-stone">
                {event.actor}, {stamp(event.at)}
              </span>
            </li>
          ))}
        </ol>
      </section>
      <section aria-labelledby="messages-title">
        <h3 id="messages-title" className="font-semibold">
          Messages
        </h3>
        <p className="text-stone">Prepared only. This site sends no email or text messages.</p>
        <ul>
          {booking.messages.map((message) => (
            <li key={message.id} className="border-b border-hairline py-2 last:border-0">
              {TOPICS[message.topic] ?? message.topic}
              <span className="block text-stone">Planned for {stamp(message.dueAt)}</span>
            </li>
          ))}
        </ul>
      </section>
    </div>
  );
}
