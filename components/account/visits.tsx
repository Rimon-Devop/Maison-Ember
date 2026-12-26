"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState, type ReactNode } from "react";
import { ErrorNote } from "@/components/shared/use-action";
import { useLoad } from "@/components/shared/use-load";
import { isOver } from "@/features/ordering/order";
import { formatDate, guestCount, localAt } from "@/features/reservations/request";
import { getVisits, type OrderStatus, type Visits as MyVisits } from "@/lib/api/orders";
import { keepLink, type LinkKind, linkPage } from "@/lib/guest-links";
import { formatMinor } from "@/lib/money";

const BOOKING_WORDS: Record<string, string> = {
  pending_request: "Waiting for the restaurant",
  held: "Held for you",
  confirmed: "Booked",
  seated: "At the table",
  completed: "Finished",
  cancelled: "Cancelled",
  no_show: "Missed",
  expired: "Expired",
};
const ORDER_WORDS: Record<OrderStatus, string> = {
  placed: "Waiting for the restaurant",
  accepted: "Accepted",
  preparing: "Being cooked",
  ready: "Ready",
  served: "Served",
  collected: "Collected",
  completed: "Finished",
  rejected: "Refused",
  cancelled: "Cancelled",
};

export function Visits() {
  const [attempt, setAttempt] = useState(0);
  const { data, error } = useLoad(`${attempt}`, async () => ({
    visits: await getVisits(),
    now: Date.now(),
  }));
  if (error) {
    return (
      <div>
        <ErrorNote error={error} />
        <button
          type="button"
          onClick={() => setAttempt((current) => current + 1)}
          className="link mt-2 min-h-11"
        >
          Try again
        </button>
      </div>
    );
  }
  if (!data) return <p role="status">Loading your visits</p>;
  return <Lists {...data} />;
}

interface Visit {
  id: string;
  kind: LinkKind;
  at: number;
  current: boolean;
  title: string;
  detail: string;
  status: string;
  reference: string;
}

function toVisits({ bookings, orders }: MyVisits, now: number): Visit[] {
  const when = (instant: string, zone: string) => {
    const at = localAt(instant, zone);
    return `${formatDate(at.date)}, ${at.time}`;
  };
  return [
    ...bookings.map((booking) => ({
      id: booking.id,
      kind: "booking" as const,
      at: Date.parse(booking.startsAt),
      current:
        ["pending_request", "held", "confirmed", "seated"].includes(booking.status) &&
        Date.parse(booking.endsAt) > now,
      title: `Table in ${booking.city}, ${guestCount(booking.guests)}`,
      detail: when(booking.startsAt, booking.timeZone),
      status: BOOKING_WORDS[booking.status] ?? booking.status,
      reference: booking.reference,
    })),
    ...orders.map((order) => ({
      id: order.id,
      kind: "order" as const,
      at: Date.parse(order.pickupAt ?? order.placedAt),
      current: !isOver(order.status) && !["served", "collected"].includes(order.status),
      title: `${order.mode === "pickup" ? "Pickup" : "Table order"} in ${order.city}, ${formatMinor(order.total, order.currency)}`,
      detail: `${order.dishes}. ${when(order.pickupAt ?? order.placedAt, order.timeZone)}`,
      status: ORDER_WORDS[order.status],
      reference: order.reference,
    })),
  ];
}

function Lists({ visits, now }: { visits: MyVisits; now: number }) {
  const all = toVisits(visits, now);
  const current = all.filter((visit) => visit.current).sort((a, b) => a.at - b.at);
  const past = all.filter((visit) => !visit.current).sort((a, b) => b.at - a.at);
  return (
    <>
      <List id="coming" title="Coming up" visits={current}>
        <p className="mt-4 text-lg">
          Nothing planned.{" "}
          <Link href="/reservations/" className="link">
            Reserve a table
          </Link>{" "}
          or{" "}
          <Link href="/order/" className="link">
            order for pickup
          </Link>
          .
        </p>
        <p className="mt-3 max-w-[58ch] text-ink-soft">
          Did you book before you had an account? Open its private link while you are signed in, and
          add it from there.
        </p>
      </List>
      {past.length > 0 && <List id="past" title="Earlier" visits={past} />}
    </>
  );
}

function List({
  id,
  title,
  visits,
  children,
}: {
  id: string;
  title: string;
  visits: readonly Visit[];
  children?: ReactNode;
}) {
  const router = useRouter();
  return (
    <section aria-labelledby={id}>
      <h2 id={id} className="type-heading">
        {title}
      </h2>
      {visits.length === 0 && children}
      <ul className="mt-2">
        {visits.map((visit) => (
          <li key={visit.id} className="border-b border-crease py-4">
            <div className="flex flex-wrap items-baseline justify-between gap-x-6">
              <p className="text-lg font-semibold">{visit.title}</p>
              <p>{visit.status}</p>
            </div>
            <div className="flex items-end justify-between gap-6">
              <p className="min-w-0 break-words text-ink-soft">{visit.detail}</p>
              <button
                type="button"
                aria-label={`Open ${visit.reference}`}
                onClick={() => {
                  keepLink({ kind: visit.kind, token: visit.id });
                  router.push(linkPage(visit.kind));
                }}
                className="link min-h-11 shrink-0"
              >
                Open
              </button>
            </div>
          </li>
        ))}
      </ul>
    </section>
  );
}
