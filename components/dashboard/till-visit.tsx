"use client";

import { useState } from "react";
import { ErrorNote } from "@/components/shared/use-action";
import { useHeadingFocus } from "@/components/shared/use-heading-focus";
import { useLoad } from "@/components/shared/use-load";
import { countDishes, dishCount } from "@/features/ordering/order";
import type { ApiError } from "@/lib/api/errors";
import { getBill, getTillMenu, type Till } from "@/lib/api/till";
import { useCart } from "@/lib/cart";
import { formatMinor } from "@/lib/money";
import { TillBill } from "./till-bill";
import { TillMenu } from "./till-menu";
import { TillOrder } from "./till-order";
import { TillReceipt } from "./till-receipt";
import { useWorkspace } from "./workspace";

/** One table, or one takeaway, while it is open on the till. */
export interface Visit {
  key: string;
  tableId: string | null;
  table: string | null;
  billId: string | null;
}

type Pane = "menu" | "order" | "bill";

export function TillVisit({
  visit,
  till,
  error,
  onBill,
  onClose,
}: {
  visit: Visit;
  till: Till;
  error: ApiError | null;
  onBill: (id: string) => void;
  onClose: () => void;
}) {
  const { branch, version } = useWorkspace();
  const [pane, setPane] = useState<Pane>(visit.billId ? "bill" : "menu");
  const [receipt, setReceipt] = useState(false);
  const [said, setSaid] = useState("");
  const heading = useHeadingFocus();
  // A colleague may have opened, moved or changed the bill on another screen.
  const listed = [...till.open, ...till.closed].find((bill) =>
    visit.billId
      ? bill.id === visit.billId
      : visit.tableId && bill.tableId === visit.tableId && !bill.closedAt,
  );
  const billId = visit.billId ?? listed?.id ?? null;
  const menu = useLoad(`${version}`, () => getTillMenu(branch.location_id));
  const bill = useLoad(
    `${billId} ${listed?.version} ${listed?.cooking} ${listed?.ready} ${version}`,
    async () => (billId ? getBill(billId) : null),
  );
  const cart = `till-${branch.location_id}-${visit.tableId ?? visit.key}`;
  const lines = useCart(cart);

  const current = bill.data?.id === billId ? bill.data : null;
  const table = current?.table ?? visit.table;
  const title = table ? `Table ${table}` : (current?.name ?? "Takeaway");
  const closed = current?.closedAt != null;

  if (current && (receipt || closed)) {
    return (
      <TillReceipt
        bill={current}
        title={title}
        onBack={() => (closed ? onClose() : setReceipt(false))}
      />
    );
  }

  const tabs: [Pane, string][] = [
    ["menu", "Menu"],
    ["order", `Order (${countDishes(lines)})`],
    ["bill", current ? `Bill, ${formatMinor(current.due, current.currency)}` : "Bill"],
  ];
  const show = (name: Pane) => (pane === name ? "" : "max-md:hidden");
  return (
    <>
      <div className="flex flex-wrap items-baseline gap-x-6 gap-y-1">
        <button type="button" onClick={onClose} className="link min-h-11">
          All tables
        </button>
        <h1 ref={heading} tabIndex={-1} className="text-2xl font-bold outline-none">
          {title}
        </h1>
        {current?.guests && <p>{current.guests === 1 ? "1 guest" : `${current.guests} guests`}</p>}
      </div>
      <p role="status" className="mb-3 min-h-6 font-semibold text-pine">
        {said}
      </p>
      <ErrorNote error={error ?? menu.error ?? bill.error} />
      <div role="group" aria-label="Show" className="mb-4 grid grid-cols-3 gap-2 md:hidden">
        {tabs.map(([name, label]) => (
          <button
            key={name}
            type="button"
            aria-pressed={pane === name}
            onClick={() => setPane(name)}
            className="min-h-12 rounded-control border border-charcoal bg-white px-1 font-semibold aria-pressed:bg-charcoal aria-pressed:text-white"
          >
            {label}
          </button>
        ))}
      </div>
      <div className="grid items-start gap-5 md:grid-cols-[minmax(0,1fr)_minmax(0,21rem)] xl:grid-cols-[minmax(0,1fr)_minmax(0,20rem)_minmax(0,22rem)]">
        <div className={`min-w-0 md:row-span-2 xl:row-span-1 ${show("menu")}`}>
          {menu.data ? (
            <TillMenu menu={menu.data} cart={cart} lines={lines} onSaid={setSaid} />
          ) : (
            !menu.error && <p role="status">Loading the menu</p>
          )}
        </div>
        <div className={`min-w-0 ${show("order")}`}>
          {menu.data && (
            <TillOrder
              menu={menu.data}
              cart={cart}
              lines={lines}
              tableId={visit.tableId}
              billId={billId}
              seated={till.tables.find((item) => item.id === visit.tableId)?.seated ?? null}
              onSent={(id) => {
                setSaid(`${dishCount(countDishes(lines))} sent to the kitchen.`);
                setPane("bill");
                onBill(id);
                heading.current?.focus();
              }}
            />
          )}
        </div>
        <div className={`min-w-0 ${show("bill")}`}>
          {current ? (
            <TillBill
              bill={current}
              tables={till.tables.filter(
                (item) => !till.open.some((other) => other.tableId === item.id),
              )}
              onReceipt={() => setReceipt(true)}
              onSaid={setSaid}
            />
          ) : (
            <section aria-label="Bill" className="border border-hairline bg-white px-4 py-3.5">
              <h2 className="text-lg font-semibold">Bill</h2>
              <p className="mt-1 text-stone">
                {billId ? "Loading the bill" : "The bill starts with the first order."}
              </p>
            </section>
          )}
        </div>
      </div>
    </>
  );
}
