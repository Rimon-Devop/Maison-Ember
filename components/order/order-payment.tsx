"use client";

import { useState } from "react";
import { PayButton, PaymentList, WaitingForAnswer } from "@/components/booking/payment-parts";
import { useLanguage } from "@/components/shared/language";
import { ErrorNote, useAction } from "@/components/shared/use-action";
import type { Order } from "@/lib/api/orders";
import { checkOrder, payOrder, payWithVoucher } from "@/lib/api/payments";
import { formatMinor } from "@/lib/money";
import { fromServer, t } from "@/lib/words";

/** Paying is a choice. The restaurant takes what is left when the guest is there. */
export function OrderPayment({
  order,
  token,
  onChange,
}: {
  order: Order;
  token: string;
  onChange: (order: Order) => void;
}) {
  useLanguage();
  const amount = formatMinor(order.due, order.currency);
  const waiting = order.payments.some((payment) => payment.status === "processing");
  const declined = order.payments.some(
    (payment) => payment.status === "waiting" && payment.declined,
  );
  if (order.payments.length === 0 && order.due === 0) return null;
  return (
    <section aria-labelledby="payment" className="mt-8">
      <h2 id="payment" className="type-heading">
        {t("Payment")}
      </h2>
      <div className="mt-2">
        <PaymentList payments={order.payments} currency={order.currency} />
      </div>
      <div className="mt-4">
        {waiting ? (
          <WaitingForAnswer check={async () => onChange(await checkOrder(token))} />
        ) : order.due > 0 ? (
          <>
            <p className="mb-4 max-w-[58ch]">
              {t("{amount} is left to pay at the restaurant. You can also pay it here now.", {
                amount,
              })}
            </p>
            <PayButton
              amount={amount}
              declined={declined}
              pay={async (key) => onChange(await payOrder(token, key))}
            >
              <VoucherForm token={token} onChange={onChange} />
            </PayButton>
          </>
        ) : (
          order.payments.some((payment) => payment.refunded < payment.amount) && (
            <p role="status" className="font-semibold">
              {t("Nothing is left to pay online.")}
            </p>
          )
        )}
      </div>
    </section>
  );
}

function VoucherForm({ token, onChange }: { token: string; onChange: (order: Order) => void }) {
  useLanguage();
  const { run, busy, error } = useAction();
  const [open, setOpen] = useState(false);
  const [problem, setProblem] = useState("");
  // One key for one code, so sending the same code again after a lost answer is safe.
  const [sent, setSent] = useState({ code: "", key: "" });
  if (!open) {
    return (
      <button
        type="button"
        onClick={() => setOpen(true)}
        className="link min-h-11 text-lg font-semibold"
      >
        {t("Pay with a voucher")}
      </button>
    );
  }
  return (
    <form
      noValidate
      className="mt-3 w-full max-w-md"
      onSubmit={(event) => {
        event.preventDefault();
        const code = String(new FormData(event.currentTarget).get("voucher")).trim();
        setProblem(code ? "" : t("Enter the code on your voucher."));
        if (!code) return;
        const key = sent.code === code ? sent.key : crypto.randomUUID();
        setSent({ code, key });
        void run(async () => {
          const answer = await payWithVoucher(token, code, key);
          if ("problem" in answer) setProblem(answer.problem);
          else onChange(answer);
        });
      }}
    >
      <label htmlFor="voucher" className="mb-2 block font-semibold">
        {t("Voucher code")}
      </label>
      <div className="flex gap-3">
        <input
          id="voucher"
          name="voucher"
          autoFocus
          maxLength={40}
          autoComplete="off"
          autoCapitalize="characters"
          aria-invalid={problem ? true : undefined}
          aria-describedby={problem ? "voucher-problem" : undefined}
          className="field min-w-0"
        />
        <button
          type="submit"
          disabled={busy}
          className="shrink-0 rounded-control border border-charcoal px-4 font-semibold"
        >
          {busy ? t("Checking") : t("Use it")}
        </button>
      </div>
      {problem && (
        <p id="voucher-problem" role="alert" className="mt-2 font-semibold text-ember-deep">
          {fromServer(problem)}
        </p>
      )}
      <ErrorNote error={error} />
    </form>
  );
}
