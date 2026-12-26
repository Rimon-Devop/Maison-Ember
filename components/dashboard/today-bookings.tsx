"use client";

import Link from "next/link";
import { useState } from "react";
import { ErrorNote, useAction } from "@/components/shared/use-action";
import { useLoad } from "@/components/shared/use-load";
import { guestCount, localToday } from "@/features/reservations/request";
import {
  type BookingSummary,
  listInquiries,
  listMessages,
  listReservations,
  listWaitlist,
  setReservationStatus,
} from "@/lib/api/staff-bookings";
import { BookingDrawer, nextSteps } from "./booking-detail";
import { countDay, plural } from "./booking-words";
import { Panel, QuietButton } from "./controls";
import { BookingRow } from "./table-timeline";
import { useTick } from "@/components/shared/use-tick";
import { can, useWorkspace } from "./workspace";

export function TodayBookings() {
  const { branch, version } = useWorkspace();
  const tick = useTick();
  const [open, setOpen] = useState<string | null>(null);
  const id = branch.location_id;
  const today = localToday(branch.time_zone, new Date(tick));
  const edits = can(branch, "reservations.write");
  const { data, error } = useLoad(`${id} ${version} ${tick}`, async () => {
    const events = can(branch, "events.write");
    const [diary, waiting, inquiries, messages] = await Promise.all([
      listReservations(id, today, 1),
      edits ? listWaitlist(id) : [],
      events ? listInquiries(id) : [],
      events ? listMessages(id) : [],
    ]);
    return {
      diary,
      waiting: waiting.filter((entry) => ["waiting", "offered"].includes(entry.status)).length,
      inquiries: inquiries.filter((item) => item.stage === "new").length,
      messages: messages.filter((item) => item.status === "new").length,
    };
  });
  const totals = data && countDay(data.diary.reservations);
  const next = data?.diary.reservations
    .filter((booking) => ["confirmed", "pending_request"].includes(booking.status))
    .slice(0, 5);
  const attention = data &&
    totals && [
      ...(totals.waiting > 0
        ? [["/admin/reservations/", `${plural(totals.waiting, "booking")} to confirm today`]]
        : []),
      ...(data.waiting > 0
        ? [["/admin/waitlist/", `${plural(data.waiting, "party", "parties")} on the waitlist`]]
        : []),
      ...(data.inquiries > 0
        ? [
            [
              "/admin/events/",
              `${plural(data.inquiries, "new private dining inquiry", "new private dining inquiries")}`,
            ],
          ]
        : []),
      ...(data.messages > 0 ? [["/admin/events/", plural(data.messages, "new message")]] : []),
    ];
  return (
    <>
      <Panel title="Today">
        <ErrorNote error={error} />
        {!data && !error && <p role="status">Loading today</p>}
        {data && totals && (
          <>
            <p className="mt-1 text-lg">
              {data.diary.services.length === 0
                ? "No service today. "
                : totals.bookings === 0
                  ? "No bookings yet. "
                  : `${plural(totals.bookings, "booking")} for ${guestCount(totals.guests)}. ${totals.seated} seated, ${totals.toArrive} still to arrive. `}
              <Link href="/admin/reservations/" className="link">
                See the day
              </Link>
            </p>
            {next && next.length > 0 && (
              <>
                <h3 className="mt-4 font-semibold">Arriving next</h3>
                <ul>
                  {next.map((booking) => (
                    <BookingRow
                      key={booking.id}
                      booking={booking}
                      timeZone={branch.time_zone}
                      onOpen={edits ? setOpen : undefined}
                    >
                      {edits && <Seat booking={booking} now={tick} />}
                    </BookingRow>
                  ))}
                </ul>
              </>
            )}
            {attention && attention.length > 0 && (
              <>
                <h3 className="mt-4 font-semibold">Needs attention</h3>
                <ul>
                  {attention.map(([href = "", text]) => (
                    <li key={text} className="border-b border-hairline last:border-0">
                      <Link href={href} className="link inline-flex min-h-11 items-center">
                        {text}
                      </Link>
                    </li>
                  ))}
                </ul>
              </>
            )}
          </>
        )}
      </Panel>
      {open && <BookingDrawer id={open} onClose={() => setOpen(null)} />}
    </>
  );
}

function Seat({ booking, now }: { booking: BookingSummary; now: number }) {
  const { change } = useWorkspace();
  const { run, busy, error } = useAction();
  if (!nextSteps(booking, now).some((step) => step.to === "seated")) return null;
  return (
    <>
      <QuietButton
        disabled={busy}
        aria-label={`Seat ${booking.name}`}
        onClick={() => void run(() => change(() => setReservationStatus(booking, "seated")))}
      >
        Seat
      </QuietButton>
      {error && (
        <div className="w-full">
          <ErrorNote error={error} />
        </div>
      )}
    </>
  );
}
