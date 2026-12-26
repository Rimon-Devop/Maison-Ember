"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { AccountFill } from "@/components/account/account-fill";
import {
  ContactFields,
  fieldProps,
  GuestField,
  readContact,
  useFocusProblem,
} from "@/components/booking/guest-fields";
import { TimeChoice } from "@/components/booking/time-choice";
import { useLanguage } from "@/components/shared/language";
import { ErrorNote, useAction } from "@/components/shared/use-action";
import { useLoad } from "@/components/shared/use-load";
import { addDays, formatDate, localToday } from "@/features/reservations/request";
import type { Contact } from "@/lib/api/bookings";
import { findPickupTimes, type OrderMenu, placeOrder } from "@/lib/api/orders";
import { setCart } from "@/lib/cart";
import { keepLink, linkPage } from "@/lib/guest-links";
import { formatMinor } from "@/lib/money";
import { fromServer, msg, t } from "@/lib/words";
import { Docket, type OrderState } from "./docket";

const NO_PICKUP = {
  no_orders: msg("This restaurant takes no online orders right now."),
  closed_that_day: msg("The restaurant is closed on this day."),
  too_late: msg("It is too late to order for this day."),
  full: msg("Every pickup time on this day is full."),
};

export function Checkout(props: OrderState & { menuLink: string }) {
  useLanguage();
  const { menu, table, cart, lines, quote, refresh, menuLink } = props;
  const router = useRouter();
  const title = useRef<HTMLHeadingElement>(null);
  const form = useRef<HTMLFormElement>(null);
  const [pickupAt, setPickupAt] = useState<string | null>(null);
  const [problems, setProblems] = useState<Record<string, string>>({});
  const [filled, setFilled] = useState<Contact | undefined>();
  const sent = useRef({ text: "", key: "" });
  const { run, busy, error } = useAction();
  const errors: Record<string, string> = { ...error?.fieldErrors, ...problems };
  useFocusProblem(form, error ?? problems);
  useEffect(() => title.current?.focus(), []);
  // The menu changed under the guest. Load it again, and let them agree to the new total.
  const changed = error?.code === "quote_changed";
  useEffect(() => {
    if (changed) refresh();
    // eslint-disable-next-line react-hooks/exhaustive-deps -- once for each refusal
  }, [error]);

  async function submit(data: FormData) {
    const contact = readContact(data);
    const found: Record<string, string> = {
      ...(!table && !pickupAt && { time: t("Choose a pickup time.") }),
      ...(!contact.name && { name: t("Enter a name of up to 80 characters.") }),
      ...(!table &&
        !/^\S+@\S+\.\S+$/.test(contact.email) && {
          email: t("Enter an email address such as name@example.com."),
        }),
      ...(!contact.agreed && { agreed: t("Confirm this to continue.") }),
    };
    setProblems(found);
    if (Object.keys(found).length > 0 || !quote?.quote) return;
    const request = {
      locationId: menu.id,
      lines,
      quote: quote.quote,
      pickupAt: table ? null : pickupAt,
      table: table?.code ?? null,
      note: String(data.get("note")).trim(),
      code: quote.offer ? props.code : "",
    };
    // The same order keeps its key, so sending it again after a lost reply is safe.
    const text = JSON.stringify([request, contact]);
    if (sent.current.text !== text) sent.current = { text, key: crypto.randomUUID() };
    const done = await run(async () => {
      const order = await placeOrder(request, contact, sent.current.key);
      keepLink({ kind: "order", token: order.token ?? "" });
    });
    if (!done) return;
    router.replace(linkPage("order"));
    setCart(cart, () => []);
  }

  const lost = error?.code === "unexpected";
  return (
    <div className="surface-paper">
      <div className="gutter-wide grid items-start gap-x-16 gap-y-10 py-10 lg:grid-cols-[minmax(0,1fr)_minmax(0,26rem)] lg:py-16 xl:gap-x-24">
        <div className="min-w-0 max-w-[46rem]">
          <h1 ref={title} tabIndex={-1} className="type-title outline-none">
            {t("Check and order")}
          </h1>
          <p className="mt-4 text-lg">
            {table
              ? t("For table {table} at {restaurant}.", {
                  table: table.table,
                  restaurant: menu.restaurant,
                })
              : t("For pickup from {restaurant}, {city}.", {
                  restaurant: menu.restaurant,
                  city: t(menu.city),
                })}{" "}
            <Link href={menuLink} className="link">
              {t("Change the dishes")}
            </Link>
          </p>
          <form
            ref={form}
            noValidate
            className="mt-8 grid gap-8"
            onSubmit={(event) => {
              event.preventDefault();
              void submit(new FormData(event.currentTarget));
            }}
          >
            {!table && (
              <PickupTime
                menu={menu}
                value={pickupAt}
                onChange={setPickupAt}
                error={errors.time}
                again={error?.fieldErrors.time ? 1 : 0}
              />
            )}
            <div className="grid gap-6 sm:grid-cols-2">
              <AccountFill
                onFill={({ name, email }) =>
                  setFilled({ name, email: email ?? "", phone: "", agreed: false })
                }
              />
              <ContactFields
                key={filled ? "filled" : "empty"}
                errors={errors}
                value={filled}
                email={!table}
                phone={!table}
                keptFor={
                  table ? t("until 30 days after your visit") : t("until 30 days after your pickup")
                }
              >
                <GuestField
                  id="note"
                  label={t("Anything else for the order, optional")}
                  help={t(
                    "Please leave out private health details. Speak to staff about allergies.",
                  )}
                  error={errors.note}
                  wide
                >
                  <textarea {...fieldProps("note", errors.note, true)} rows={2} maxLength={300} />
                </GuestField>
              </ContactFields>
            </div>
            <div className="grid justify-items-start gap-4">
              <p className="max-w-[58ch]">
                {t(
                  "The staff accept or refuse the order first, and you can cancel it until then. You pay at the restaurant, or try a simulated payment on the next page.",
                )}
              </p>
              {changed && quote?.total !== undefined ? (
                <p role="alert" className="border-l-3 border-ember pl-4">
                  {t(
                    "The menu changed while you were ordering. The total is now {total}. Check the order, then send it again.",
                    { total: formatMinor(quote.total, menu.currency) },
                  )}
                </p>
              ) : lost ? (
                <p role="alert" className="border-l-3 border-ember pl-4">
                  {t(
                    "The restaurant system did not answer, so we do not know if your order arrived. Send it again. The same order is never made twice.",
                  )}
                </p>
              ) : (
                <ErrorNote error={error?.code === "invalid" && !errors.time ? null : error} />
              )}
              <button
                type="submit"
                disabled={busy || !quote?.quote}
                className="button-ember w-full sm:w-auto"
              >
                {busy
                  ? t("Sending your order")
                  : quote?.total !== undefined
                    ? `${lost ? t("Send again") : t("Place the order")}, ${formatMinor(quote.total, menu.currency)}`
                    : quote
                      ? t("Change the dishes to continue")
                      : t("Waiting for the total")}
              </button>
            </div>
          </form>
        </div>
        <Docket {...props} />
      </div>
    </div>
  );
}

function PickupTime({
  menu,
  value,
  onChange,
  error,
  again,
}: {
  menu: OrderMenu;
  value: string | null;
  onChange: (startsAt: string | null) => void;
  error?: string;
  again: number;
}) {
  useLanguage();
  const [today] = useState(() => localToday(menu.timeZone, new Date()));
  const [day, setDay] = useState(today);
  const key = `${menu.id} ${day} ${again}`;
  const { data, error: failed } = useLoad(key, async () => ({
    key,
    ...(await findPickupTimes(menu.id, day)),
  }));
  const offer = data?.key === key ? data : null;
  return (
    <div className="grid gap-5">
      <div className="max-w-md">
        <label htmlFor="day" className="mb-2 block font-semibold">
          {t("Pickup day")}
        </label>
        <select
          id="day"
          value={day}
          onChange={(event) => {
            setDay(event.target.value);
            onChange(null);
          }}
          className="field"
        >
          {Array.from({ length: 8 }, (_, i) => addDays(today, i)).map((date, i) => (
            <option key={date} value={date}>
              {i === 0 ? t("Today, {date}", { date: formatDate(date) }) : formatDate(date)}
            </option>
          ))}
        </select>
      </div>
      <div role="status" className="empty:hidden">
        {!offer && !failed && t("Looking for pickup times")}
        {offer?.reason && t("{reason} Choose another day.", { reason: t(NO_PICKUP[offer.reason]) })}
      </div>
      <ErrorNote error={failed} />
      {offer && offer.times.length > 0 && (
        <TimeChoice
          times={offer.times}
          value={value}
          onChange={onChange}
          legend={t("Pickup time")}
        />
      )}
      {error && (
        <p role="alert" className="font-semibold text-ember-deep">
          {fromServer(error)}
        </p>
      )}
    </div>
  );
}
