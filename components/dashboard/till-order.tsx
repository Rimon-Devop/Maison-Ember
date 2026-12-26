"use client";

import { useState } from "react";
import { useQuote } from "@/components/order/quote";
import { ErrorNote, useAction } from "@/components/shared/use-action";
import { toApiError } from "@/lib/api/errors";
import {
  countDishes,
  dishCount,
  MAX_EACH,
  type OrderLine,
  setQuantity,
} from "@/features/ordering/order";
import type { OrderMenu } from "@/lib/api/orders";
import { quoteTillOrder, sendTillOrder } from "@/lib/api/till";
import { setCart } from "@/lib/cart";
import { formatMinor } from "@/lib/money";
import { CONTROL, describe, Field, QuietButton } from "./controls";
import { NO_DISCOUNT, TillDiscount } from "./till-discount";
import { useWorkspace } from "./workspace";

const PROBLEMS = {
  gone: "No longer on the menu. Remove it.",
  sold_out: "Sold out just now. Remove it.",
  not_enough: "Fewer are left. Choose a smaller number.",
  choices: "Its choices have changed. Remove it and add it again.",
};

/** The dishes that are not in the kitchen yet. */
export function TillOrder({
  menu,
  cart,
  lines,
  tableId,
  billId,
  seated,
  onSent,
}: {
  menu: OrderMenu;
  cart: string;
  lines: readonly OrderLine[];
  tableId: string | null;
  billId: string | null;
  seated: number | null;
  onSent: (billId: string) => void;
}) {
  const { branch, change } = useWorkspace();
  const { run, busy, error } = useAction();
  const [asked, setAsked] = useState(0);
  const [key, setKey] = useState(() => crypto.randomUUID());
  const [discount, setDiscount] = useState(NO_DISCOUNT);
  const { quote, error: quoteError } = useQuote(
    [branch.location_id, asked, discount.code, discount.rate],
    lines,
    () => quoteTillOrder(branch.location_id, lines, discount),
  );
  // Without an answer the order may have arrived. It is kept as it is, so sending again is safe.
  const lost = error?.code === "unexpected";
  const errors = error?.fieldErrors ?? {};
  const dishes = menu.sections.flatMap((section) => section.items);
  const problems = new Map(quote?.problems.map((item) => [item.line, item]));
  const number = (value: FormDataEntryValue | null) =>
    /^\d{1,3}$/.test(String(value ?? "").trim()) ? Number(value) : null;

  return (
    <section aria-labelledby="new-order" className="border border-hairline bg-white px-4 py-3.5">
      <h2 id="new-order" className="text-lg font-semibold">
        New order
      </h2>
      {lines.length === 0 && <p className="mt-1 text-stone">Tap a dish on the menu to add it.</p>}
      <ul>
        {lines.map((line, index) => {
          const dish = dishes.find((item) => item.id === line.itemId);
          const priced = quote?.lines[index];
          const problem = problems.get(index);
          return (
            <Line
              key={line.key}
              line={line}
              name={dish?.name ?? problem?.name ?? "A dish from the earlier menu"}
              options={(dish?.choices ?? [])
                .flatMap((choice) => choice.options)
                .filter((option) => option.id && line.options.includes(option.id))
                .map((option) => option.name)}
              total={priced ? formatMinor(priced.total, menu.currency) : ""}
              problem={problem && PROBLEMS[problem.reason]}
              locked={busy || lost}
              cart={cart}
            />
          );
        })}
      </ul>
      {lines.length > 0 && (
        <form
          noValidate
          className="mt-4 grid gap-4"
          onSubmit={async (event) => {
            event.preventDefault();
            if (!quote?.quote) return;
            const form = new FormData(event.currentTarget);
            const agreed = quote.quote;
            let bill = "";
            let refused = false;
            const done = await run(() =>
              change(async () => {
                const send = sendTillOrder(
                  {
                    locationId: branch.location_id,
                    billId,
                    tableId: billId ? null : tableId,
                    guests: billId || !tableId ? null : number(form.get("guests")),
                    name: billId || tableId ? "" : String(form.get("name")),
                    readyMinutes: tableId ? null : (number(form.get("ready")) ?? -1),
                    lines,
                    quote: agreed,
                    note: String(form.get("note")),
                    discount: quote.offerProblem ? NO_DISCOUNT : discount,
                  },
                  key,
                );
                bill = await send.catch((cause) => {
                  refused = toApiError(cause).code !== "unexpected";
                  throw cause;
                });
              }),
            );
            if (!done && !bill) {
              // A new total has to be seen before the order can be sent.
              if (refused) setAsked((current) => current + 1);
              return;
            }
            setKey(crypto.randomUUID());
            setDiscount(NO_DISCOUNT);
            onSent(bill);
            setCart(cart, () => []);
          }}
        >
          {!billId && tableId && (
            <Field id="guests" label="Guests, optional" error={errors.guests}>
              <input
                {...describe("guests", errors.guests)}
                name="guests"
                inputMode="numeric"
                maxLength={2}
                defaultValue={seated ?? ""}
                readOnly={lost}
                className={CONTROL}
              />
            </Field>
          )}
          {!billId && !tableId && (
            <Field id="name" label="Name to call, optional" error={errors.name}>
              <input
                {...describe("name", errors.name)}
                name="name"
                maxLength={80}
                autoComplete="off"
                readOnly={lost}
                className={CONTROL}
              />
            </Field>
          )}
          {!tableId && (
            <Field id="ready" label="Ready in, minutes" error={errors.ready}>
              <input
                {...describe("ready", errors.ready)}
                name="ready"
                inputMode="numeric"
                maxLength={3}
                defaultValue={menu.leadMinutes}
                readOnly={lost}
                className={CONTROL}
              />
            </Field>
          )}
          <Field id="note" label="Note for the kitchen, optional" error={errors.note}>
            <input
              {...describe("note", errors.note)}
              name="note"
              maxLength={300}
              autoComplete="off"
              readOnly={lost}
              className={CONTROL}
            />
          </Field>
          <TillDiscount
            key={`${discount.code} ${discount.rate}`}
            value={discount}
            problem={quote?.offerProblem ?? null}
            locked={busy || lost}
            onChange={setDiscount}
          />
          {(quote?.discount ?? 0) > 0 && (
            <p className="flex justify-between gap-4">
              <span>Taken off</span>
              <span className="tabular-nums">
                −{formatMinor(quote?.discount ?? 0, menu.currency)}
              </span>
            </p>
          )}
          {quote?.total !== undefined && (
            <p className="flex justify-between gap-4 text-lg font-bold">
              <span>This order</span>
              <span className="tabular-nums">{formatMinor(quote.total, menu.currency)}</span>
            </p>
          )}
          {lost ? (
            <p role="alert" className="border-l-3 border-ember pl-4">
              The restaurant system did not answer, so we do not know if the order arrived. Send it
              again. The same order is never made twice.
            </p>
          ) : (
            <ErrorNote error={error?.code === "invalid" ? null : (error ?? quoteError)} />
          )}
          <button
            type="submit"
            disabled={busy || (!quote?.quote && !lost)}
            className="button-ember min-h-14 w-full"
          >
            {busy
              ? "Sending"
              : lost
                ? "Send again"
                : quote?.quote
                  ? `Send ${dishCount(countDishes(lines))} to the kitchen`
                  : quote
                    ? "Fix the order to send it"
                    : "Waiting for the total"}
          </button>
          {quoteError && !lost && (
            <QuietButton onClick={() => setAsked((current) => current + 1)}>
              Ask for the total again
            </QuietButton>
          )}
        </form>
      )}
    </section>
  );
}

function Line({
  line,
  name,
  options,
  total,
  problem,
  locked,
  cart,
}: {
  line: OrderLine;
  name: string;
  options: string[];
  total: string;
  problem?: string;
  locked: boolean;
  cart: string;
}) {
  const [noting, setNoting] = useState(line.note !== "");
  const amount = (quantity: number) =>
    setCart(cart, (current) => setQuantity(current, line.key, quantity));
  const square =
    "size-12 rounded-control border border-stone text-xl font-semibold hover:border-charcoal disabled:border-hairline disabled:text-stone";
  return (
    <li className="border-b border-hairline py-3">
      <div className="flex items-baseline justify-between gap-3">
        <p className="min-w-0 font-semibold">{name}</p>
        <p className="shrink-0 tabular-nums">{total}</p>
      </div>
      {options.length > 0 && <p className="text-stone">{options.join(", ")}</p>}
      {problem && (
        <p role="alert" className="font-semibold text-ember">
          {problem}
        </p>
      )}
      <div className="mt-2 flex items-center gap-2">
        <button
          type="button"
          disabled={locked}
          aria-label={line.quantity === 1 ? `Remove ${name}` : `One less ${name}`}
          onClick={() => amount(line.quantity - 1)}
          className={square}
        >
          −
        </button>
        <p role="status" className="min-w-8 text-center text-lg tabular-nums">
          <span className="sr-only">{name}: </span>
          {line.quantity}
        </p>
        <button
          type="button"
          disabled={locked || line.quantity >= MAX_EACH}
          aria-label={`One more ${name}`}
          onClick={() => amount(line.quantity + 1)}
          className={square}
        >
          +
        </button>
        {!noting && (
          <button
            type="button"
            disabled={locked}
            aria-label={`Add a note to ${name}`}
            onClick={() => setNoting(true)}
            className="link ml-auto min-h-12 px-1"
          >
            Add a note
          </button>
        )}
      </div>
      {noting && (
        <input
          aria-label={`Note for ${name}`}
          autoFocus={line.note === ""}
          maxLength={120}
          readOnly={locked}
          defaultValue={line.note}
          onBlur={(event) => {
            const note = event.target.value.trim();
            if (note !== line.note) {
              setCart(cart, (current) =>
                current.map((item) => (item.key === line.key ? { ...item, note } : item)),
              );
            }
            if (!note) setNoting(false);
          }}
          className={`${CONTROL} mt-2`}
        />
      )}
    </li>
  );
}
