"use client";

import { useState, useSyncExternalStore } from "react";
import { Wordmark } from "@/components/brand/wordmark";
import { QrCode } from "@/components/public/qr-card";
import { ErrorNote, useAction } from "@/components/shared/use-action";
import { useLoad } from "@/components/shared/use-load";
import { getOrdering, type Ordering, renewTableCode, saveOrdering } from "@/lib/api/staff-orders";
import { tableAddress } from "@/lib/table-code";
import { CONTROL, describe, Field, Panel, QuietButton, Saved } from "./controls";
import { FormError } from "./settings-page";
import { can, NotForRole, useWorkspace } from "./workspace";

export function OrderingPage() {
  const { branch } = useWorkspace();
  if (!can(branch, "branch.write")) {
    return (
      <NotForRole title="Ordering" who="Only owners and managers can change how guests order." />
    );
  }
  return <Settings key={branch.location_id} />;
}

function Settings() {
  const { branch, version } = useWorkspace();
  const [asked, setAsked] = useState(0);
  const { data, error } = useLoad(`${version} ${asked}`, () => getOrdering(branch.location_id));
  return (
    <>
      <h1 className="no-print text-2xl font-bold">Ordering, {branch.city}</h1>
      <div className="mt-5 grid gap-6 print:mt-0">
        <ErrorNote error={error} />
        {!data && !error && <p role="status">Loading the settings</p>}
        {data && (
          <Rules
            key={`rules ${asked}`}
            data={data}
            reload={
              <QuietButton onClick={() => setAsked((current) => current + 1)}>
                Load the latest version
              </QuietButton>
            }
          />
        )}
        {data && <Cards data={data} />}
      </div>
    </>
  );
}

function Rules({ data, reload }: { data: Ordering; reload: React.ReactNode }) {
  const { branch, change } = useWorkspace();
  const { run, busy, error } = useAction();
  const [saved, setSaved] = useState(false);
  // Someone else's change must be loaded on purpose, so older text never replaces it.
  const [version, setVersion] = useState(data.version);
  const errors = error?.fieldErrors ?? {};
  const number = (value: FormDataEntryValue | null) =>
    /^\d{1,4}$/.test(String(value)) ? Number(value) : -1;
  const percent = (value: FormDataEntryValue | null) => {
    const typed = String(value).trim().replace(",", ".");
    return /^\d{1,2}(\.\d{1,2})?$/.test(typed) ? Math.round(Number(typed) * 100) : -1;
  };
  return (
    <div className="no-print max-w-[52rem]">
      <Panel title="How guests order">
        <form
          noValidate
          className="mt-3 grid gap-5"
          onSubmit={async (event) => {
            event.preventDefault();
            const form = new FormData(event.currentTarget);
            setSaved(false);
            const done = await run(() =>
              change(() =>
                saveOrdering(branch.location_id, {
                  version,
                  takesOrders: form.get("pickup") === "on",
                  tableOrders: form.get("tables") === "on",
                  leadMinutes: number(form.get("lead")),
                  perSlot: number(form.get("perSlot")),
                  taxRate: percent(form.get("taxRate")),
                }),
              ),
            );
            if (done) setVersion(version + 1);
            setSaved(done);
          }}
        >
          <div>
            <label className="flex min-h-11 items-center gap-3">
              <input
                type="checkbox"
                name="pickup"
                defaultChecked={data.takesOrders}
                className="size-5 accent-charcoal"
              />
              Take pickup orders on the website
            </label>
            <label className="flex min-h-11 items-center gap-3">
              <input
                type="checkbox"
                name="tables"
                defaultChecked={data.tableOrders}
                className="size-5 accent-charcoal"
              />
              Let guests order with the code on their table
            </label>
          </div>
          <div className="grid gap-5 sm:grid-cols-3">
            <Field id="lead" label="Minutes to prepare" error={errors.lead}>
              <input
                {...describe("lead", errors.lead)}
                name="lead"
                inputMode="numeric"
                defaultValue={data.leadMinutes}
                className={CONTROL}
              />
            </Field>
            <Field
              id="per-slot"
              label="Pickups per time"
              help="For each quarter of an hour."
              error={errors.perSlot}
            >
              <input
                {...describe("per-slot", errors.perSlot, true)}
                name="perSlot"
                inputMode="numeric"
                defaultValue={data.perSlot}
                className={CONTROL}
              />
            </Field>
            <Field
              id="tax-rate"
              label="Example tax, percent"
              help="Menu prices already include it."
              error={errors.taxRate}
            >
              <input
                {...describe("tax-rate", errors.taxRate, true)}
                name="taxRate"
                inputMode="decimal"
                defaultValue={data.taxRate / 100}
                className={CONTROL}
              />
            </Field>
          </div>
          <div>
            <FormError error={error} reload={reload} />
            <QuietButton type="submit" disabled={busy} className="mt-1">
              Save the rules
            </QuietButton>
            <Saved>{saved && "Saved."}</Saved>
          </div>
        </form>
      </Panel>
    </div>
  );
}

const never = () => () => {};

/** One card for each table. Printing leaves out everything else on the page. */
function Cards({ data }: { data: Ordering }) {
  const { branch, change } = useWorkspace();
  const { run, busy, error } = useAction();
  const [asking, setAsking] = useState<string | null>(null);
  const [renewed, setRenewed] = useState("");
  const ready = useSyncExternalStore(
    never,
    () => true,
    () => false,
  );
  return (
    <section aria-labelledby="cards-title">
      <div className="no-print">
        <h2 id="cards-title" className="text-lg font-semibold">
          Table cards
        </h2>
        <p className="mt-1 max-w-[65ch]">
          Each code opens the menu for one table, at the address you are on now. Staff still accept
          every order. Make a new code if one was photographed or lost. The old card then stops
          working.
        </p>
        {!data.tableOrders && (
          <p className="mt-2 border-l-3 border-ember pl-4">
            Ordering from tables is switched off, so these codes do nothing now.
          </p>
        )}
        {data.tables.length === 0 && <p className="mt-2 text-stone">There are no tables yet.</p>}
        {data.tables.length > 0 && (
          <QuietButton className="mt-3" onClick={() => window.print()}>
            Print all cards
          </QuietButton>
        )}
        <ErrorNote error={error} />
        <Saved>{renewed && `Table ${renewed} has a new code. Print its card again.`}</Saved>
      </div>
      <ul className="mt-3 grid grid-cols-[repeat(auto-fill,minmax(13rem,1fr))] gap-4 print:grid-cols-3">
        {data.tables.map((table) => (
          <li
            key={table.id}
            className="break-inside-avoid border border-hairline bg-white px-4 py-4 text-center"
          >
            <Wordmark className="mx-auto h-5 w-auto" />
            <div className="mx-auto mt-2 aspect-square max-w-48">
              {ready && (
                <QrCode address={tableAddress(table.link)} label={`Code for table ${table.code}`} />
              )}
            </div>
            <h3 className="mt-1 text-lg font-bold">Table {table.code}</h3>
            <p>Scan to order</p>
            <div className="no-print mt-2 grid justify-items-center">
              <a
                href={`${process.env.NEXT_PUBLIC_BASE_PATH ?? ""}/order/#table=${table.link}`}
                target="_blank"
                rel="noreferrer"
                aria-label={`Open the menu for table ${table.code} in a new tab`}
                className="link flex min-h-11 items-center"
              >
                Open the menu
              </a>
              {asking === table.id ? (
                <QuietButton
                  disabled={busy}
                  aria-label={`Yes, end the old code for table ${table.code}`}
                  onClick={async () => {
                    const done = await run(() =>
                      change(() => renewTableCode(branch.location_id, table.id)),
                    );
                    setAsking(null);
                    setRenewed(done ? table.code : "");
                  }}
                >
                  Yes, end the old code
                </QuietButton>
              ) : (
                <button
                  type="button"
                  aria-label={`Make a new code for table ${table.code}`}
                  onClick={() => setAsking(table.id)}
                  className="link min-h-11"
                >
                  Make a new code
                </button>
              )}
            </div>
          </li>
        ))}
      </ul>
    </section>
  );
}
