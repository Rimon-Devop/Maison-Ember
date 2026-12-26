"use client";

import Link from "next/link";
import { useState } from "react";
import { useLanguage } from "@/components/shared/language";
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
import { fromServer, msg, t } from "@/lib/words";
import type { SeatedAt } from "./order-page";

export interface OrderState {
  menu: OrderMenu;
  table?: SeatedAt;
  cart: string;
  lines: readonly OrderLine[];
  /** Empty while the server is working out the total. */
  quote: Quote | null;
  error: ApiError | null;
  /** The offer code that the guest entered, or empty. */
  code: string;
  setCode: (code: string) => void;
  refresh: () => void;
}

const PROBLEMS = {
  gone: msg("No longer on the menu. Remove it to continue."),
  sold_out: msg("Sold out just now. Remove it to continue."),
  not_enough: msg("Fewer are left. Choose a smaller number."),
  choices: msg("Its choices have changed. Remove it and add it again."),
};

/** The guest's order as a kitchen docket on the pass. */
export function Docket({
  menu,
  table,
  cart,
  lines,
  quote,
  error,
  code,
  setCode,
  refresh,
  checkoutLink,
}: OrderState & { checkoutLink?: string }) {
  useLanguage();
  const dishes = menu.sections.flatMap((section) => section.items);
  const problems = new Map(quote?.problems.map((problem) => [problem.line, problem]));
  const names = lines.map((line, index) =>
    t(
      dishes.find((dish) => dish.id === line.itemId)?.name ??
        problems.get(index)?.name ??
        msg("A dish from the earlier menu"),
    ),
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
          {t("Your order")}
        </h2>
        <p>
          {table
            ? t("Table {table}", { table: table.table })
            : t("Pickup, {city}", { city: t(menu.city) })}
        </p>
      </div>
      {lines.length === 0 && (
        <p className="mt-4 text-lg">{t("Nothing here yet. Add a dish from the menu.")}</p>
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
              {options.length > 0 && (
                <p className="text-ink-soft">{options.map((name) => t(name)).join(", ")}</p>
              )}
              {line.note && (
                <p className="break-words text-ink-soft">
                  {t("Note: {note}", { note: line.note })}
                </p>
              )}
              {problem && (
                <p role="alert" className="mt-1 font-semibold text-ember-deep">
                  {t(PROBLEMS[problem.reason])}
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
          <OfferCode
            key={code}
            offers={menu.offers.filter((offer) =>
              offer.channels.includes(table ? "table" : "online"),
            )}
            code={code}
            problem={quote?.offerProblem ?? null}
            onChange={setCode}
          />
          <div aria-live="polite" className="mt-4">
            {quote?.total !== undefined && quote.tax !== undefined ? (
              <>
                {quote.offer && (
                  <p className="flex justify-between gap-4 pb-2">
                    <span>{quote.offer.name}</span>
                    <span className="shrink-0 tabular-nums">
                      −{formatMinor(quote.discount ?? 0, menu.currency)}
                    </span>
                  </p>
                )}
                <p className="flex justify-between gap-4 text-xl font-bold">
                  <span>{t("Total")}</span>
                  <span className="tabular-nums">{formatMinor(quote.total, menu.currency)}</span>
                </p>
                {quote.tax > 0 && (
                  <p className="text-ink-soft">
                    {t("Includes {tax} tax, at an example rate of {rate}.", {
                      tax: formatMinor(quote.tax, menu.currency),
                      rate: ratePercent(quote.taxRate ?? 0),
                    })}
                  </p>
                )}
              </>
            ) : (
              !error && (
                <p className="text-lg">
                  {quote ? t("Fix the lines above to see the total.") : t("Checking the total")}
                </p>
              )
            )}
          </div>
          {error && (
            <div className="mt-2">
              <ErrorNote error={error} />
              <button type="button" onClick={refresh} className="link min-h-11">
                {t("Try again")}
              </button>
            </div>
          )}
          {checkoutLink &&
            (quote?.quote ? (
              <Link href={checkoutLink} className="button-ember mt-5 w-full">
                {t("Continue with {dishes}", { dishes: dishCount(countDishes(lines)) })}
              </Link>
            ) : (
              <button type="button" disabled className="button-ember mt-5 w-full">
                {quote ? t("Fix the order to continue") : t("Waiting for the total")}
              </button>
            ))}
        </>
      )}
    </section>
  );
}

/** The code changes nothing by itself. The server says whether it fits this order. */
function OfferCode({
  offers,
  code,
  problem,
  onChange,
}: {
  offers: OrderMenu["offers"];
  code: string;
  problem: string | null;
  onChange: (code: string) => void;
}) {
  useLanguage();
  const [typed, setTyped] = useState(code);
  if (code && !problem) {
    return (
      <p className="mt-3 flex flex-wrap items-center justify-between gap-x-4">
        <span>
          {t("Offer code")} <strong>{code.toUpperCase()}</strong>
        </span>
        <button type="button" onClick={() => onChange("")} className="link min-h-11">
          {t("Remove the code")}
        </button>
      </p>
    );
  }
  const use = (value: string) => onChange(value.trim());
  return (
    <div className="mt-4">
      <label htmlFor="offer" className="mb-2 block font-semibold">
        {t("Offer code, optional")}
      </label>
      <div className="flex gap-3">
        <input
          id="offer"
          value={typed}
          maxLength={40}
          autoComplete="off"
          autoCapitalize="characters"
          aria-invalid={problem ? true : undefined}
          aria-describedby={problem ? "offer-problem" : undefined}
          onChange={(event) => setTyped(event.target.value)}
          onKeyDown={(event) => {
            // Inside the checkout this field must not send the order.
            if (event.key !== "Enter") return;
            event.preventDefault();
            use(typed);
          }}
          className="field min-w-0"
        />
        <button
          type="button"
          onClick={() => use(typed)}
          className="min-h-11 shrink-0 rounded-control border border-charcoal px-4 font-semibold hover:bg-ivory"
        >
          {t("Use it")}
        </button>
      </div>
      {problem && (
        <p id="offer-problem" role="alert" className="mt-2 font-semibold text-ember-deep">
          {fromServer(problem)}
        </p>
      )}
      {offers.map((offer) => (
        <p key={offer.code} className="mt-1">
          <button type="button" onClick={() => use(offer.code)} className="link min-h-11 text-left">
            {t("{name}, with code {code}", { name: offer.name, code: offer.code })}
          </button>
        </p>
      ))}
    </div>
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
  useLanguage();
  const square =
    "size-11 rounded-control border border-stone text-xl font-semibold hover:border-charcoal disabled:border-crease disabled:text-ink-soft";
  return (
    <div className="mt-2 flex items-center gap-2">
      <button
        type="button"
        disabled={quantity <= 1}
        aria-label={t("One less {name}", { name })}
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
        aria-label={t("One more {name}", { name })}
        onClick={() => onChange(quantity + 1)}
        className={square}
      >
        +
      </button>
      <button
        type="button"
        aria-label={t("Remove {name}", { name })}
        onClick={() => {
          onChange(0);
          // The button is about to disappear, so the focus moves to the list's title.
          document.getElementById("your-order-title")?.closest("section")?.focus();
        }}
        className="link ml-auto min-h-11 px-1"
      >
        {t("Remove")}
      </button>
    </div>
  );
}
