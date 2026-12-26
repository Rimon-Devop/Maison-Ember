"use client";

import Link from "next/link";
import { ErrorNote } from "@/components/shared/use-action";
import {
  dishCount,
  countDishes,
  MAX_EACH,
  type OrderLine,
  ratePercent,
  setQuantity,
} from "@/features/ordering/order";
import type { ApiError } from "@/lib/api/errors";
import type { OrderMenu, Quote } from "@/lib/api/orders";
import { setCart } from "@/lib/cart";
import { formatMinor } from "@/lib/money";
import type { SeatedAt } from "./order-page";

export interface OrderState {
  menu: OrderMenu;
  table?: SeatedAt;
  cart: string;
  lines: readonly OrderLine[];
  /** Empty while the server is working out the total. */
  quote: Quote | null;
  error: ApiError | null;
  refresh: () => void;
}

const PROBLEMS = {
  gone: "No longer on the menu. Remove it to continue.",
  sold_out: "Sold out just now. Remove it to continue.",
  not_enough: "Fewer are left. Choose a smaller number.",
  choices: "Its choices have changed. Remove it and add it again.",
};

/** The guest's order as a kitchen docket on the pass. */
export function Docket({
  menu,
  table,
  cart,
  lines,
  quote,
  error,
  refresh,
  checkoutLink,
}: OrderState & { checkoutLink?: string }) {
  const dishes = menu.sections.flatMap((section) => section.items);
  const problems = new Map(quote?.problems.map((problem) => [problem.line, problem]));
  const names = lines.map(
    (line, index) =>
      dishes.find((dish) => dish.id === line.itemId)?.name ??
      problems.get(index)?.name ??
      "A dish from the earlier menu",
  );
  return (
    <section
      id="your-order"
      tabIndex={-1}
      aria-labelledby="your-order-title"
      className="min-w-0 scroll-mt-4 border-t-4 border-brass bg-bone px-6 py-7 lg:sticky lg:top-6 lg:max-h-[calc(100svh-3rem)] lg:overflow-y-auto"
    >
      <div className="flex flex-wrap items-baseline justify-between gap-x-4">
        <h2 id="your-order-title" className="type-heading">
          Your order
        </h2>
        <p>{table ? `Table ${table.table}` : `Pickup, ${menu.city}`}</p>
      </div>
      {lines.length === 0 && (
        <p className="mt-4 text-lg">Nothing here yet. Add a dish from the menu.</p>
      )}
      <ul className="mt-3">
        {lines.map((line, index) => {
          const name = names[index] ?? "";
          const priced = quote?.lines[index];
          const problem = problems.get(index);
          const options =
            priced?.options.map((option) => option.name) ??
            dishes
              .find((dish) => dish.id === line.itemId)
              ?.choices.flatMap((choice) => choice.options)
              .filter((option) => option.id && line.options.includes(option.id))
              .map((option) => option.name) ??
            [];
          return (
            <li key={line.key} className="border-b border-crease py-3.5">
              <div className="flex items-baseline justify-between gap-4">
                <p className="min-w-0 font-semibold">
                  {!checkoutLink && `${line.quantity} × `}
                  {name}
                </p>
                <p className="shrink-0 tabular-nums">
                  {priced && formatMinor(priced.total, menu.currency)}
                </p>
              </div>
              {options.length > 0 && <p className="text-ink-soft">{options.join(", ")}</p>}
              {line.note && <p className="break-words text-ink-soft">Note: {line.note}</p>}
              {problem && (
                <p role="alert" className="mt-1 font-semibold text-ember-deep">
                  {PROBLEMS[problem.reason]}
                </p>
              )}
              {checkoutLink && (
                <Amount
                  name={name}
                  quantity={line.quantity}
                  onChange={(quantity) =>
                    setCart(cart, (current) => setQuantity(current, line.key, quantity))
                  }
                />
              )}
            </li>
          );
        })}
      </ul>
      {lines.length > 0 && (
        <>
          <div aria-live="polite" className="mt-4">
            {quote?.total !== undefined && quote.tax !== undefined ? (
              <>
                <p className="flex justify-between gap-4 text-xl font-bold">
                  <span>Total</span>
                  <span className="tabular-nums">{formatMinor(quote.total, menu.currency)}</span>
                </p>
                {quote.tax > 0 && (
                  <p className="text-ink-soft">
                    Includes {formatMinor(quote.tax, menu.currency)} tax, at an example rate of{" "}
                    {ratePercent(quote.taxRate ?? 0)}.
                  </p>
                )}
              </>
            ) : (
              !error && (
                <p className="text-lg">
                  {quote ? "Fix the lines above to see the total." : "Checking the total"}
                </p>
              )
            )}
          </div>
          {error && (
            <div className="mt-2">
              <ErrorNote error={error} />
              <button type="button" onClick={refresh} className="link min-h-11">
                Try again
              </button>
            </div>
          )}
          {checkoutLink &&
            (quote?.quote ? (
              <Link href={checkoutLink} className="button-ember mt-5 w-full">
                Continue with {dishCount(countDishes(lines))}
              </Link>
            ) : (
              <button type="button" disabled className="button-ember mt-5 w-full">
                {quote ? "Fix the order to continue" : "Waiting for the total"}
              </button>
            ))}
        </>
      )}
    </section>
  );
}

function Amount({
  name,
  quantity,
  onChange,
}: {
  name: string;
  quantity: number;
  onChange: (quantity: number) => void;
}) {
  const square =
    "size-11 rounded-control border border-stone text-xl font-semibold hover:border-charcoal disabled:border-crease disabled:text-ink-soft";
  return (
    <div className="mt-2 flex items-center gap-2">
      <button
        type="button"
        disabled={quantity <= 1}
        aria-label={`One less ${name}`}
        onClick={() => onChange(quantity - 1)}
        className={square}
      >
        −
      </button>
      <p role="status" className="min-w-8 text-center text-lg tabular-nums">
        <span className="sr-only">{name}: </span>
        {quantity}
      </p>
      <button
        type="button"
        disabled={quantity >= MAX_EACH}
        aria-label={`One more ${name}`}
        onClick={() => onChange(quantity + 1)}
        className={square}
      >
        +
      </button>
      <button
        type="button"
        aria-label={`Remove ${name}`}
        onClick={() => {
          onChange(0);
          // The button is about to disappear, so the focus moves to the list's title.
          document.getElementById("your-order-title")?.closest("section")?.focus();
        }}
        className="link ml-auto min-h-11 px-1"
      >
        Remove
      </button>
    </div>
  );
}
