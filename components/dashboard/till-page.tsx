"use client";

import { useState } from "react";
import { ErrorNote } from "@/components/shared/use-action";
import { useLoad } from "@/components/shared/use-load";
import { useTick } from "@/components/shared/use-tick";
import { localAt } from "@/features/reservations/request";
import { type BillSummary, getTill, type Till } from "@/lib/api/till";
import { formatMinor } from "@/lib/money";
import { QuietButton } from "./controls";
import { TillVisit, type Visit } from "./till-visit";
import { can, NotForRole, useWorkspace } from "./workspace";

export function TillPage() {
  const { branch } = useWorkspace();
  if (!can(branch, "orders.write")) {
    return <NotForRole title="Till" who="Your role does not include the till." />;
  }
  return <Desk key={branch.location_id} />;
}

function Desk() {
  const { branch, version } = useWorkspace();
  const now = useTick();
  const [visit, setVisit] = useState<Visit | null>(null);
  const { data, error } = useLoad(`${version} ${now}`, () => getTill(branch.location_id));
  if (visit && data) {
    return (
      <TillVisit
        key={visit.key}
        visit={visit}
        till={data}
        error={error}
        onBill={(billId) => setVisit((current) => current && { ...current, billId })}
        onClose={() => setVisit(null)}
      />
    );
  }
  return (
    <>
      <h1 className="text-2xl font-bold">Till, {branch.city}</h1>
      <p className="mt-2 max-w-[65ch]">
        Choose a table to order or to pay. Payments here are simulated, so no money is ever taken.
      </p>
      <div className="mt-5 grid gap-8">
        <ErrorNote error={error} />
        {!data && !error && <p role="status">Loading the tables</p>}
        {data && <Tables till={data} onOpen={setVisit} />}
        {data && <Takeaways till={data} onOpen={setVisit} />}
        {data && <Closed bills={data.closed} onOpen={setVisit} />}
      </div>
    </>
  );
}

const openBill = (bill: BillSummary): Visit => ({
  key: bill.id,
  tableId: bill.tableId,
  table: bill.table,
  billId: bill.id,
});

function state(bill: BillSummary | undefined, seated: number | null): string {
  if (!bill) return seated ? `${seated} seated, no order yet` : "Free";
  if (bill.ready > 0) return "Food is ready";
  if (bill.cooking > 0) return "In the kitchen";
  return bill.due > 0 ? "To be paid" : "Paid, not closed";
}

function Tables({ till, onOpen }: { till: Till; onOpen: (visit: Visit) => void }) {
  const areas = [...new Set(till.tables.map((table) => table.area))];
  return areas.map((area) => (
    <section key={area} aria-labelledby={`area-${area}`}>
      <h2 id={`area-${area}`} className="text-lg font-semibold">
        {area}
      </h2>
      <ul className="mt-2 grid grid-cols-2 gap-3 sm:grid-cols-3 xl:grid-cols-5">
        {till.tables
          .filter((table) => table.area === area)
          .map((table) => {
            const bill = till.open.find((item) => item.tableId === table.id);
            return (
              <li key={table.id}>
                <button
                  type="button"
                  onClick={() =>
                    onOpen({
                      key: table.id,
                      tableId: table.id,
                      table: table.code,
                      billId: bill?.id ?? null,
                    })
                  }
                  className={`flex h-full min-h-24 w-full flex-col items-start rounded-control border bg-white px-4 py-3 text-left hover:border-charcoal ${bill ? "border-l-8 border-charcoal" : "border-hairline"}`}
                >
                  <span className="flex w-full flex-wrap items-baseline justify-between gap-x-3">
                    <strong className="text-xl">{table.code}</strong>
                    <span className="tabular-nums">
                      {bill ? formatMinor(bill.due, bill.currency) : `Seats ${table.seats}`}
                    </span>
                  </span>
                  <span className={bill ? "font-semibold" : "text-stone"}>
                    {state(bill, table.seated)}
                  </span>
                </button>
              </li>
            );
          })}
      </ul>
    </section>
  ));
}

function Takeaways({ till, onOpen }: { till: Till; onOpen: (visit: Visit) => void }) {
  const bills = till.open.filter((bill) => bill.tableId === null);
  return (
    <section
      aria-labelledby="takeaway-title"
      className="border border-hairline bg-white px-4 py-3.5 md:px-5"
    >
      <div className="flex flex-wrap items-center justify-between gap-x-6 gap-y-2">
        <h2 id="takeaway-title" className="text-lg font-semibold">
          Takeaway and pickup
        </h2>
        <QuietButton
          onClick={() => onOpen({ key: "takeaway", tableId: null, table: null, billId: null })}
        >
          New takeaway
        </QuietButton>
      </div>
      {bills.length === 0 && <p className="mt-1 text-stone">No open bills.</p>}
      <BillList bills={bills} onOpen={onOpen} />
    </section>
  );
}

function Closed({ bills, onOpen }: { bills: BillSummary[]; onOpen: (visit: Visit) => void }) {
  if (bills.length === 0) return null;
  return (
    <section
      aria-labelledby="closed-title"
      className="border border-hairline bg-white px-4 py-3.5 md:px-5"
    >
      <h2 id="closed-title" className="text-lg font-semibold">
        Closed today
      </h2>
      <BillList bills={bills} onOpen={onOpen} />
    </section>
  );
}

function BillList({ bills, onOpen }: { bills: BillSummary[]; onOpen: (visit: Visit) => void }) {
  const { branch } = useWorkspace();
  return (
    <ul>
      {bills.map((bill) => {
        const at = localAt(bill.closedAt ?? bill.openedAt, branch.time_zone);
        const title = bill.table ? `Table ${bill.table}` : (bill.name ?? "Takeaway");
        return (
          <li
            key={bill.id}
            className="flex flex-wrap items-center justify-between gap-x-5 border-b border-hairline py-1.5 last:border-0"
          >
            <button
              type="button"
              onClick={() => onOpen(openBill(bill))}
              className="link min-h-11 text-left font-semibold"
            >
              {title}, {at.time}
            </button>
            <p>
              {bill.closedAt ? "Closed" : state(bill, null)},{" "}
              <span className="tabular-nums">
                {formatMinor(bill.closedAt ? bill.total : bill.due, bill.currency)}
              </span>
            </p>
          </li>
        );
      })}
    </ul>
  );
}
