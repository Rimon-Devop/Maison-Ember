"use client";

import { useState } from "react";
import { ErrorNote, useAction } from "@/components/shared/use-action";
import { useLoad } from "@/components/shared/use-load";
import { formatDate, localAt } from "@/features/reservations/request";
import { formatAmount, toAmount, unitName } from "@/features/stock/amount";
import {
  getPurchases,
  getStock,
  type Ingredient,
  type Purchase,
  receivePurchase,
  savePurchase,
  saveSupplier,
  setPurchaseStatus,
  type Supplier,
} from "@/lib/api/stock";
import { formatMinor } from "@/lib/money";
import { AmountRows, newRow, toLines, toRow } from "./amount-rows";
import { CONTROL, describe, Field, Panel, QuietButton, Saved } from "./controls";
import { Drawer } from "./drawer";
import { can, NotForRole, useWorkspace } from "./workspace";

export function SuppliersPage() {
  const { branch } = useWorkspace();
  if (!can(branch, "stock.write")) {
    return <NotForRole title="Suppliers" who="Only owners, managers and stock staff can see it." />;
  }
  return <Purchasing key={branch.location_id} />;
}

type Opened = { kind: "supplier" | "purchase"; id: string | null };

function Purchasing() {
  const { branch, version } = useWorkspace();
  const { data, error } = useLoad(`${version}`, async () => {
    const [purchasing, stock] = await Promise.all([
      getPurchases(branch.location_id),
      getStock(branch.location_id),
    ]);
    return { ...purchasing, ingredients: stock.ingredients };
  });
  const [opened, setOpened] = useState<Opened | null>(null);
  const [said, setSaid] = useState("");
  const close = (text?: string) => {
    setOpened(null);
    if (text) setSaid(text);
  };
  const supplier = data?.suppliers.find((item) => item.id === opened?.id) ?? null;
  const purchase = data?.purchases.find((item) => item.id === opened?.id) ?? null;
  const open = data?.purchases.filter((item) => ["draft", "ordered"].includes(item.status)) ?? [];
  const done = data?.purchases.filter((item) => !open.includes(item)) ?? [];
  const active = data?.suppliers.filter((item) => item.active) ?? [];
  return (
    <>
      <h1 className="text-2xl font-bold">Suppliers, {branch.city}</h1>
      <p className="mt-2 max-w-[65ch]">
        A record of what was ordered and what arrived. Nothing is sent to a supplier from here.
      </p>
      <Saved>{said}</Saved>
      <ErrorNote error={error} />
      {!data && !error && <p role="status">Loading the purchases</p>}
      {data && (
        <div className="grid items-start gap-6 xl:grid-cols-[minmax(0,1fr)_24rem]">
          <div className="grid min-w-0 gap-6">
            <Panel title="Open purchases">
              <PurchaseList
                items={open}
                empty="No purchase is open."
                onOpen={(id) => setOpened({ kind: "purchase", id })}
              />
              <QuietButton
                disabled={active.length === 0}
                onClick={() => setOpened({ kind: "purchase", id: null })}
                className="mt-3"
              >
                New purchase
              </QuietButton>
              {active.length === 0 && <p className="mt-2 text-stone">Add a supplier first.</p>}
            </Panel>
            <Panel title="Finished purchases">
              <PurchaseList
                items={done}
                empty="None yet."
                onOpen={(id) => setOpened({ kind: "purchase", id })}
              />
            </Panel>
          </div>
          <Panel title="Suppliers">
            <ul className="mt-1">
              {data.suppliers.map((item) => (
                <li key={item.id} className="border-b border-hairline py-2">
                  <button
                    type="button"
                    onClick={() => setOpened({ kind: "supplier", id: item.id })}
                    className="link min-h-11 text-left font-semibold"
                  >
                    {item.name}
                  </button>
                  {!item.active && <span className="text-stone">, not used any more</span>}
                  {[item.email, item.phone].filter(Boolean).map((contact) => (
                    <p key={contact} className="break-all text-stone">
                      {contact}
                    </p>
                  ))}
                </li>
              ))}
            </ul>
            <QuietButton onClick={() => setOpened({ kind: "supplier", id: null })} className="mt-3">
              New supplier
            </QuietButton>
          </Panel>
        </div>
      )}
      {opened?.kind === "supplier" && (
        <Drawer title={supplier?.name ?? "New supplier"} onClose={() => close()}>
          <SupplierForm supplier={supplier} onSaved={close} />
        </Drawer>
      )}
      {opened?.kind === "purchase" && data && (
        <Drawer
          title={purchase ? `Purchase ${purchase.reference}` : "New purchase"}
          onClose={() => close()}
        >
          {!purchase || purchase.status === "draft" ? (
            <PurchaseForm
              key={purchase?.version}
              purchase={purchase}
              suppliers={active}
              ingredients={data.ingredients}
              onSaved={close}
            />
          ) : (
            <PurchaseView key={purchase.version} purchase={purchase} onSaved={close} />
          )}
        </Drawer>
      )}
    </>
  );
}

const STATUS: Record<Purchase["status"], string> = {
  draft: "Draft",
  ordered: "Ordered",
  received: "Received",
  cancelled: "Cancelled",
};
const statusOf = (item: Purchase) =>
  item.status === "ordered" && item.receipts.length > 0 ? "Partly received" : STATUS[item.status];

function PurchaseList({
  items,
  empty,
  onOpen,
}: {
  items: readonly Purchase[];
  empty: string;
  onOpen: (id: string) => void;
}) {
  const { branch } = useWorkspace();
  if (items.length === 0) return <p className="mt-1 text-stone">{empty}</p>;
  return (
    <ul className="mt-1">
      {items.map((item) => (
        <li
          key={item.id}
          className="flex flex-wrap items-center justify-between gap-x-5 border-b border-hairline py-1.5 last:border-0"
        >
          <button
            type="button"
            onClick={() => onOpen(item.id)}
            className="link min-h-11 text-left font-semibold"
          >
            {item.supplier}, {item.reference}
          </button>
          <p>
            {statusOf(item)}
            {item.status === "ordered" &&
              item.expectedOn &&
              `, expected ${formatDate(item.expectedOn)}`}
            {item.status !== "ordered" &&
              `, ${formatDate(localAt(item.createdAt, branch.time_zone).date)}`}
          </p>
        </li>
      ))}
    </ul>
  );
}

function SupplierForm({
  supplier,
  onSaved,
}: {
  supplier: Supplier | null;
  onSaved: (text: string) => void;
}) {
  const { branch, change } = useWorkspace();
  const { run, busy, error } = useAction();
  const errors = error?.fieldErrors ?? {};
  return (
    <form
      noValidate
      className="grid gap-4"
      onSubmit={async (event) => {
        event.preventDefault();
        const form = new FormData(event.currentTarget);
        const text = (name: string) => String(form.get(name) ?? "");
        const done = await run(() =>
          change(() =>
            saveSupplier(
              branch.location_id,
              { id: supplier?.id ?? null, version: supplier?.version ?? null },
              {
                name: text("name"),
                email: text("email"),
                phone: text("phone"),
                note: text("note"),
                active: !form.has("unused"),
              },
            ),
          ),
        );
        if (done) onSaved(`${text("name")} saved.`);
      }}
    >
      <p>Use invented details. This is a demonstration.</p>
      {(
        [
          ["name", "Name", 80],
          ["email", "Email, optional", 254],
          ["phone", "Phone, optional", 30],
        ] as const
      ).map(([name, label, length]) => (
        <Field key={name} id={name} label={label} error={errors[name]}>
          <input
            {...describe(name, errors[name])}
            name={name}
            type={name === "email" ? "email" : name === "phone" ? "tel" : "text"}
            maxLength={length}
            defaultValue={supplier?.[name] ?? ""}
            autoComplete="off"
            className={CONTROL}
          />
        </Field>
      ))}
      <Field id="note" label="Note, optional" error={errors.note}>
        <textarea
          {...describe("note", errors.note)}
          name="note"
          rows={3}
          maxLength={500}
          defaultValue={supplier?.note ?? ""}
          className={CONTROL}
        />
      </Field>
      {supplier && (
        <label className="flex min-h-11 items-center gap-3">
          <input
            type="checkbox"
            name="unused"
            defaultChecked={!supplier.active}
            className="size-5 accent-charcoal"
          />
          Not used any more
        </label>
      )}
      <ErrorNote error={error?.code === "invalid" ? null : error} />
      <button type="submit" disabled={busy} className="button-ember">
        Save the supplier
      </button>
    </form>
  );
}

function PurchaseForm({
  purchase,
  suppliers,
  ingredients,
  onSaved,
}: {
  purchase: Purchase | null;
  suppliers: readonly Supplier[];
  ingredients: readonly Ingredient[];
  onSaved: (text: string) => void;
}) {
  const { branch, change } = useWorkspace();
  const { run, busy, error } = useAction();
  const errors = error?.fieldErrors ?? {};
  const [rows, setRows] = useState(() =>
    purchase
      ? purchase.lines.map((line) => toRow(line.ingredientId, line.quantity, line.unit, line.price))
      : [newRow()],
  );
  const save = async (form: HTMLFormElement, order: boolean) => {
    const values = new FormData(form);
    let text = "Draft saved.";
    const done = await run(() =>
      change(async () => {
        const id = await savePurchase(
          branch.location_id,
          { id: purchase?.id ?? null, version: purchase?.version ?? null },
          {
            supplierId: String(values.get("supplier")),
            expectedOn: String(values.get("expected")),
            note: String(values.get("note")),
            lines: toLines(rows, true),
          },
        );
        if (order) {
          // A new record starts at 1, and saving a draft raises the number by one.
          await setPurchaseStatus({ id, version: (purchase?.version ?? 0) + 1 }, "ordered");
          text = "Marked as ordered. Tell the supplier yourself, because nothing was sent.";
        }
      }),
    );
    if (done) onSaved(text);
  };
  return (
    <form
      noValidate
      className="grid gap-4"
      onSubmit={(event) => {
        event.preventDefault();
        void save(event.currentTarget, false);
      }}
    >
      <Field id="supplier" label="Supplier" error={errors.supplier}>
        <select
          {...describe("supplier", errors.supplier)}
          name="supplier"
          defaultValue={purchase?.supplierId}
          className={CONTROL}
        >
          {suppliers.map((item) => (
            <option key={item.id} value={item.id}>
              {item.name}
            </option>
          ))}
        </select>
      </Field>
      <Field id="expected" label="Expected on, optional" error={errors.expectedOn}>
        <input
          {...describe("expected", errors.expectedOn)}
          name="expected"
          type="date"
          defaultValue={purchase?.expectedOn ?? ""}
          className={CONTROL}
        />
      </Field>
      <AmountRows
        rows={rows}
        setRows={setRows}
        ingredients={ingredients}
        errors={errors}
        priceLabel={`Price for it all, ${branch.currency === "GBP" ? "£" : "€"}`}
      />
      {errors.lines && (
        <p role="alert" className="font-semibold text-ember">
          {errors.lines}
        </p>
      )}
      <Field id="note" label="Note, optional" error={errors.note}>
        <textarea
          {...describe("note", errors.note)}
          name="note"
          rows={2}
          maxLength={500}
          defaultValue={purchase?.note ?? ""}
          className={CONTROL}
        />
      </Field>
      <ErrorNote error={error?.code === "invalid" && Object.keys(errors).length ? null : error} />
      <div className="flex flex-wrap gap-3">
        <button
          type="button"
          disabled={busy}
          onClick={(event) => {
            const form = event.currentTarget.form;
            if (form) void save(form, true);
          }}
          className="button-ember"
        >
          Mark as ordered
        </button>
        <QuietButton type="submit" disabled={busy}>
          Save as a draft
        </QuietButton>
        {purchase && <Cancel purchase={purchase} label="Discard the draft" onSaved={onSaved} />}
      </div>
    </form>
  );
}

function Cancel({
  purchase,
  label,
  onSaved,
}: {
  purchase: Purchase;
  label: string;
  onSaved: (text: string) => void;
}) {
  const { change } = useWorkspace();
  const { run, busy, error } = useAction();
  return (
    <div>
      <QuietButton
        disabled={busy}
        onClick={async () => {
          const done = await run(() => change(() => setPurchaseStatus(purchase, "cancelled")));
          if (done) onSaved(`Purchase ${purchase.reference} closed.`);
        }}
      >
        {label}
      </QuietButton>
      <ErrorNote error={error} />
    </div>
  );
}

function PurchaseView({
  purchase,
  onSaved,
}: {
  purchase: Purchase;
  onSaved: (text: string) => void;
}) {
  const { branch } = useWorkspace();
  const priced = purchase.lines.filter((line) => line.price !== null);
  return (
    <>
      <p>
        <strong>{purchase.supplier}</strong>, {statusOf(purchase).toLowerCase()}
        {purchase.expectedOn && `, expected ${formatDate(purchase.expectedOn)}`}
      </p>
      {purchase.note && <p className="mt-1 whitespace-pre-line">{purchase.note}</p>}
      {purchase.status === "ordered" ? (
        <Receive purchase={purchase} onSaved={onSaved} />
      ) : (
        <ul className="mt-4 border-t border-charcoal">
          {purchase.lines.map((line) => (
            <li
              key={line.id}
              className="flex flex-wrap justify-between gap-x-5 border-b border-hairline py-2.5"
            >
              <span className="font-semibold">{line.name}</span>
              <span className="tabular-nums">
                {formatAmount(line.received, line.unit)} of {formatAmount(line.quantity, line.unit)}{" "}
                came
              </span>
            </li>
          ))}
        </ul>
      )}
      {priced.length > 0 && (
        <p className="mt-5 flex justify-between gap-4">
          <span>
            {priced.length === purchase.lines.length
              ? "Price as ordered"
              : "Price of the priced lines"}
          </span>
          <strong className="tabular-nums">
            {formatMinor(
              priced.reduce((sum, line) => sum + (line.price ?? 0), 0),
              purchase.currency,
            )}
          </strong>
        </p>
      )}
      <h3 className="mt-7 border-b border-charcoal pb-1 font-semibold">Deliveries</h3>
      {purchase.receipts.length === 0 && <p className="mt-2 text-stone">Nothing has come yet.</p>}
      <ul>
        {purchase.receipts.map((receipt) => {
          const at = localAt(receipt.at, branch.time_zone);
          return (
            <li key={receipt.id} className="border-b border-hairline py-2.5">
              <p className="font-semibold">
                {formatDate(at.date)}, {at.time}, {receipt.actor}
              </p>
              <p>
                {receipt.lines
                  .map((line) => `${formatAmount(line.quantity, line.unit)} ${line.name}`)
                  .join(", ")}
              </p>
              {receipt.note && <p className="whitespace-pre-line text-stone">{receipt.note}</p>}
            </li>
          );
        })}
      </ul>
    </>
  );
}

function Receive({ purchase, onSaved }: { purchase: Purchase; onSaved: (text: string) => void }) {
  const { change } = useWorkspace();
  const { run, busy, error } = useAction();
  const [key] = useState(() => crypto.randomUUID());
  const errors = error?.fieldErrors ?? {};
  const [empty, setEmpty] = useState(false);
  const waiting = purchase.lines.filter((line) => line.received < line.quantity);
  return (
    <form
      noValidate
      aria-label="Record a delivery"
      className="mt-5 border-t border-charcoal"
      onSubmit={async (event) => {
        event.preventDefault();
        const form = new FormData(event.currentTarget);
        // An empty field or a zero means that this ingredient did not come.
        const lines = waiting
          .map((line) => ({ lineId: line.id, text: String(form.get(line.id)).trim() }))
          .filter(({ text }) => text !== "" && toAmount(text) !== 0)
          .map(({ lineId, text }) => ({ lineId, quantity: toAmount(text) }));
        setEmpty(lines.length === 0);
        if (lines.length === 0) return;
        const done = await run(() =>
          change(() => receivePurchase(purchase.id, lines, String(form.get("note")), key)),
        );
        if (done) onSaved(`Delivery for ${purchase.reference} added to the stock.`);
      }}
    >
      {purchase.lines.map((line) => {
        const left = line.quantity - line.received;
        return (
          <div key={line.id} className="border-b border-hairline py-3">
            {left > 0 ? (
              <Field
                id={line.id}
                label={`${line.name}, ${unitName(line.unit)}`}
                help={`${formatAmount(line.quantity, line.unit)} ordered, ${formatAmount(line.received, line.unit)} came before`}
                error={errors[line.id]}
              >
                <input
                  {...describe(line.id, errors[line.id], true)}
                  name={line.id}
                  inputMode="decimal"
                  autoComplete="off"
                  defaultValue={Number(left.toFixed(3))}
                  className={CONTROL}
                />
              </Field>
            ) : (
              <p>
                <strong>{line.name}</strong>: all {formatAmount(line.quantity, line.unit)} came
              </p>
            )}
          </div>
        );
      })}
      <div className="mt-4 grid gap-4">
        <Field id="receipt-note" label="Note on the delivery, optional" error={errors.note}>
          <input
            {...describe("receipt-note", errors.note)}
            name="note"
            maxLength={300}
            autoComplete="off"
            className={CONTROL}
          />
        </Field>
        <div role="alert">
          {empty && <p className="font-semibold text-ember">Enter at least one amount.</p>}
        </div>
        <ErrorNote error={error?.code === "invalid" && Object.keys(errors).length ? null : error} />
        <div className="flex flex-wrap items-start gap-3">
          <button type="submit" disabled={busy} className="button-ember">
            Add to the stock
          </button>
          <Cancel
            purchase={purchase}
            label={purchase.receipts.length > 0 ? "The rest will not come" : "Cancel the purchase"}
            onSaved={onSaved}
          />
        </div>
      </div>
    </form>
  );
}
