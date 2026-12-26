"use client";

import { useEffect, useEffectEvent, useState } from "react";
import { ErrorNote, useAction } from "@/components/shared/use-action";
import type { GuestPayment } from "@/lib/api/bookings";
import { type Currency, formatMinor } from "@/lib/money";

/** Parts shared by the payment of a deposit and of an order. */

/** What was paid and what came back, in plain lines. */
export function PaymentList({
  payments,
  currency,
}: {
  payments: readonly GuestPayment[];
  currency: Currency;
}) {
  const money = (amount: number) => formatMinor(amount, currency);
  const paid = payments.filter((payment) => payment.status === "paid");
  if (paid.length === 0) return null;
  return (
    <ul>
      {paid.map((payment) => (
        <li key={payment.id} className="border-b border-crease py-2.5">
          <p className="flex justify-between gap-6">
            <span>
              Paid{" "}
              {payment.method === "voucher"
                ? `with the voucher ending in ${payment.voucher}`
                : "online, simulated"}
            </span>
            <span className="shrink-0 tabular-nums">{money(payment.amount)}</span>
          </p>
          {payment.refunded > 0 && (
            <p className="flex justify-between gap-6 text-ink-soft">
              <span>
                {payment.method === "voucher" ? "Put back on the voucher" : "Given back, simulated"}
              </span>
              <span className="shrink-0 tabular-nums">−{money(payment.refunded)}</span>
            </p>
          )}
        </li>
      ))}
    </ul>
  );
}

/** Shown while an answer is on its way. It asks again by itself, slowly enough for the server's limit. */
export function WaitingForAnswer({ check }: { check: () => Promise<void> }) {
  const { run, busy, error } = useAction();
  const ask = useEffectEvent(() => {
    if (document.visibilityState === "visible") void run(check);
  });
  useEffect(() => {
    const timer = setInterval(() => ask(), 20_000);
    return () => clearInterval(timer);
  }, []);
  return (
    <div role="status">
      <p className="text-lg font-semibold">We are waiting for the answer to your payment.</p>
      <p className="mt-1">Do not pay again. This page checks every 20 seconds.</p>
      <button
        type="button"
        disabled={busy}
        onClick={() => void run(check)}
        className="link min-h-11"
      >
        {busy ? "Checking" : "Check now"}
      </button>
      <ErrorNote error={error} />
    </div>
  );
}

/** Repeating the same attempt keeps its key, so an answer that got lost never leads to paying twice. */
export function PayButton({
  amount,
  declined,
  pay,
  children,
}: {
  amount: string;
  declined: boolean;
  pay: (key: string) => Promise<void>;
  children?: React.ReactNode;
}) {
  const { run, busy, error } = useAction();
  const [key, setKey] = useState(() => crypto.randomUUID());
  const lost = error?.code === "unexpected";
  return (
    <div className="grid justify-items-start gap-3">
      {declined && !busy && !error && (
        <p role="alert" className="border-l-3 border-ember pl-4">
          The payment was declined. Nothing was paid. You can try again.
        </p>
      )}
      {lost ? (
        <p role="alert" className="border-l-3 border-ember pl-4">
          No answer came, so we do not know if this was paid. Press the button again. The same
          payment never counts twice.
        </p>
      ) : (
        <ErrorNote error={error} />
      )}
      <button
        type="button"
        disabled={busy}
        onClick={async () => {
          const done = await run(() => pay(key));
          // A declined payment has its answer, so the next press is a new attempt.
          if (done) setKey(crypto.randomUUID());
        }}
        className="button-ember"
      >
        {busy ? "Paying" : lost ? `Send again, ${amount}` : `Pay ${amount}`}
      </button>
      <p>Simulated payment. No card is asked for, and no money moves.</p>
      {children}
    </div>
  );
}
