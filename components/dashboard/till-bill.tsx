"use client";

import { useState } from "react";
import { ErrorNote, useAction } from "@/components/shared/use-action";
import { localAt } from "@/features/reservations/request";
import { splitEqually } from "@/features/till/till";
import { setOrderStatus } from "@/lib/api/staff-orders";
import { checkVoucher } from "@/lib/api/offers";
import {
  addPayment,
  type Bill,
  closeBill,
  type Method,
  moveBill,
  refundPayment,
  type Till,
} from "@/lib/api/till";
import { formatMinor, toPrice } from "@/lib/money";
import { CONTROL, describe, Field, QuietButton } from "./controls";
import { METHOD_NAMES, ORDER_NAMES, orderSteps } from "./order-words";
import { OrderDrawer } from "./orders-page";
import { can, useWorkspace } from "./workspace";

type Order = Bill["orders"][number];
type Payment = Bill["payments"][number];
const GONE = ["rejected", "cancelled"];

export function TillBill({
  bill,
  tables,
  onReceipt,
  onSaid,
}: {
  bill: Bill;
  /** Tables without an open bill. */
  tables: Till["tables"];
  onReceipt: () => void;
  onSaid: (text: string) => void;
}) {
  const { branch } = useWorkspace();
  const [open, setOpen] = useState<string | null>(null);
  const money = (amount: number) => formatMinor(amount, bill.currency);
  return (
    <section aria-labelledby="bill-title" className="border border-hairline bg-white px-4 py-3.5">
      <h2 id="bill-title" className="text-lg font-semibold">
        Bill
      </h2>
      <ul>
        {bill.orders.map((order) => (
          <OrderOnBill
            key={order.id}
            order={order}
            money={money}
            onOpen={() => setOpen(order.id)}
          />
        ))}
      </ul>
      <dl className="mt-3 tabular-nums">
        {bill.discounts.map((item, index) => (
          <Sum key={index} term={`Taken off: ${item.name}`} detail={`−${money(item.amount)}`} />
        ))}
        <Sum term="Total" detail={money(bill.total)} />
        {bill.payments.length > 0 && <Sum term="Paid, simulated" detail={money(bill.paid)} />}
        <div className="mt-1 flex justify-between gap-4 text-xl font-bold">
          <dt>Still due</dt>
          <dd>{money(bill.due)}</dd>
        </div>
        {bill.deposit > 0 && (
          <Sum term="Deposit from the guest, not used yet" detail={money(bill.deposit)} />
        )}
      </dl>
      {bill.payments.length > 0 && (
        <ul className="mt-3 border-t border-hairline">
          {bill.payments.map((payment) => (
            <PaymentLine key={payment.id} payment={payment} money={money} onSaid={onSaid} />
          ))}
        </ul>
      )}
      {bill.due > 0 &&
        (can(branch, "tender.write") ? (
          <Pay bill={bill} onSaid={onSaid} />
        ) : (
          <p className="mt-4 border-l-3 border-ember pl-4">
            A cashier or a manager takes payments.
          </p>
        ))}
      <Close bill={bill} />
      <div className="mt-4 grid gap-4 border-t border-hairline pt-4">
        <QuietButton onClick={onReceipt} disabled={bill.total === 0}>
          Show the receipt
        </QuietButton>
        {bill.tableId && <Move bill={bill} tables={tables} onSaid={onSaid} />}
      </div>
      {open && <OrderDrawer key={open} id={open} onClose={() => setOpen(null)} />}
    </section>
  );
}

function Sum({ term, detail }: { term: string; detail: string }) {
  return (
    <div className="flex justify-between gap-4">
      <dt>{term}</dt>
      <dd>{detail}</dd>
    </div>
  );
}

function OrderOnBill({
  order,
  money,
  onOpen,
}: {
  order: Order;
  money: (amount: number) => string;
  onOpen: () => void;
}) {
  const { branch, change } = useWorkspace();
  const { run, busy, error } = useAction();
  const gone = GONE.includes(order.status);
  const next =
    order.status === "ready"
      ? orderSteps(order).find((step) => can(branch, step.needs))
      : undefined;
  return (
    <li className="border-b border-hairline py-2.5">
      <div className="flex flex-wrap items-center justify-between gap-x-4">
        <button type="button" onClick={onOpen} className="link min-h-11 font-semibold">
          {order.reference}
        </button>
        <p className={order.status === "ready" ? "font-bold text-pine" : "text-stone"}>
          {ORDER_NAMES[order.status]}
        </p>
      </div>
      <ul>
        {order.lines.map((line) => (
          <li key={line.id} className="flex justify-between gap-4">
            <span className={`min-w-0 ${gone ? "text-stone line-through" : ""}`}>
              {line.quantity} {line.name}
              {line.paid && <span className="text-pine">, paid</span>}
            </span>
            <span className="shrink-0 tabular-nums">{gone ? money(0) : money(line.due)}</span>
          </li>
        ))}
      </ul>
      {next && (
        <QuietButton
          disabled={busy}
          aria-label={`${next.label}, ${order.reference}`}
          onClick={() => void run(() => change(() => setOrderStatus(order, next.to)))}
          className="mt-2 w-full"
        >
          {next.label}
        </QuietButton>
      )}
      <ErrorNote error={error} />
    </li>
  );
}

const WAYS = [
  ["all", "Everything"],
  ["equal", "Equal shares"],
  ["dishes", "By dish"],
  ["other", "Another amount"],
] as const;
type Way = (typeof WAYS)[number][0];

function Pay({ bill, onSaid }: { bill: Bill; onSaid: (text: string) => void }) {
  const { branch, change, refresh } = useWorkspace();
  const { run, busy, error } = useAction();
  const [way, setWay] = useState<Way>("all");
  const [people, setPeople] = useState(Math.max(2, bill.guests ?? 2));
  const [picked, setPicked] = useState<string[]>([]);
  const [typed, setTyped] = useState("");
  const [method, setMethod] = useState<Method>("card");
  const [received, setReceived] = useState("");
  const [code, setCode] = useState("");
  const [voucher, setVoucher] = useState<{ code: string; lastFour: string; left: number } | null>(
    null,
  );
  const [refused, setRefused] = useState("");
  // One key for one exact payment. Repeating it is safe, and a different payment gets its own.
  const [sent, setSent] = useState({ what: "", key: "" });
  const money = (amount: number) => formatMinor(amount, bill.currency);
  const lost = error?.code === "unexpected";
  const lines = bill.orders
    .filter((order) => !GONE.includes(order.status))
    .flatMap((order) => order.lines)
    .filter((line) => !line.paid);
  const chosen = lines.filter((line) => picked.includes(line.id));
  const shares = splitEqually(bill.due, people);
  // A voucher or a deposit pays at most what is left on it.
  const limit = {
    card: Infinity,
    cash: Infinity,
    voucher: voucher?.left ?? 0,
    deposit: bill.deposit,
  }[method];
  const wanted = {
    all: bill.due,
    equal: shares[0] ?? 0,
    dishes: chosen.reduce((sum, line) => sum + line.due, 0),
    other: toPrice(typed) ?? 0,
  }[way];
  // Dishes are paid whole, so their price is never cut.
  const amount = way === "all" || way === "equal" ? Math.min(wanted, limit) : wanted;
  const cash = method === "cash" && received.trim() ? toPrice(received) : null;
  const valid = amount > 0 && amount <= bill.due && amount <= limit;
  const how = METHOD_NAMES[method];
  const errors = error?.fieldErrors ?? {};
  const look = () =>
    run(async () => {
      const found = await checkVoucher(branch.location_id, code.trim());
      setRefused(found.problem ?? "");
      if (!found.problem) {
        setVoucher({
          code: code.trim(),
          lastFour: found.lastFour ?? "",
          left: found.balance ?? 0,
        });
      }
    });
  return (
    <form
      noValidate
      aria-label="Take a payment"
      className="mt-4 grid gap-4 border-t border-charcoal pt-4"
      onSubmit={async (event) => {
        event.preventDefault();
        const payment = {
          code: method === "voucher" ? (voucher?.code ?? "") : "",
          method,
          amount,
          received: cash,
          items: way === "dishes" ? chosen.map((line) => line.id) : null,
        };
        const what = JSON.stringify(payment);
        const key = sent.what === what ? sent.key : crypto.randomUUID();
        setSent({ what, key });
        const done = await run(() => change(() => addPayment(bill, payment, key)));
        if (done) {
          const back = cash !== null ? ` Give back ${money(cash - amount)}.` : "";
          onSaid(`${money(amount)} recorded as paid ${how}.${back}`);
          setPicked([]);
          setTyped("");
          setReceived("");
          setCode("");
          setVoucher(null);
          if (method === "voucher" || method === "deposit") setMethod("card");
          if (way === "equal" && people > 2) setPeople(people - 1);
          else setWay(way === "dishes" ? "dishes" : "all");
        } else {
          // Shows what a colleague did, or whether an unanswered payment was recorded.
          await refresh().catch(() => {});
        }
      }}
    >
      <fieldset disabled={busy}>
        <legend className="mb-1.5 font-semibold">What to pay</legend>
        <div className="grid grid-cols-2 gap-2">
          {WAYS.map(([value, label]) => (
            <Choice key={value} name="way" checked={way === value} onChange={() => setWay(value)}>
              {label}
            </Choice>
          ))}
        </div>
      </fieldset>
      {way === "equal" && (
        <div>
          <Field id="people" label="People still to pay">
            <select
              {...describe("people")}
              value={people}
              onChange={(event) => setPeople(Number(event.target.value))}
              className={CONTROL}
            >
              {Array.from({ length: Math.max(20, people) - 1 }, (_, index) => (
                <option key={index}>{index + 2}</option>
              ))}
            </select>
          </Field>
          <p className="mt-1 text-stone">
            {shares.at(-1) === shares[0]
              ? `${people} shares of ${money(shares[0] ?? 0)}.`
              : `${shares.filter((share) => share === shares[0]).length} of ${money(shares[0] ?? 0)}, then ${shares.filter((share) => share !== shares[0]).length} of ${money(shares.at(-1) ?? 0)}.`}
          </p>
        </div>
      )}
      {way === "dishes" && (
        <fieldset disabled={busy}>
          <legend className="font-semibold">Dishes this guest pays for</legend>
          {lines.map((line) => (
            <label key={line.id} className="flex min-h-12 items-center gap-3">
              <input
                type="checkbox"
                checked={picked.includes(line.id)}
                onChange={(event) =>
                  setPicked(
                    event.target.checked
                      ? [...picked, line.id]
                      : picked.filter((id) => id !== line.id),
                  )
                }
                className="size-5 shrink-0 accent-charcoal"
              />
              <span className="min-w-0 flex-1">
                {line.quantity} {line.name}
              </span>
              <span className="tabular-nums">{money(line.due)}</span>
            </label>
          ))}
          {amount > bill.due && (
            <p role="alert" className="font-semibold text-ember">
              Only {money(bill.due)} is still due. Choose fewer dishes, or pay everything.
            </p>
          )}
        </fieldset>
      )}
      {way === "other" && (
        <Field
          id="amount"
          label="Amount"
          error={
            errors.amount ??
            (amount > bill.due ? `Only ${money(bill.due)} is still due.` : undefined)
          }
        >
          <input
            {...describe("amount", errors.amount ?? (amount > bill.due ? "over" : undefined))}
            inputMode="decimal"
            value={typed}
            onChange={(event) => setTyped(event.target.value)}
            className={CONTROL}
          />
        </Field>
      )}
      <fieldset disabled={busy}>
        <legend className="mb-1.5 font-semibold">How</legend>
        <div className="grid grid-cols-2 gap-2">
          <Choice name="method" checked={method === "card"} onChange={() => setMethod("card")}>
            Card
          </Choice>
          <Choice name="method" checked={method === "cash"} onChange={() => setMethod("cash")}>
            Cash
          </Choice>
          <Choice
            name="method"
            checked={method === "voucher"}
            onChange={() => setMethod("voucher")}
          >
            Voucher
          </Choice>
          {bill.deposit > 0 && (
            <Choice
              name="method"
              checked={method === "deposit"}
              onChange={() => setMethod("deposit")}
            >
              Deposit
            </Choice>
          )}
        </div>
      </fieldset>
      {method === "voucher" && !voucher && (
        <Field id="voucher" label="Voucher code" error={refused || errors.code}>
          <div className="flex gap-2">
            <input
              {...describe("voucher", refused || errors.code)}
              value={code}
              maxLength={40}
              autoComplete="off"
              onChange={(event) => setCode(event.target.value)}
              onKeyDown={(event) => {
                if (event.key !== "Enter") return;
                event.preventDefault();
                void look();
              }}
              className={CONTROL}
            />
            <QuietButton disabled={busy} onClick={() => void look()} className="shrink-0">
              Check it
            </QuietButton>
          </div>
        </Field>
      )}
      {method === "voucher" && voucher && (
        <div className="flex flex-wrap items-center justify-between gap-x-4">
          <p>
            Voucher ending in {voucher.lastFour}, {money(voucher.left)} left
          </p>
          <button type="button" onClick={() => setVoucher(null)} className="link min-h-11">
            Another voucher
          </button>
        </div>
      )}
      {amount > limit && limit > 0 && (
        <p role="alert" className="font-semibold text-ember">
          Only {money(limit)} is left on it. Choose another amount.
        </p>
      )}
      {method === "cash" && (
        <Field
          id="received"
          label="Cash received, optional"
          error={errors.received}
          help={cash !== null && cash >= amount ? `Give back ${money(cash - amount)}.` : undefined}
        >
          <input
            {...describe("received", errors.received, cash !== null && cash >= amount)}
            inputMode="decimal"
            value={received}
            onChange={(event) => setReceived(event.target.value)}
            className={CONTROL}
          />
        </Field>
      )}
      {lost ? (
        <p role="alert" className="border-l-3 border-ember pl-4">
          The restaurant system did not answer, so we do not know if this payment was recorded.
          Press the button again. The same payment never counts twice.
        </p>
      ) : (
        <ErrorNote
          error={
            error?.code === "invalid" && (errors.amount || errors.received || errors.code)
              ? null
              : error
          }
        />
      )}
      <div>
        <button type="submit" disabled={busy || !valid} className="button-ember min-h-14 w-full">
          {valid ? `Record ${money(amount)} ${how}` : "Choose what to pay"}
        </button>
        <p className="mt-2 text-stone">Simulated. No card is charged and no money is collected.</p>
      </div>
    </form>
  );
}

function Choice({
  name,
  checked,
  onChange,
  children,
}: {
  name: string;
  checked: boolean;
  onChange: () => void;
  children: string;
}) {
  return (
    <label className="flex min-h-12 items-center justify-center rounded-control border border-stone px-2 text-center font-semibold has-checked:border-charcoal has-checked:bg-charcoal has-checked:text-white has-focus-visible:outline-3 has-focus-visible:outline-offset-3 has-focus-visible:outline-ember">
      <input type="radio" name={name} checked={checked} onChange={onChange} className="sr-only" />
      {children}
    </label>
  );
}

function PaymentLine({
  payment,
  money,
  onSaid,
}: {
  payment: Payment;
  money: (amount: number) => string;
  onSaid: (text: string) => void;
}) {
  const { branch, change } = useWorkspace();
  const { run, busy, error } = useAction();
  const [asks, setAsks] = useState(false);
  const [key] = useState(() => crypto.randomUUID());
  const errors = error?.fieldErrors ?? {};
  const time = localAt(payment.at, branch.time_zone).time;
  const back = payment.kind === "refund";
  return (
    <li className="border-b border-hairline py-2 last:border-0">
      <div className="flex justify-between gap-4">
        <p className="min-w-0">
          {back ? "Given back" : "Paid"} {METHOD_NAMES[payment.method]}
          {payment.voucher && ` ending in ${payment.voucher}`}
          <span className="block text-stone">
            {payment.actor}, {time}
            {payment.reason && `: ${payment.reason}`}
          </span>
        </p>
        <p className="shrink-0 tabular-nums">
          {back && "−"}
          {money(payment.amount)}
        </p>
      </div>
      {!back && payment.left > 0 && can(branch, "refund.write") && (
        <button
          type="button"
          aria-expanded={asks}
          aria-label={`Give back the payment of ${money(payment.amount)}`}
          onClick={() => setAsks(!asks)}
          className="link min-h-11"
        >
          Give back
        </button>
      )}
      {asks && (
        <form
          noValidate
          className="grid gap-3 border-l-3 border-ember py-2 pl-4"
          onSubmit={async (event) => {
            event.preventDefault();
            const form = new FormData(event.currentTarget);
            const amount = toPrice(String(form.get("amount"))) ?? 0;
            const done = await run(() =>
              change(() => refundPayment(payment.id, amount, String(form.get("reason")), key)),
            );
            if (done) onSaid(`${money(amount)} recorded as given back.`);
          }}
        >
          <Field id={`back-${payment.id}`} label="Amount to give back" error={errors.amount}>
            <input
              {...describe(`back-${payment.id}`, errors.amount)}
              name="amount"
              inputMode="decimal"
              defaultValue={(payment.left / 100).toFixed(2)}
              className={CONTROL}
            />
          </Field>
          <Field id={`why-${payment.id}`} label="Reason" error={errors.reason}>
            <input
              {...describe(`why-${payment.id}`, errors.reason)}
              name="reason"
              maxLength={200}
              className={CONTROL}
            />
          </Field>
          <ErrorNote error={error?.code === "invalid" ? null : error} />
          <QuietButton type="submit" disabled={busy}>
            Record it as given back
          </QuietButton>
        </form>
      )}
    </li>
  );
}

function Close({ bill }: { bill: Bill }) {
  const { branch, change } = useWorkspace();
  const { run, busy, error } = useAction();
  if (bill.due > 0 || !can(branch, "tender.write")) return null;
  const waiting = bill.cooking + bill.ready > 0;
  return (
    <div className="mt-4 grid gap-2">
      <button
        type="button"
        disabled={busy || waiting}
        aria-describedby={waiting ? "close-help" : undefined}
        onClick={() => void run(() => change(() => closeBill(bill)))}
        className="button-ember min-h-14 w-full"
      >
        Close the bill
      </button>
      {waiting && (
        <p id="close-help" className="text-stone">
          An order has not reached the guest yet. Mark it as {bill.tableId ? "served" : "collected"}{" "}
          first.
        </p>
      )}
      <ErrorNote error={error} />
    </div>
  );
}

function Move({
  bill,
  tables,
  onSaid,
}: {
  bill: Bill;
  tables: Till["tables"];
  onSaid: (text: string) => void;
}) {
  const { change } = useWorkspace();
  const { run, busy, error } = useAction();
  return (
    <form
      noValidate
      onSubmit={async (event) => {
        event.preventDefault();
        const to = String(new FormData(event.currentTarget).get("table"));
        const done = await run(() => change(() => moveBill(bill, to)));
        if (done) onSaid(`Moved to table ${tables.find((table) => table.id === to)?.code}.`);
      }}
    >
      <Field id="move" label="Move to another table" error={error?.fieldErrors.table}>
        <div className="flex gap-2">
          <select {...describe("move", error?.fieldErrors.table)} name="table" className={CONTROL}>
            {tables.map((table) => (
              <option key={table.id} value={table.id}>
                {table.code}
              </option>
            ))}
          </select>
          <QuietButton type="submit" disabled={busy || tables.length === 0}>
            Move
          </QuietButton>
        </div>
      </Field>
      <ErrorNote error={error?.fieldErrors.table ? null : error} />
    </form>
  );
}
