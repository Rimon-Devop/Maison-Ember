"use client";

import { useState } from "react";
import { ErrorNote, useAction } from "@/components/shared/use-action";
import { useLoad } from "@/components/shared/use-load";
import { useTick } from "@/components/shared/use-tick";
import { formatDate, localAt } from "@/features/reservations/request";
import {
  getPayments,
  type OnlinePayment,
  type Payments,
  refundOnlinePayment,
  saveDeposit,
  type Scenario,
  SCENARIOS,
  setScenario,
} from "@/lib/api/payments";
import { formatMinor, fromPrice, toPrice } from "@/lib/money";
import { CONTROL, describe, Field, Panel, QuietButton, Saved } from "./controls";
import { Drawer } from "./drawer";
import { can, NotForRole, useWorkspace } from "./workspace";

export function PaymentsPage() {
  const { branch } = useWorkspace();
  if (!can(branch, "tender.write")) {
    return <NotForRole title="Payments" who="Only owners, managers and cashiers can see them." />;
  }
  return <Online key={branch.location_id} />;
}

function Online() {
  const { branch, version } = useWorkspace();
  const tick = useTick();
  const { data, error } = useLoad(`${version} ${tick}`, () => getPayments(branch.location_id));
  const [opened, setOpened] = useState<string | null>(null);
  const [said, setSaid] = useState("");
  const payment = data?.payments.find((item) => item.id === opened);
  return (
    <>
      <h1 className="text-2xl font-bold">Payments, {branch.city}</h1>
      <p className="mt-2 max-w-[65ch]">
        What guests paid on the website. Every payment is simulated and no money moves. Payments at
        the table are on the bill in the till.
      </p>
      <Saved>{said}</Saved>
      <ErrorNote error={error} />
      {!data && !error && <p role="status">Loading the payments</p>}
      {data && (
        <div className="grid items-start gap-6 xl:grid-cols-[minmax(0,1fr)_24rem]">
          <Panel title="Latest payments">
            <List payments={data.payments} onOpen={setOpened} />
          </Panel>
          <div className="grid gap-6">
            <Deposit key={data.version} data={data} onSaid={setSaid} />
            {data.demo && can(branch, "branch.write") && <Answers data={data} onSaid={setSaid} />}
          </div>
        </div>
      )}
      {payment && (
        <Drawer
          title={`${payment.kind === "deposit" ? "Deposit" : "Order"} ${payment.reference}`}
          onClose={() => setOpened(null)}
        >
          <Detail
            payment={payment}
            onSaved={(text) => {
              setOpened(null);
              setSaid(text);
            }}
          />
        </Drawer>
      )}
    </>
  );
}

/** What happened to the money, in one or two words. */
function state(payment: OnlinePayment): string {
  if (payment.status === "paid") {
    return payment.left === payment.amount
      ? "Paid"
      : payment.left === 0 && payment.events.every((event) => event.kind === "captured")
        ? "Paid, all on the bill"
        : payment.events.some((event) => event.kind === "refunded")
          ? payment.left === 0
            ? "Given back"
            : "Partly given back"
          : "Paid, partly on the bill";
  }
  if (payment.status === "waiting") return payment.declined ? "Declined" : "Not paid yet";
  return {
    processing: "Waiting for an answer",
    expired: "Not paid in time",
    cancelled: "Not needed",
  }[payment.status];
}

function List({
  payments,
  onOpen,
}: {
  payments: readonly OnlinePayment[];
  onOpen: (id: string) => void;
}) {
  const { branch } = useWorkspace();
  if (payments.length === 0) return <p className="mt-1 text-stone">None yet.</p>;
  return (
    <ul className="mt-1">
      {payments.map((payment) => {
        const at = localAt(payment.at, branch.time_zone);
        return (
          <li
            key={payment.id}
            className="grid gap-x-5 border-b border-hairline py-2 last:border-0 sm:grid-cols-[minmax(0,1fr)_auto]"
          >
            <div className="min-w-0">
              <button
                type="button"
                onClick={() => onOpen(payment.id)}
                className="link min-h-11 text-left font-semibold"
              >
                {payment.kind === "deposit" ? "Deposit" : "Order"} {payment.reference}
              </button>
              <p className="text-stone">
                {formatDate(at.date)}, {at.time}
                {payment.voucher && `, voucher ending in ${payment.voucher}`}
              </p>
            </div>
            <p className="sm:text-right">
              <span className="font-semibold tabular-nums">
                {formatMinor(payment.amount, branch.currency)}
              </span>
              <span className="ml-3 sm:ml-0 sm:block">{state(payment)}</span>
            </p>
          </li>
        );
      })}
    </ul>
  );
}

function Detail({ payment, onSaved }: { payment: OnlinePayment; onSaved: (text: string) => void }) {
  const { branch, change } = useWorkspace();
  const { run, busy, error } = useAction();
  const [key] = useState(() => crypto.randomUUID());
  const errors = error?.fieldErrors ?? {};
  const money = (amount: number) => formatMinor(amount, branch.currency);
  const when = (instant: string) => {
    const at = localAt(instant, branch.time_zone);
    return `${formatDate(at.date)}, ${at.time}`;
  };
  return (
    <>
      <p>
        <strong className="tabular-nums">{money(payment.amount)}</strong>,{" "}
        {state(payment).toLowerCase()}
        {payment.attempts > 1 && `, ${payment.attempts} attempts`}
      </p>
      {payment.startsAt && <p>For a table on {when(payment.startsAt)}.</p>}
      <h3 className="mt-6 border-b border-charcoal pb-1 font-semibold">What happened</h3>
      {payment.events.length === 0 && <p className="mt-2 text-stone">No money came in.</p>}
      <ul>
        {payment.events.map((event) => (
          <li key={event.at + event.kind} className="border-b border-hairline py-2">
            <p className="flex justify-between gap-4">
              <span>{event.kind === "captured" ? "Paid" : "Given back"}</span>
              <span className="tabular-nums">
                {event.kind === "refunded" && "−"}
                {money(event.amount)}
              </span>
            </p>
            <p className="text-stone">
              {when(event.at)}
              {event.reason && `: ${event.reason}`}
            </p>
          </li>
        ))}
      </ul>
      {payment.left > 0 && can(branch, "refund.write") && (
        <form
          noValidate
          aria-label="Give money back"
          className="mt-6 grid gap-4"
          onSubmit={async (event) => {
            event.preventDefault();
            const form = new FormData(event.currentTarget);
            const amount = toPrice(String(form.get("amount"))) ?? 0;
            const done = await run(() =>
              change(() =>
                refundOnlinePayment(payment.id, amount, String(form.get("reason")), key),
              ),
            );
            if (done) onSaved(`${money(amount)} recorded as given back.`);
          }}
        >
          <p>
            {money(payment.left)} of it is not on a bill and was not given back.{" "}
            {payment.method === "voucher" && "It goes back on the voucher."}
          </p>
          <Field id="amount" label="Amount to give back" error={errors.amount}>
            <input
              {...describe("amount", errors.amount)}
              name="amount"
              inputMode="decimal"
              defaultValue={fromPrice(payment.left)}
              className={CONTROL}
            />
          </Field>
          <Field id="reason" label="Reason" error={errors.reason}>
            <input
              {...describe("reason", errors.reason)}
              name="reason"
              maxLength={200}
              className={CONTROL}
            />
          </Field>
          <ErrorNote error={error?.code === "invalid" ? null : error} />
          <button type="submit" disabled={busy} className="button-ember">
            Give it back, simulated
          </button>
        </form>
      )}
      {payment.status === "paid" && payment.left === 0 && (
        <p className="mt-5">
          Nothing is left here. Money that is on a bill is given back from the till.
        </p>
      )}
    </>
  );
}

function Deposit({ data, onSaid }: { data: Payments; onSaid: (text: string) => void }) {
  const { branch, change } = useWorkspace();
  const { run, busy, error } = useAction();
  const errors = error?.fieldErrors ?? {};
  const sign = branch.currency === "GBP" ? "£" : "€";
  if (!can(branch, "branch.write")) {
    return (
      <Panel title="Deposits">
        <p className="mt-1">
          {data.deposit > 0
            ? `${formatMinor(data.deposit, branch.currency)} for each guest, from ${data.depositFrom} guests.`
            : "This restaurant asks for no deposit."}
        </p>
      </Panel>
    );
  }
  return (
    <Panel title="Deposits">
      <p className="mt-1">
        Online bookings of larger groups can ask for a deposit. The table is held for 10 minutes
        while the guest pays.
      </p>
      {data.manual && (
        <p className="mt-2 border-l-3 border-ember pl-3">
          Not used now, because staff confirm every booking here.
        </p>
      )}
      <form
        noValidate
        className="mt-4 grid gap-4"
        onSubmit={async (event) => {
          event.preventDefault();
          const form = new FormData(event.currentTarget);
          const from = String(form.get("from")).trim();
          const done = await run(() =>
            change(() =>
              saveDeposit(
                branch.location_id,
                data.version,
                toPrice(String(form.get("deposit"))) ?? 0,
                /^\d{1,3}$/.test(from) ? Number(from) : 0,
              ),
            ),
          );
          if (done) onSaid("Deposit rule saved. It counts for new bookings.");
        }}
      >
        <Field
          id="deposit"
          label={`For each guest, ${sign}`}
          help="0 means no deposit."
          error={errors.amount}
        >
          <input
            {...describe("deposit", errors.amount, true)}
            name="deposit"
            inputMode="decimal"
            defaultValue={fromPrice(data.deposit)}
            className={CONTROL}
          />
        </Field>
        <Field id="from" label="From how many guests" error={errors.from}>
          <input
            {...describe("from", errors.from)}
            name="from"
            inputMode="numeric"
            defaultValue={data.depositFrom}
            className={CONTROL}
          />
        </Field>
        <ErrorNote error={error?.code === "invalid" ? null : error} />
        <QuietButton type="submit" disabled={busy}>
          Save the deposit rule
        </QuietButton>
      </form>
    </Panel>
  );
}

const ANSWERS: Record<Scenario, [string, string]> = {
  paid: ["Paid", "The answer comes at once."],
  declined: ["Declined", "The payment is refused, and the guest can try again."],
  slow: ["Slow", "The answer comes after 12 seconds."],
  late: ["Too late", "The answer comes after the table is given up, and the money goes back."],
  silent: ["No answer", "The payment stays open until its time runs out."],
};

/** Only in a private demo, so a visitor can see each case. */
function Answers({ data, onSaid }: { data: Payments; onSaid: (text: string) => void }) {
  const { branch, change } = useWorkspace();
  const { run, busy, error } = useAction();
  // Shows the choice at once, and goes back if the server refuses it.
  const [picked, setPicked] = useState<Scenario | null>(null);
  const current = picked ?? data.scenario;
  return (
    <Panel title="Test answers">
      <fieldset disabled={busy} className="mt-1">
        <legend>What the simulated payment provider says next in this demo.</legend>
        {SCENARIOS.map((scenario) => (
          <label
            key={scenario}
            className="flex min-h-11 items-start gap-3 border-b border-hairline py-2 last:border-0"
          >
            <input
              type="radio"
              name="scenario"
              checked={current === scenario}
              onChange={async () => {
                setPicked(scenario);
                const done = await run(() =>
                  change(() => setScenario(branch.location_id, scenario)),
                );
                setPicked(null);
                if (done) onSaid(`The next answer is: ${ANSWERS[scenario][0].toLowerCase()}.`);
              }}
              className="mt-1 size-5 shrink-0 accent-charcoal"
            />
            <span>
              <strong className="font-semibold">{ANSWERS[scenario][0]}</strong>
              <span className="block text-stone">{ANSWERS[scenario][1]}</span>
            </span>
          </label>
        ))}
      </fieldset>
      <ErrorNote error={error} />
    </Panel>
  );
}
