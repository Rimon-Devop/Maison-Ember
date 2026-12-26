"use client";

import { useEffect, useState } from "react";
import { ErrorNote, useAction } from "@/components/shared/use-action";
import { useLoad } from "@/components/shared/use-load";
import { formatDate, localAt, localToday } from "@/features/reservations/request";
import { minutesBetween, SLOW_MINUTES, toBoard } from "@/features/till/till";
import { dismissTicket, listTickets, markDish, type Ticket } from "@/lib/api/kitchen";
import type { OrderStatus } from "@/lib/api/orders";
import { setOrderStatus } from "@/lib/api/staff-orders";
import { QuietButton } from "./controls";
import { can, NotForRole, useWorkspace } from "./workspace";

export function KitchenPage() {
  const { branch } = useWorkspace();
  if (!can(branch, "kitchen.read")) {
    return <NotForRole title="Kitchen" who="Your role does not include the kitchen tickets." />;
  }
  return <Tickets key={branch.location_id} />;
}

const EVERY_MS = 5_000;

/** Rises every few seconds, and at once when the page is shown again or the network returns. */
function usePulse(): number {
  const [pulse, setPulse] = useState(() => Date.now());
  useEffect(() => {
    const beat = () => {
      if (document.visibilityState === "visible") setPulse(Date.now());
    };
    const timer = setInterval(beat, EVERY_MS);
    document.addEventListener("visibilitychange", beat);
    window.addEventListener("online", beat);
    return () => {
      clearInterval(timer);
      document.removeEventListener("visibilitychange", beat);
      window.removeEventListener("online", beat);
    };
  }, []);
  return pulse;
}

const place = (ticket: Ticket) =>
  ticket.mode === "pickup" ? "Pickup" : `Table ${ticket.table ?? "not set"}`;

function Tickets() {
  const { branch, version } = useWorkspace();
  const pulse = usePulse();
  // Every reply holds the whole list, so nothing is missed after a lost connection.
  const { data, error } = useLoad(`${version} ${pulse}`, async () => {
    const list = await listTickets(branch.location_id);
    return { ...list, ahead: Date.parse(list.now) - Date.now() };
  });
  // Waiting times follow the server's clock, because a tablet's own clock may be wrong.
  const now = pulse + (data?.ahead ?? 0);
  const board = data && toBoard(data.tickets, now);
  const clock = (instant: string) => localAt(instant, branch.time_zone).time;
  const columns = board && [
    { title: "New", tickets: board.new, empty: "No new tickets." },
    { title: "Cooking", tickets: board.cooking, empty: "Nothing is being cooked." },
    { title: "Ready", tickets: board.ready, empty: "Nothing is waiting to go out." },
  ];
  return (
    <>
      <div className="flex flex-wrap items-baseline justify-between gap-x-6">
        <h1 className="text-2xl font-bold">Kitchen, {branch.city}</h1>
        {data && !error && <p className="text-stone">Up to date at {clock(data.now)}</p>}
      </div>
      <div role="alert">
        {error && (
          <p className="mt-4 border-l-8 border-ember bg-white px-4 py-3 text-lg font-semibold">
            {data
              ? `Connection lost. These tickets are from ${clock(data.now)} and may be out of date. `
              : "The tickets cannot be loaded. "}
            Trying again every few seconds.
          </p>
        )}
      </div>
      {!data && !error && (
        <p role="status" className="mt-4">
          Loading the tickets
        </p>
      )}
      {board && board.cancelled.length > 0 && (
        <ul className="mt-5 grid gap-3">
          {board.cancelled.map((ticket) => (
            <Cancelled key={ticket.id} ticket={ticket} />
          ))}
        </ul>
      )}
      {columns && (
        <div className="mt-5 grid items-start gap-5 md:grid-cols-2 xl:grid-cols-3">
          {columns.map(({ title, tickets, empty }) => (
            <section key={title} aria-labelledby={`${title}-title`} className="min-w-0">
              <h2
                id={`${title}-title`}
                aria-live="polite"
                className="border-b-4 border-charcoal pb-1 text-xl font-bold"
              >
                {title} <span className="tabular-nums">({tickets.length})</span>
              </h2>
              {tickets.length === 0 && <p className="mt-3 text-lg text-stone">{empty}</p>}
              <ul className="mt-4 grid gap-4">
                {tickets.map((ticket) => (
                  <Card key={ticket.id} ticket={ticket} now={now} />
                ))}
              </ul>
            </section>
          ))}
        </div>
      )}
      {board && board.later.length > 0 && (
        <section aria-labelledby="later-title" className="mt-8">
          <h2 id="later-title" className="text-xl font-bold">
            Later pickups
          </h2>
          <ul className="mt-2 border-t border-charcoal">
            {board.later.map((ticket) => (
              <Later key={ticket.id} ticket={ticket} now={now} />
            ))}
          </ul>
        </section>
      )}
      {board && board.handed.length > 0 && (
        <section aria-labelledby="handed-title" className="mt-8">
          <h2 id="handed-title" className="text-xl font-bold">
            Out in the last half hour
          </h2>
          <ul className="mt-2 border-t border-hairline">
            {board.handed.map((ticket) => (
              <li
                key={ticket.id}
                className="flex flex-wrap gap-x-5 border-b border-hairline py-2.5 text-lg"
              >
                <span className="font-semibold">{place(ticket)}</span>
                <span>{ticket.reference}</span>
                {ticket.handedAt && <span className="text-stone">at {clock(ticket.handedAt)}</span>}
              </li>
            ))}
          </ul>
        </section>
      )}
    </>
  );
}

function useTime() {
  const { branch } = useWorkspace();
  return (instant: string, now: number) => {
    const at = localAt(instant, branch.time_zone);
    return at.date === localToday(branch.time_zone, new Date(now))
      ? at.time
      : `${formatDate(at.date)}, ${at.time}`;
  };
}

function NextStep({ ticket, className = "" }: { ticket: Ticket; className?: string }) {
  const { branch, change } = useWorkspace();
  const { run, busy, error } = useAction();
  const steps: Partial<Record<OrderStatus, [OrderStatus, string, string]>> = {
    accepted: ["preparing", "Start cooking", "kitchen.write"],
    preparing: ["ready", "Ready", "kitchen.write"],
    ready:
      ticket.mode === "pickup"
        ? ["collected", "Collected", "orders.write"]
        : ["served", "Served", "orders.write"],
  };
  const step = steps[ticket.status];
  return (
    <>
      {step && can(branch, step[2]) && (
        <button
          type="button"
          disabled={busy}
          aria-label={`${step[1]}, ${place(ticket)}, ${ticket.reference}`}
          onClick={() => void run(() => change(() => setOrderStatus(ticket, step[0])))}
          className={`min-h-14 rounded-control bg-charcoal px-5 text-lg font-bold text-white disabled:bg-stone ${className}`}
        >
          {step[1]}
        </button>
      )}
      <ErrorNote error={error} />
    </>
  );
}

function Card({ ticket, now }: { ticket: Ticket; now: number }) {
  const time = useTime();
  const minutes = minutesBetween(
    (ticket.status === "ready" ? ticket.readyAt : ticket.startedAt) ?? ticket.queuedAt,
    now,
  );
  const late = ticket.dueAt !== null && ticket.status !== "ready" && Date.parse(ticket.dueAt) < now;
  const slow = minutes >= SLOW_MINUTES;
  return (
    <li className="border-2 border-charcoal bg-white">
      <div className="flex flex-wrap items-baseline justify-between gap-x-4 px-4 pt-3">
        <h3 className="text-2xl font-bold">{place(ticket)}</h3>
        <p className="text-lg tabular-nums">
          <span className="sr-only">Waiting </span>
          <strong className={slow ? "text-ember" : ""}>{minutes} min</strong>
        </p>
      </div>
      <p className="flex flex-wrap gap-x-4 px-4 pb-2 text-lg">
        <span className="text-stone">{ticket.reference}</span>
        {ticket.dueAt && <span className="font-semibold">For {time(ticket.dueAt, now)}</span>}
        {late && <strong className="text-ember">Late</strong>}
        {!late && slow && <strong className="text-ember">Slow</strong>}
      </p>
      <Dishes ticket={ticket} />
      {ticket.note && (
        <p className="border-t border-hairline px-4 py-3 text-lg font-semibold break-words whitespace-pre-line">
          Note: {ticket.note}
        </p>
      )}
      <div className="grid gap-2 border-t border-hairline p-3 empty:hidden">
        <NextStep ticket={ticket} />
      </div>
    </li>
  );
}

function Dishes({ ticket }: { ticket: Ticket }) {
  const { branch, change } = useWorkspace();
  const { run, busy, error } = useAction();
  // A tick shows at once. The next list replaces it, and a failed save takes it back.
  const [mine, setMine] = useState<{ line: Ticket["lines"][number]; done: boolean } | null>(null);
  const cooks = can(branch, "kitchen.write") && ["accepted", "preparing"].includes(ticket.status);
  return (
    <>
      <ul className="border-t border-hairline">
        {ticket.lines.map((line) => {
          const ticked = mine?.line === line ? mine.done : line.done;
          const text = (
            <span className={`min-w-0 text-xl break-words ${ticked ? "text-stone" : ""}`}>
              <strong>{line.quantity}</strong>{" "}
              <span className={ticked ? "line-through" : "font-semibold"}>{line.name}</span>
              {line.options.length > 0 && (
                <span className="block text-lg">{line.options.join(", ")}</span>
              )}
              {line.note && <span className="block text-lg font-bold">{line.note}</span>}
            </span>
          );
          return (
            <li key={line.id} className="border-b border-hairline last:border-0">
              {cooks ? (
                <label className="flex min-h-14 items-start gap-3 px-4 py-2.5">
                  <input
                    type="checkbox"
                    checked={ticked}
                    disabled={busy}
                    onChange={async (event) => {
                      const done = event.target.checked;
                      setMine({ line, done });
                      const saved = await run(() => change(() => markDish(line.id, done)));
                      if (!saved) setMine(null);
                    }}
                    className="mt-1 size-6 shrink-0 accent-charcoal"
                  />
                  {text}
                </label>
              ) : (
                <div className="px-4 py-2.5">{text}</div>
              )}
            </li>
          );
        })}
      </ul>
      <div className="px-4 empty:hidden">
        <ErrorNote error={error} />
      </div>
    </>
  );
}

function Later({ ticket, now }: { ticket: Ticket; now: number }) {
  const time = useTime();
  return (
    <li className="flex flex-wrap items-center gap-x-5 gap-y-2 border-b border-hairline py-3 text-lg">
      <p className="min-w-0 flex-1 basis-72">
        <span className="font-semibold">
          {ticket.dueAt && time(ticket.dueAt, now)}, {ticket.reference}
        </span>
        <span className="block">
          {ticket.lines.map((line) => `${line.quantity} ${line.name}`).join(", ")}
        </span>
        {ticket.note && <span className="block font-semibold">Note: {ticket.note}</span>}
      </p>
      <NextStep ticket={ticket} />
    </li>
  );
}

function Cancelled({ ticket }: { ticket: Ticket }) {
  const { branch, change } = useWorkspace();
  const { run, busy, error } = useAction();
  return (
    <li className="border-l-8 border-ember bg-white px-4 py-3">
      <div className="flex flex-wrap items-center justify-between gap-x-5 gap-y-2">
        <p className="text-lg">
          <strong>
            Stop. {place(ticket)}, {ticket.reference} was cancelled.
          </strong>
          <span className="block">
            {ticket.lines.map((line) => `${line.quantity} ${line.name}`).join(", ")}
          </span>
        </p>
        {can(branch, "kitchen.write") && (
          <QuietButton
            disabled={busy}
            aria-label={`Seen, remove ${ticket.reference}`}
            onClick={() => void run(() => change(() => dismissTicket(ticket.id)))}
          >
            Seen, remove
          </QuietButton>
        )}
      </div>
      <ErrorNote error={error} />
    </li>
  );
}
