"use client";

import { useState } from "react";
import { ErrorNote, useAction } from "@/components/shared/use-action";
import { useLoad } from "@/components/shared/use-load";
import { useTick } from "@/components/shared/use-tick";
import { dishCount, ratePercent } from "@/features/ordering/order";
import { formatDate, localAt, localToday } from "@/features/reservations/request";
import {
  getOrder,
  listOrders,
  type OrderDetail,
  type OrderSummary,
  setOrderStatus,
} from "@/lib/api/staff-orders";
import { formatMinor } from "@/lib/money";
import { ContactLines } from "./booking-detail";
import { CONTROL, describe, Field, QuietButton } from "./controls";
import { Drawer } from "./drawer";
import {
  CHANNEL_NAMES,
  ORDER_GROUPS,
  ORDER_NAMES,
  type OrderStep,
  orderSteps,
} from "./order-words";
import { can, NotForRole, useWorkspace } from "./workspace";

export function OrdersPage() {
  const { branch } = useWorkspace();
  if (!can(branch, "orders.write")) {
    return <NotForRole title="Orders" who="Your role does not include orders." />;
  }
  return <Orders key={branch.location_id} />;
}

function Orders() {
  const { branch, version } = useWorkspace();
  const now = useTick();
  const today = localToday(branch.time_zone, new Date(now));
  const [date, setDate] = useState(today);
  const [open, setOpen] = useState<string | null>(null);
  const { data, error } = useLoad(`${date} ${version} ${now}`, async () => ({
    date,
    orders: await listOrders(branch.location_id, date),
  }));
  const shown = data?.date === date ? data.orders : null;
  return (
    <>
      <h1 className="text-2xl font-bold">Orders, {branch.city}</h1>
      <p className="mt-2 max-w-[65ch]">
        Open orders always show here. New ones appear within half a minute. Closing the bill at the
        till finishes an order.
      </p>
      <div className="mt-5 grid gap-5">
        <ErrorNote error={error} />
        {!shown && !error && <p role="status">Loading the orders</p>}
        {shown &&
          ORDER_GROUPS.map(({ title, statuses }) => {
            const orders = shown.filter((order) => statuses.includes(order.status));
            const closed = title === "Closed";
            if (orders.length === 0 && !closed && title !== "Waiting for an answer") return null;
            const id = title.toLowerCase().replaceAll(" ", "-");
            return (
              <section
                key={title}
                aria-labelledby={id}
                className="border border-hairline bg-white px-4 py-3.5 md:px-5"
              >
                <div className="flex flex-wrap items-end justify-between gap-x-6 gap-y-2">
                  <h2 id={id} className="text-lg font-semibold">
                    {title}
                  </h2>
                  {closed && (
                    <div className="flex items-center gap-3">
                      <label htmlFor="closed-day" className="whitespace-nowrap">
                        Ordered on
                      </label>
                      <input
                        id="closed-day"
                        type="date"
                        value={date}
                        max={today}
                        onChange={(event) => event.target.value && setDate(event.target.value)}
                        className={`${CONTROL} w-auto`}
                      />
                    </div>
                  )}
                </div>
                {orders.length === 0 && (
                  <p className="mt-1 text-stone">{closed ? "None on this day." : "None now."}</p>
                )}
                <ul>
                  {orders.map((order) => (
                    <Row key={order.id} order={order} now={now} onOpen={() => setOpen(order.id)} />
                  ))}
                </ul>
              </section>
            );
          })}
      </div>
      {open && <OrderDrawer key={open} id={open} onClose={() => setOpen(null)} />}
    </>
  );
}

function Row({ order, now, onOpen }: { order: OrderSummary; now: number; onOpen: () => void }) {
  const { branch, change } = useWorkspace();
  const { run, busy, error } = useAction();
  const at = localAt(order.pickupAt ?? order.placedAt, branch.time_zone);
  const today = localToday(branch.time_zone, new Date(now));
  const time = at.date === today ? at.time : `${formatDate(at.date)}, ${at.time}`;
  const late =
    order.pickupAt !== null &&
    Date.parse(order.pickupAt) < now &&
    ["placed", "accepted", "preparing"].includes(order.status);
  const next = orderSteps(order).find((step) => !step.why && can(branch, step.needs));
  return (
    <li className="border-b border-hairline py-2 last:border-0">
      <div className="flex flex-wrap items-center gap-x-5 gap-y-1">
        <button
          type="button"
          onClick={onOpen}
          className="link min-h-11 min-w-28 text-left font-semibold"
        >
          {order.reference}
        </button>
        <p className="min-w-0 flex-1 basis-64">
          <span className="font-semibold">
            {order.mode === "pickup" ? `Pickup ${time}` : `Table ${order.table ?? "not set"}`}
          </span>
          {order.mode === "dine_in" && `, ordered ${time}`}
          {order.name && `, ${order.name}`}
          {late && <strong className="ml-2 font-semibold text-ember">Late</strong>}
          <span className="block text-stone">
            {dishCount(order.dishes)}, {formatMinor(order.total, order.currency)}
            {order.hasNote && ", with a note"}. {ORDER_NAMES[order.status]}.
          </span>
        </p>
        {next && (
          <QuietButton
            disabled={busy}
            aria-label={`${next.label} ${order.reference}`}
            onClick={() => void run(() => change(() => setOrderStatus(order, next.to)))}
          >
            {next.label}
          </QuietButton>
        )}
      </div>
      <ErrorNote error={error} />
    </li>
  );
}

export function OrderDrawer({ id, onClose }: { id: string; onClose: () => void }) {
  const { version } = useWorkspace();
  const { data, error } = useLoad(`${id} ${version}`, () => getOrder(id));
  return (
    <Drawer title={data ? `Order ${data.reference}` : "Order"} onClose={onClose}>
      <ErrorNote error={error} />
      {!data && !error && <p role="status">Loading the order</p>}
      {data && <Detail key={data.version} order={data} />}
    </Drawer>
  );
}

function Detail({ order }: { order: OrderDetail }) {
  const { branch, change } = useWorkspace();
  const { run, busy, error } = useAction();
  const [asks, setAsks] = useState<OrderStep | null>(null);
  const money = (amount: number) => formatMinor(amount, order.currency);
  const stamp = (instant: string) => {
    const at = localAt(instant, branch.time_zone);
    return `${formatDate(at.date)}, ${at.time}`;
  };
  const steps = orderSteps(order).filter((step) => can(branch, step.needs));
  const set = (step: OrderStep, reason = "") =>
    void run(() => change(() => setOrderStatus(order, step.to, reason)));
  return (
    <div className="grid gap-6">
      <div>
        <p className="text-2xl font-bold break-words">
          {order.pickupAt
            ? `Pickup, ${stamp(order.pickupAt)}`
            : `Table ${order.table ?? "not set"}`}
        </p>
        <p role="status" className="mt-1 text-lg">
          <strong className="font-semibold">{ORDER_NAMES[order.status]}</strong>.{" "}
          {CHANNEL_NAMES[order.channel]}, {stamp(order.placedAt)}.
        </p>
      </div>
      {steps.length > 0 && (
        <div className="grid gap-4">
          <div className="flex flex-wrap gap-2.5">
            {steps.map((step) => (
              <QuietButton
                key={step.to}
                disabled={busy}
                aria-expanded={step.why ? asks?.to === step.to : undefined}
                onClick={() => (step.why ? setAsks(asks ? null : step) : set(step))}
              >
                {step.label}
              </QuietButton>
            ))}
          </div>
          {asks && (
            <form
              noValidate
              className="grid gap-4 border-l-3 border-ember pl-4"
              onSubmit={(event) => {
                event.preventDefault();
                set(asks, String(new FormData(event.currentTarget).get("reason")));
              }}
            >
              <Field
                id="reason"
                label="Reason"
                help="The guest reads this."
                error={error?.fieldErrors.reason}
              >
                <input
                  {...describe("reason", error?.fieldErrors.reason, true)}
                  name="reason"
                  maxLength={200}
                  className={CONTROL}
                />
              </Field>
              <QuietButton type="submit" disabled={busy} className="justify-self-start">
                {asks.to === "rejected" ? "Yes, refuse the order" : "Yes, cancel the order"}
              </QuietButton>
            </form>
          )}
          <ErrorNote error={error?.code === "invalid" ? null : error} />
        </div>
      )}
      <section aria-labelledby="dishes-title">
        <h3 id="dishes-title" className="font-semibold">
          Dishes
        </h3>
        <ul>
          {order.lines.map((line) => (
            <li key={line.id} className="border-b border-hairline py-2">
              <div className="flex justify-between gap-4">
                <p>
                  <strong>{line.quantity}</strong> {line.name}
                </p>
                <p className="shrink-0 tabular-nums">{money(line.total)}</p>
              </div>
              {line.options.length > 0 && (
                <p className="text-stone">{line.options.map((item) => item.name).join(", ")}</p>
              )}
              {line.note && <p className="font-semibold break-words">{line.note}</p>}
            </li>
          ))}
        </ul>
        {order.discount > 0 && (
          <p className="mt-2 flex justify-between gap-4">
            <span>Discount</span>
            <span className="tabular-nums">−{money(order.discount)}</span>
          </p>
        )}
        <p className="mt-2 flex justify-between gap-4 text-lg font-bold">
          <span>Total</span>
          <span className="tabular-nums">{money(order.total)}</span>
        </p>
        <p className="text-stone">
          Includes {money(order.tax)} tax at the example rate of {ratePercent(order.taxRate)}. To be
          paid at the restaurant.
        </p>
      </section>
      {order.note && (
        <section aria-labelledby="note-title">
          <h3 id="note-title" className="font-semibold">
            Note
          </h3>
          <p className="break-words whitespace-pre-line">{order.note}</p>
        </section>
      )}
      {order.contact && (
        <section aria-labelledby="contact-title">
          <h3 id="contact-title" className="font-semibold">
            Guest
          </h3>
          <p className="break-words">{order.contact.name}</p>
          <ContactLines contact={order.contact} />
        </section>
      )}
      <section aria-labelledby="history-title">
        <h3 id="history-title" className="font-semibold">
          History
        </h3>
        <ol className="mt-1">
          {order.events.map((event) => (
            <li key={event.id} className="border-b border-hairline py-2 last:border-0">
              {event.to === "placed" ? "Ordered" : ORDER_NAMES[event.to]}
              {event.reason && `: ${event.reason}`}
              <span className="block text-stone">
                {event.actor}, {stamp(event.at)}
              </span>
            </li>
          ))}
        </ol>
      </section>
    </div>
  );
}
