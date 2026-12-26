"use client";

import { Wordmark } from "@/components/brand/wordmark";
import { useHeadingFocus } from "@/components/shared/use-heading-focus";
import { ratePercent } from "@/features/ordering/order";
import { formatDate, localAt } from "@/features/reservations/request";
import type { Bill } from "@/lib/api/till";
import { formatMinor } from "@/lib/money";
import { QuietButton } from "./controls";
import { METHOD_NAMES } from "./order-words";
import { useWorkspace } from "./workspace";

/** What a guest would take home. It says plainly that nothing was paid. */
export function TillReceipt({
  bill,
  title,
  onBack,
}: {
  bill: Bill;
  title: string;
  onBack: () => void;
}) {
  const { branch } = useWorkspace();
  const heading = useHeadingFocus();
  const money = (amount: number) => formatMinor(amount, bill.currency);
  const at = localAt(bill.closedAt ?? bill.openedAt, branch.time_zone);
  const lines = bill.orders
    .filter((order) => !["rejected", "cancelled"].includes(order.status))
    .flatMap((order) => order.lines);
  return (
    <>
      <div className="no-print flex flex-wrap items-center gap-3">
        <button type="button" onClick={onBack} className="link mr-3 min-h-11">
          {bill.closedAt ? "All tables" : "Back to the bill"}
        </button>
        <QuietButton onClick={() => window.print()}>Print the receipt</QuietButton>
      </div>
      <article
        aria-labelledby="receipt-title"
        className="mt-5 max-w-[26rem] border border-hairline bg-white px-6 py-7 print:mt-0 print:border-0"
      >
        <Wordmark className="h-7 w-auto" />
        <h1
          ref={heading}
          id="receipt-title"
          tabIndex={-1}
          className="mt-4 text-xl font-bold outline-none"
        >
          Receipt, {title}
        </h1>
        <p>{bill.restaurant}</p>
        <p>
          {bill.closedAt ? "Closed" : "Opened"} {formatDate(at.date)}, {at.time}
        </p>
        <p className="mt-3 border-y border-charcoal py-2 font-semibold">
          Simulated. No payment was collected. This is not a tax invoice.
        </p>
        <ul className="mt-3">
          {lines.map((line) => (
            <li key={line.id} className="flex justify-between gap-4 py-1">
              <span className="min-w-0">
                {line.quantity} {line.name}
                {line.options.length > 0 && (
                  <span className="block text-stone">
                    {line.options.map((option) => option.name).join(", ")}
                  </span>
                )}
              </span>
              <span className="shrink-0 tabular-nums">{money(line.due)}</span>
            </li>
          ))}
        </ul>
        {bill.discounts.length > 0 && (
          <ul className="mt-2 border-t border-hairline pt-2">
            {bill.discounts.map((item, index) => (
              <li key={index}>
                {item.name}: {money(item.amount)} is already taken off.
              </li>
            ))}
          </ul>
        )}
        <dl className="mt-3 border-t border-charcoal pt-2 tabular-nums">
          <div className="flex justify-between gap-4 text-lg font-bold">
            <dt>Total</dt>
            <dd>{money(bill.total)}</dd>
          </div>
          <div className="flex justify-between gap-4">
            <dt>
              Includes tax
              {bill.taxRates.length === 1 && `, example rate ${ratePercent(bill.taxRates[0] ?? 0)}`}
            </dt>
            <dd>{money(bill.tax)}</dd>
          </div>
          {bill.payments.map((payment) => (
            <div key={payment.id} className="flex justify-between gap-4">
              <dt>
                {payment.kind === "refund" ? "Given back" : "Paid"} {METHOD_NAMES[payment.method]}
                {payment.received !== null &&
                  payment.received > payment.amount &&
                  `, change ${money(payment.received - payment.amount)}`}
              </dt>
              <dd>
                {payment.kind === "refund" && "−"}
                {money(payment.amount)}
              </dd>
            </div>
          ))}
          <div className="mt-1 flex justify-between gap-4 font-semibold">
            <dt>Still due</dt>
            <dd>{money(bill.due)}</dd>
          </div>
        </dl>
      </article>
    </>
  );
}
