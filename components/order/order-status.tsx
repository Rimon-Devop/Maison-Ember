"use client";

import Link from "next/link";
import { useRef, useState, useSyncExternalStore } from "react";
import { ChangeError, Facts, Opened, PrivateLink } from "@/components/booking/private-link";
import { useLanguage } from "@/components/shared/language";
import { useAction } from "@/components/shared/use-action";
import { useLoad } from "@/components/shared/use-load";
import { useTick } from "@/components/shared/use-tick";
import { isOver, orderPath, ratePercent } from "@/features/ordering/order";
import { formatDate, localAt } from "@/features/reservations/request";
import { BACKEND_READY } from "@/lib/api/client";
import { cancelOrder, openOrder, type Order, type OrderStatus } from "@/lib/api/orders";
import { type GuestLink, readLink, watchLink } from "@/lib/guest-links";
import { formatMinor } from "@/lib/money";
import { msg, t } from "@/lib/words";
import { OrderPayment } from "./order-payment";

export function OrderStatusPage() {
  useLanguage();
  const link = useSyncExternalStore(watchLink, readLink, () => undefined);
  if (link === undefined) {
    return (
      <>
        <h1 className="type-title">{t("Your order")}</h1>
        <p role="status" className="mt-5 text-lg">
          {t("Reading your link")}
        </p>
      </>
    );
  }
  if (link?.kind !== "order" || !BACKEND_READY) return <NoOrder />;
  return (
    <Opened
      key={link.token}
      link={link}
      title={t("Your order")}
      closed={<NoOrder closed />}
      open={openOrder}
    >
      {(order) => <Follow first={order} link={link} />}
    </Opened>
  );
}

function NoOrder({ closed = false }: { closed?: boolean }) {
  useLanguage();
  return (
    <>
      <h1 className="type-title">{t("Your order")}</h1>
      <p className="mt-6 max-w-[60ch] border-l-3 border-ember pl-4 text-lg">
        {!BACKEND_READY
          ? t("Orders are not connected in this copy of the site, so there is nothing to follow.")
          : closed
            ? t("This link does not open an order. It may be incomplete, or it has ended.")
            : t("Open the private link you were shown after ordering.")}
      </p>
      <p className="mt-8 text-lg">
        <Link href="/order/" className="link">
          {t("Order for pickup")}
        </Link>
      </p>
    </>
  );
}

/** Asks for news every half minute while the page is open and the order is not finished. */
function Follow({ first, link }: { first: Order; link: GuestLink }) {
  const tick = useTick();
  const [order, setOrder] = useState(first);
  const changes = useRef(0);
  const [asked, setAsked] = useState(0);
  const start = useRef(tick);
  const { error } = useLoad(`${tick} ${asked}`, async () => {
    // The page has just loaded this one.
    if ((tick === start.current && asked === 0) || isOver(order.status)) return;
    const before = changes.current;
    const next = await openOrder(link.token);
    // Something the guest did in the meantime is newer than this answer.
    if (next && before === changes.current) setOrder(next);
  });
  return (
    <OrderView
      order={order}
      link={link}
      stale={error !== null}
      onChange={(next) => {
        changes.current += 1;
        setOrder(next);
      }}
      reload={() => setAsked((current) => current + 1)}
    />
  );
}

const TITLES: Record<OrderStatus, string> = {
  placed: msg("Your order is with the restaurant"),
  accepted: msg("Your order is accepted"),
  preparing: msg("Your order is being cooked"),
  ready: msg("Your order is ready"),
  served: msg("Enjoy your meal"),
  collected: msg("Enjoy your meal"),
  completed: msg("Thank you for your order"),
  rejected: msg("The restaurant cannot make this order"),
  cancelled: msg("This order is cancelled"),
};

function OrderView({
  order,
  link,
  stale,
  onChange,
  reload,
}: {
  order: Order;
  link: GuestLink;
  stale: boolean;
  onChange: (order: Order) => void;
  reload: () => void;
}) {
  useLanguage();
  const { run, busy, error } = useAction();
  const [asking, setAsking] = useState(false);
  const when = (instant: string) => {
    const at = localAt(instant, order.timeZone);
    return `${formatDate(at.date)}, ${at.time}`;
  };
  const last = order.steps.at(-1);
  const stopped = order.status === "rejected" || order.status === "cancelled";
  const money = (amount: number) => formatMinor(amount, order.currency);
  return (
    <div className="grid items-start gap-12 lg:grid-cols-[7fr_5fr] lg:gap-20">
      <div className="min-w-0">
        <h1 className="type-title">{t(TITLES[order.status])}</h1>
        <p role="status" className="mt-4 max-w-[58ch] text-lg">
          {order.status === "placed" &&
            t("Staff still have to accept it. This page checks for news every half minute.")}
          {order.status === "ready" &&
            (order.mode === "pickup"
              ? order.due > 0
                ? t("Come and collect it. You pay there.")
                : t("Come and collect it.")
              : t("It is on its way."))}
          {stopped && last?.reason && t("Reason: {reason}", { reason: last.reason })}
          {stale && " " + t("The latest news could not be loaded, so this may be out of date.")}
        </p>
        {!stopped && <Pass order={order} />}
        <h2 className="type-heading mt-10">{t("What you ordered")}</h2>
        <ul className="mt-2">
          {order.lines.map((line) => (
            <li key={line.id} className="border-b border-crease py-3">
              <div className="flex items-baseline justify-between gap-6">
                <p className="font-semibold">
                  {line.quantity} × {t(line.name)}
                </p>
                <p className="shrink-0 tabular-nums">{money(line.total)}</p>
              </div>
              {line.options.length > 0 && (
                <p className="text-ink-soft">
                  {line.options.map((item) => t(item.name)).join(", ")}
                </p>
              )}
              {line.note && (
                <p className="break-words text-ink-soft">
                  {t("Note: {note}", { note: line.note })}
                </p>
              )}
            </li>
          ))}
        </ul>
        {order.discount > 0 && (
          <p className="mt-4 flex justify-between gap-6">
            <span>{order.offer ?? t("Discount")}</span>
            <span className="tabular-nums">−{money(order.discount)}</span>
          </p>
        )}
        <p className="mt-4 flex justify-between gap-6 text-xl font-bold">
          <span>{t("Total")}</span>
          <span className="tabular-nums">{money(order.total)}</span>
        </p>
        {order.tax > 0 && (
          <p className="text-ink-soft">
            {t("Includes {tax} tax, at an example rate of {rate}.", {
              tax: money(order.tax),
              rate: ratePercent(order.taxRate),
            })}
          </p>
        )}
        <OrderPayment order={order} token={link.token} onChange={onChange} />
        <Facts
          facts={[
            [t("Reference"), order.reference],
            [t("Restaurant"), `${order.restaurant}, ${t(order.city)}`],
            order.pickupAt
              ? ([t("Pickup"), t("{time}, local time", { time: when(order.pickupAt) })] as const)
              : ([t("Table"), order.table ?? t("At the restaurant")] as const),
            [t("Ordered"), when(order.placedAt)],
            ...(order.name ? [[t("Name"), order.name] as const] : []),
            ...(order.note ? [[t("Note"), order.note] as const] : []),
          ]}
        />
        <div className="mt-6 grid justify-items-start gap-3">
          <ChangeError error={error} reload={reload} />
          {order.canCancel && !asking && (
            <button
              type="button"
              onClick={() => setAsking(true)}
              className="link min-h-11 text-lg font-semibold"
            >
              {t("Cancel the order")}
            </button>
          )}
          {order.canCancel && asking && (
            <>
              <p className="text-lg">
                {t("The kitchen has not started. Cancelling cannot be undone.")}
              </p>
              <div className="flex flex-wrap items-center gap-6">
                <button
                  type="button"
                  disabled={busy}
                  onClick={() =>
                    void run(async () => onChange(await cancelOrder(link.token, order.version)))
                  }
                  className="button-ember"
                >
                  {busy ? t("Cancelling") : t("Yes, cancel my order")}
                </button>
                <button type="button" onClick={() => setAsking(false)} className="link min-h-11">
                  {t("Keep it")}
                </button>
              </div>
            </>
          )}
          {isOver(order.status) && (
            <Link href="/order/" className="link text-lg">
              {t("Order again")}
            </Link>
          )}
        </div>
      </div>
      {!isOver(order.status) && <PrivateLink link={link} inAccount={order.inAccount} />}
    </div>
  );
}

/** The brass line of the pass, filled as far as the order has come. */
function Pass({ order }: { order: Order }) {
  useLanguage();
  const path = orderPath(order.mode);
  const reached =
    order.status === "completed"
      ? path.length - 1
      : path.findIndex((step) => step.status === order.status);
  return (
    <ol
      aria-label={t("Progress")}
      className="mt-8 grid gap-3 sm:grid-flow-col sm:auto-cols-fr sm:gap-0"
    >
      {path.map((step, index) => {
        const at = order.steps.find((item) => item.status === step.status)?.at;
        const done = index <= reached;
        return (
          <li
            key={step.status}
            aria-current={index === reached ? "step" : undefined}
            className={`border-l-4 pl-3 sm:border-t-4 sm:border-l-0 sm:pt-3 sm:pl-0 ${done ? "border-brass" : "border-crease text-ink-soft"}`}
          >
            <span className={index === reached ? "font-bold" : ""}>{t(step.label)}</span>
            <span className="block tabular-nums">
              {at ? (
                localAt(at, order.timeZone).time
              ) : (
                <span className="sr-only">{t("not yet")}</span>
              )}
            </span>
          </li>
        );
      })}
    </ol>
  );
}
