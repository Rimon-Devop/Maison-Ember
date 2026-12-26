"use client";

import { useState } from "react";
import { fieldProps, GuestField } from "@/components/booking/guest-fields";
import { ErrorNote, useAction } from "@/components/shared/use-action";
import { useLoad } from "@/components/shared/use-load";
import { formatDate } from "@/features/reservations/request";
import { getMyVouchers, keepVoucher } from "@/lib/api/offers";
import { formatMinor } from "@/lib/money";

/** What is left on the guest's vouchers. The full code is never stored, so it cannot be shown. */
export function MyVouchers() {
  const [saves, setSaves] = useState(0);
  const { data, error: loadError } = useLoad(`${saves}`, async () => ({
    vouchers: await getMyVouchers(),
    now: Date.now(),
  }));
  const { run, busy, error } = useAction();
  const [problem, setProblem] = useState("");
  return (
    <section aria-labelledby="vouchers">
      <h2 id="vouchers" className="type-heading">
        Your vouchers
      </h2>
      <p className="mt-3 max-w-[58ch]">
        Keep the code of each voucher. You need it to pay, and only its last four characters are
        shown here.
      </p>
      <ErrorNote error={loadError} />
      {!data && !loadError && <p role="status">Loading your vouchers</p>}
      <ul className="mt-2">
        {data?.vouchers.map((voucher) => (
          <li key={voucher.id} className="border-b border-crease py-4">
            <div className="flex flex-wrap items-baseline justify-between gap-x-6">
              <p className="text-lg font-semibold">Voucher ending in {voucher.lastFour}</p>
              <p className="tabular-nums">{formatMinor(voucher.balance, voucher.currency)} left</p>
            </div>
            <p className="text-ink-soft">
              {!voucher.active
                ? "Withdrawn by the restaurant"
                : Date.parse(voucher.expiresAt) <= data.now
                  ? "Expired"
                  : `Works until ${formatDate(lastDay(voucher.expiresAt))}`}
            </p>
            {voucher.uses.map((use) => (
              <p key={use.at} className="flex justify-between gap-6 text-ink-soft">
                <span>
                  {use.amount < 0 ? "Used" : "Put back"} in {use.city},{" "}
                  {formatDate(use.at.slice(0, 10))}
                </span>
                <span className="tabular-nums">
                  {formatMinor(Math.abs(use.amount), voucher.currency)}
                </span>
              </p>
            ))}
          </li>
        ))}
      </ul>
      <form
        noValidate
        className="mt-5 grid max-w-[40rem] items-end gap-4 sm:grid-cols-[1fr_auto]"
        onSubmit={async (event) => {
          event.preventDefault();
          const form = event.currentTarget;
          const code = String(new FormData(form).get("voucher")).trim();
          setProblem(code ? "" : "Enter the code on your voucher.");
          if (!code) return;
          let refused = "";
          const done = await run(async () => {
            refused = (await keepVoucher(code)).problem ?? "";
          });
          setProblem(refused);
          if (!done || refused) return;
          form.reset();
          setSaves((current) => current + 1);
        }}
      >
        <GuestField id="voucher" label="Voucher code" error={problem || undefined}>
          <input
            {...fieldProps("voucher", problem || undefined)}
            maxLength={40}
            autoComplete="off"
          />
        </GuestField>
        <button
          type="submit"
          disabled={busy}
          className="min-h-[3.25rem] rounded-control border border-charcoal px-5 font-semibold"
        >
          {busy ? "Saving" : "Add the voucher"}
        </button>
        <ErrorNote error={error} />
      </form>
    </section>
  );
}

/** It ends at midnight, so the day before is the last one it works. */
const lastDay = (expiresAt: string) =>
  new Date(Date.parse(expiresAt) - 12 * 3_600_000).toISOString().slice(0, 10);
