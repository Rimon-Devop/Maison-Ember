"use client";

import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { useEffect, useState, useSyncExternalStore, type ReactNode } from "react";
import { NotConnectedForm } from "@/components/public/not-connected-form";
import { useLanguage } from "@/components/shared/language";
import { ErrorNote } from "@/components/shared/use-action";
import { useLoad } from "@/components/shared/use-load";
import { menuAddress, type PublicLocation } from "@/features/locations/public";
import { countDishes, dishCount } from "@/features/ordering/order";
import { BACKEND_READY } from "@/lib/api/client";
import { getOrderMenu, openTable, type OrderMenu, quoteOrder, type Table } from "@/lib/api/orders";
import { usePublicLocations } from "@/lib/api/public";
import { useCart } from "@/lib/cart";
import { rememberRestaurant, useChosenRestaurant } from "@/lib/chosen-restaurant";
import { formatMinor } from "@/lib/money";
import { codeInAddress, keepTable, keptTable } from "@/lib/table-code";
import { t } from "@/lib/words";
import { Checkout } from "./checkout";
import { DishPicker } from "./dish-picker";
import { Docket } from "./docket";
import { useQuote } from "./quote";

const watchHash = (listener: () => void) => {
  window.addEventListener("hashchange", listener);
  return () => window.removeEventListener("hashchange", listener);
};

export function OrderPage() {
  useLanguage();
  const params = useSearchParams();
  const router = useRouter();
  const hash = useSyncExternalStore(
    watchHash,
    () => window.location.hash,
    () => "",
  );
  const scanned = codeInAddress(hash);
  useEffect(() => {
    if (scanned === null) return;
    // Takes the code out of the address, so it is not shared or kept in the history.
    keepTable(scanned);
    router.replace("/order/?table=1");
  }, [scanned, router]);

  if (!BACKEND_READY) return <NotConnected />;
  if (scanned !== null) return <Message>{t("One moment.")}</Message>;
  if (params.get("table") === "1") return <AtTable />;
  const demo = params.get("demo");
  return demo ? <Ordering key={demo} id={demo} demo /> : <Pickup />;
}

function NotConnected() {
  useLanguage();
  const { locations } = usePublicLocations();
  return (
    <div className="surface-paper gutter-wide grid gap-14 py-12 lg:grid-cols-2 lg:gap-20 lg:py-20">
      <div>
        <h1 className="type-title">{t("Order for pickup")}</h1>
        <p className="mt-5 max-w-[52ch] text-lg leading-relaxed">
          {t(
            "Pickup orders use the live menu, so prices and availability are always checked by the restaurant before you order.",
          )}
        </p>
        <h2 className="type-dish mt-10">{t("Read the menus now")}</h2>
        <ul className="mt-2">
          {locations.map((location) => (
            <li key={location.slug}>
              <Link href={menuAddress(location.slug)} className="link inline-block py-1.5 text-lg">
                {t("{city} menu", { city: t(location.city) })}
              </Link>
            </li>
          ))}
        </ul>
      </div>
      <NotConnectedForm
        title={t("Start an order")}
        notice={t("Ordering is not open yet. No order or payment can be made here.")}
        action={t("Choose dishes")}
        fields={[
          {
            name: "location",
            label: t("Restaurant"),
            options: locations.map((item) => t(item.city)),
          },
          { name: "time", label: t("Pickup time"), options: [t("As soon as possible")] },
        ]}
      />
    </div>
  );
}

/** Does not wait for the menu, so a guest has something to read while it loads. */
function HowToPay() {
  return (
    <p className="mt-4 max-w-[60ch] text-lg">
      {t("You pay at the restaurant, or try a simulated payment after you order. No money moves.")}
    </p>
  );
}

function Message({
  title = t("Order"),
  waiting = false,
  children,
}: {
  title?: string;
  waiting?: boolean;
  children: ReactNode;
}) {
  return (
    <div className="surface-paper gutter-wide min-h-svh py-10 lg:py-16">
      <h1 className="type-title">{title}</h1>
      {waiting && <HowToPay />}
      <div role="status" className="mt-5 max-w-[60ch] text-lg">
        {children}
      </div>
    </div>
  );
}

function Pickup() {
  useLanguage();
  const wanted = useSearchParams().get("location");
  const chosen = useChosenRestaurant();
  const { status, locations } = usePublicLocations();
  const open = locations.filter((location) => location.id && location.takesOrders);
  if (status === "checking")
    return (
      <Message title={t("Order for pickup")} waiting>
        {t("One moment.")}
      </Message>
    );
  if (status === "unavailable") {
    return (
      <Message title={t("Order for pickup")}>
        {t(
          "The restaurants cannot be reached right now, so nothing can be ordered. Try again in a minute.",
        )}
      </Message>
    );
  }
  const place =
    open.find((item) => item.slug === wanted) ??
    open.find((item) => item.slug === chosen) ??
    open[0];
  if (!place?.id) {
    return (
      <Message title={t("Order for pickup")}>
        {t("No restaurant takes online orders right now.")}
      </Message>
    );
  }
  return <Ordering key={place.id} id={place.id} places={open} />;
}

function AtTable() {
  useLanguage();
  const code = useSyncExternalStore(
    () => () => {},
    keptTable,
    () => null,
  );
  const { data, error } = useLoad(code ?? "", async () =>
    code === null ? null : { table: code ? await openTable(code) : null },
  );
  if (error) {
    return (
      <Message title={t("Order at your table")}>
        <ErrorNote error={error} />
      </Message>
    );
  }
  if (!data) return <Message title={t("Order at your table")}>{t("Finding your table")}</Message>;
  if (!data.table || !code) {
    return (
      <Message title={t("Order at your table")}>
        {t(
          "This table code does not work. It may have been replaced. Scan the card on your table again, or ask staff.",
        )}
      </Message>
    );
  }
  if (!data.table.open) {
    return (
      <Message title={t("Order at your table")}>
        {t("{restaurant} is not serving right now, so tables cannot order.", {
          restaurant: data.table.restaurant,
        })}
      </Message>
    );
  }
  return <Ordering id={data.table.locationId} table={{ ...data.table, code }} />;
}

export type SeatedAt = Table & { code: string };

function Ordering({
  id,
  table,
  places,
  demo = false,
}: {
  id: string;
  table?: SeatedAt;
  places?: readonly PublicLocation[];
  demo?: boolean;
}) {
  useLanguage();
  const [attempt, setAttempt] = useState(0);
  const { data: menu, error } = useLoad(`${id} ${attempt}`, () => getOrderMenu(id));
  const title = table ? t("Order at table {table}", { table: table.table }) : t("Order for pickup");
  if (error) {
    return (
      <Message title={title}>
        {error.code === "not_found" && demo ? (
          t("This demo is not open in this browser any more.")
        ) : (
          <>
            <ErrorNote error={error} />
            <button
              type="button"
              onClick={() => setAttempt((current) => current + 1)}
              className="link mt-3 min-h-11"
            >
              {t("Try again")}
            </button>
          </>
        )}
      </Message>
    );
  }
  if (!menu) {
    return (
      <Message title={title} waiting>
        {t("Loading the menu")}
      </Message>
    );
  }
  if (menu.sections.length === 0 || (!table && !menu.takesOrders)) {
    return (
      <Message title={title}>
        {t("{city} does not take online orders right now.", { city: t(menu.city) })}
      </Message>
    );
  }
  return (
    <Desk
      title={title}
      menu={menu}
      table={table}
      places={places}
      again={() => setAttempt((current) => current + 1)}
    />
  );
}

/** The menu on the left and the guest's docket on the right, until the order is sent. */
function Desk({
  title,
  menu,
  table,
  places,
  again,
}: {
  title: string;
  menu: OrderMenu;
  table?: SeatedAt;
  places?: readonly PublicLocation[];
  again: () => void;
}) {
  useLanguage();
  const params = useSearchParams();
  const cart = `${menu.id}${table ? ` ${table.table}` : ""}`;
  const lines = useCart(cart);
  const [asked, setAsked] = useState(0);
  const [code, setCode] = useState("");
  const { quote, error } = useQuote([menu.id, asked, code], lines, () =>
    quoteOrder(menu.id, lines, table !== undefined, code),
  );
  const where = new URLSearchParams(
    table ? { table: "1" } : menu.demo ? { demo: menu.id } : { location: menu.slug },
  );
  const menuLink = `/order/?${where}`;
  const checkout = params.get("step") === "checkout" && lines.length > 0;
  const shared = {
    menu,
    table,
    cart,
    lines,
    quote,
    error,
    code,
    setCode,
    // Also reads the menu again, because a refused total usually means it changed.
    refresh: () => {
      setAsked((current) => current + 1);
      again();
    },
  };

  if (checkout) return <Checkout {...shared} menuLink={menuLink} />;
  const count = countDishes(lines);
  return (
    <div className="surface-paper">
      <div className="gutter-wide grid items-start gap-x-16 gap-y-10 py-10 lg:grid-cols-[minmax(0,1fr)_minmax(0,26rem)] lg:py-16 xl:gap-x-24">
        <div className="min-w-0">
          <h1 className="type-title">{title}</h1>
          <HowToPay />
          {menu.demo && (
            <p className="mt-5 border-l-3 border-ember pl-4">
              {t("This orders in your private demo.")}{" "}
              <Link href="/admin/orders/" className="link">
                {t("Back to the staff area")}
              </Link>
            </p>
          )}
          {places && places.length > 1 && <Restaurants places={places} current={menu.slug} />}
          <p className="mt-4 max-w-[60ch] text-lg">
            {table
              ? t("{restaurant}, {city}. Staff bring the dishes to your table.", {
                  restaurant: menu.restaurant,
                  city: t(menu.city),
                })
              : t(
                  "From {restaurant}, {city}. Ready {leadMinutes} minutes after you order, or later.",
                  {
                    restaurant: menu.restaurant,
                    city: t(menu.city),
                    leadMinutes: menu.leadMinutes,
                  },
                )}
          </p>
          <DishPicker menu={menu} cart={cart} lines={lines} />
        </div>
        <Docket {...shared} checkoutLink={`/order/?${where}&step=checkout`} />
      </div>
      {count > 0 && (
        <div className="sticky bottom-0 border-t-2 border-brass bg-charcoal text-bone lg:hidden">
          <a
            href="#your-order"
            className="gutter flex min-h-16 items-center justify-between gap-4 pb-[env(safe-area-inset-bottom)] text-lg font-semibold [--focus:var(--color-bone)] focus-visible:-outline-offset-4"
          >
            <span className="link">{t("Your order, {dishes}", { dishes: dishCount(count) })}</span>
            <span className="tabular-nums">
              {quote?.total !== undefined && formatMinor(quote.total, menu.currency)}
            </span>
          </a>
        </div>
      )}
    </div>
  );
}

function Restaurants({ places, current }: { places: readonly PublicLocation[]; current: string }) {
  useLanguage();
  return (
    <nav aria-label={t("Restaurant")} className="mt-6">
      <ul className="flex flex-wrap gap-x-6">
        {places.map((place) => (
          <li key={place.slug}>
            <RestaurantLink place={place} current={place.slug === current} />
          </li>
        ))}
      </ul>
    </nav>
  );
}

/** Each restaurant keeps its own list, so looking at another one loses nothing. */
function RestaurantLink({ place, current }: { place: PublicLocation; current: boolean }) {
  useLanguage();
  const count = countDishes(useCart(place.id ?? ""));
  return (
    <Link
      href={`/order/?location=${place.slug}`}
      scroll={false}
      onClick={() => rememberRestaurant(place.slug)}
      aria-current={current ? "true" : undefined}
      className="block py-1 text-2xl font-medium tracking-tight opacity-80 hover:opacity-100 aria-[current]:underline aria-[current]:decoration-2 aria-[current]:underline-offset-8 aria-[current]:opacity-100"
    >
      {t(place.city)}
      {!current && count > 0 && (
        <span className="font-sans text-base">
          {" "}
          {t("{dishes} waiting", { dishes: dishCount(count) })}
        </span>
      )}
    </Link>
  );
}
