"use client";

import { useState } from "react";
import { ErrorNote, useAction } from "@/components/shared/use-action";
import { useLoad } from "@/components/shared/use-load";
import { formatDate, localAt } from "@/features/reservations/request";
import { formatAmount, toAmount, UNITS, unitName } from "@/features/stock/amount";
import {
  adjustStock,
  getStock,
  type Ingredient,
  listMovements,
  type Movement,
  saveIngredient,
  saveRecipe,
  type Stock,
  type StockDish,
} from "@/lib/api/stock";
import { AmountRows, newRow, toLines, toRow } from "./amount-rows";
import { CONTROL, describe, Field, QuietButton, Saved } from "./controls";
import { Drawer } from "./drawer";
import { can, NotForRole, useWorkspace } from "./workspace";

export function StockPage() {
  const { branch } = useWorkspace();
  if (!can(branch, "stock_reports.read")) {
    return <NotForRole title="Stock" who="Only owners, managers and stock staff can see it." />;
  }
  return <Shelves key={branch.location_id} />;
}

const VIEWS = [
  ["ingredients", "Ingredients"],
  ["recipes", "Recipes"],
  ["ledger", "Every change"],
] as const;
type View = (typeof VIEWS)[number][0];
type Opened = { kind: "ingredient" | "recipe"; id: string } | { kind: "new" };

function Shelves() {
  const { branch, version } = useWorkspace();
  const { data, error } = useLoad(`${version}`, () => getStock(branch.location_id));
  const [view, setView] = useState<View>("ingredients");
  const [opened, setOpened] = useState<Opened | null>(null);
  const [said, setSaid] = useState("");
  const close = (text?: string) => {
    setOpened(null);
    if (text) setSaid(text);
  };
  const ingredient =
    opened?.kind === "ingredient" && data?.ingredients.find((item) => item.id === opened.id);
  const dish = opened?.kind === "recipe" && data?.dishes.find((item) => item.id === opened.id);
  return (
    <>
      <h1 className="text-2xl font-bold">Stock, {branch.city}</h1>
      <p className="mt-2 max-w-[65ch]">
        Accepting an order takes its ingredients. A dish that cannot be made shows as sold out by
        itself.
      </p>
      <div className="mt-5 flex flex-wrap items-center justify-between gap-3">
        <div role="group" aria-label="Show" className="flex flex-wrap gap-2">
          {VIEWS.map(([value, label]) => (
            <button
              key={value}
              type="button"
              aria-pressed={view === value}
              onClick={() => setView(value)}
              className="min-h-11 rounded-control border border-charcoal bg-white px-4 font-semibold aria-pressed:bg-charcoal aria-pressed:text-white"
            >
              {label}
            </button>
          ))}
        </div>
        {view === "ingredients" && can(branch, "stock.write") && (
          <QuietButton onClick={() => setOpened({ kind: "new" })}>New ingredient</QuietButton>
        )}
      </div>
      <Saved>{said}</Saved>
      <ErrorNote error={error} />
      {!data && !error && <p role="status">Loading the stock</p>}
      {data && view === "ingredients" && (
        <Ingredients
          items={data.ingredients}
          onOpen={(id) => setOpened({ kind: "ingredient", id })}
        />
      )}
      {data && view === "recipes" && (
        <Recipes stock={data} onOpen={(id) => setOpened({ kind: "recipe", id })} />
      )}
      {data && view === "ledger" && (
        <section aria-label="Every change" className="border border-hairline bg-white px-4 md:px-5">
          <Ledger ingredientId={null} />
        </section>
      )}
      {ingredient && <IngredientDrawer key={ingredient.id} item={ingredient} onClose={close} />}
      {opened?.kind === "new" && (
        <Drawer title="New ingredient" onClose={() => close()}>
          <IngredientForm item={null} onSaved={close} />
        </Drawer>
      )}
      {dish && data && (
        <Drawer title={dish.name} onClose={() => close()}>
          <RecipeForm key={dish.number} dish={dish} stock={data} onSaved={close} />
        </Drawer>
      )}
    </>
  );
}

const HEAD = "px-3 py-2.5 font-semibold";
const CELL = "px-3 py-1.5 tabular-nums";

function Ingredients({
  items,
  onOpen,
}: {
  items: readonly Ingredient[];
  onOpen: (id: string) => void;
}) {
  const [onlyLow, setOnlyLow] = useState(false);
  const active = items.filter((item) => !item.archived);
  const low = active.filter((item) => item.low);
  const archived = items.filter((item) => item.archived);
  const shown = onlyLow ? low : active;
  return (
    <>
      <label className="mb-3 flex min-h-11 w-fit items-center gap-3">
        <input
          type="checkbox"
          checked={onlyLow}
          onChange={(event) => setOnlyLow(event.target.checked)}
          className="size-5 accent-charcoal"
        />
        <span>
          Only what is running low{" "}
          <strong className={low.length > 0 ? "text-ember" : ""}>({low.length})</strong>
        </span>
      </label>
      {active.length === 0 && (
        <p className="border border-hairline bg-white px-4 py-4">
          No ingredients yet. Add the first one, then count it and set the recipes.
        </p>
      )}
      {active.length > 0 && (
        <table className="w-full border border-hairline bg-white text-left">
          <caption className="sr-only">Ingredients</caption>
          <thead className="border-b border-charcoal max-md:sr-only">
            <tr>
              <th scope="col" className={HEAD}>
                Ingredient
              </th>
              <th scope="col" className={`${HEAD} text-right`}>
                In stock
              </th>
              <th scope="col" className={`${HEAD} text-right`}>
                Warn at
              </th>
              <th scope="col" className={`${HEAD} text-right`}>
                On its way
              </th>
              <th scope="col" className={`${HEAD} text-right max-lg:hidden`}>
                Sold, 30 days
              </th>
              <th scope="col" className={`${HEAD} text-right max-lg:hidden`}>
                Wasted, 30 days
              </th>
            </tr>
          </thead>
          <tbody>
            {shown.map((item) => {
              const show = (amount: number) =>
                amount ? formatAmount(amount, item.unit) : <span className="text-stone">0</span>;
              return (
                <tr
                  key={item.id}
                  className="border-b border-hairline last:border-0 max-md:grid max-md:grid-cols-[1fr_auto] max-md:py-1.5"
                >
                  <th scope="row" className="px-3 py-1 font-normal">
                    <button
                      type="button"
                      onClick={() => onOpen(item.id)}
                      className="link min-h-11 text-left font-semibold"
                    >
                      {item.name}
                    </button>
                  </th>
                  <td className={`${CELL} text-right max-md:self-center`}>
                    <strong className={item.low ? "text-ember" : ""}>
                      {formatAmount(item.balance, item.unit)}
                      {item.low && ", low"}
                    </strong>
                  </td>
                  <td className={`${CELL} text-right max-md:hidden`}>{show(item.threshold)}</td>
                  <td
                    className={`${CELL} text-right max-md:col-span-2 max-md:pt-0 max-md:text-left ${item.coming ? "" : "max-md:hidden"}`}
                  >
                    {show(item.coming)}
                    {item.coming > 0 && <span className="md:hidden"> on its way</span>}
                  </td>
                  <td className={`${CELL} text-right max-lg:hidden`}>{show(item.sold)}</td>
                  <td className={`${CELL} text-right max-lg:hidden`}>{show(item.wasted)}</td>
                </tr>
              );
            })}
          </tbody>
        </table>
      )}
      {active.length > 0 && shown.length === 0 && <p>Nothing is running low.</p>}
      {archived.length > 0 && (
        <p className="mt-5">
          Not used any more:{" "}
          {archived.map((item, index) => (
            <span key={item.id}>
              {index > 0 && ", "}
              <button type="button" onClick={() => onOpen(item.id)} className="link min-h-11">
                {item.name}
              </button>
            </span>
          ))}
        </p>
      )}
    </>
  );
}

function IngredientDrawer({
  item,
  onClose,
}: {
  item: Ingredient;
  onClose: (text?: string) => void;
}) {
  const { branch } = useWorkspace();
  const writes = can(branch, "stock.write");
  return (
    <Drawer title={item.name} onClose={() => onClose()}>
      <p className="text-xl font-bold">
        {formatAmount(item.balance, item.unit)} in stock
        {item.low && <span className="text-ember">, low</span>}
      </p>
      {item.coming > 0 && <p>{formatAmount(item.coming, item.unit)} on its way</p>}
      {writes && !item.archived && <Adjust key={item.balance} item={item} onSaved={onClose} />}
      <h3 className="mt-7 border-b border-charcoal pb-1 font-semibold">Changes</h3>
      <Ledger ingredientId={item.id} />
      {writes && (
        <details className="mt-6 border-t border-hairline pt-2">
          <summary className="flex min-h-11 items-center font-semibold underline underline-offset-4">
            Name and warning level
          </summary>
          <IngredientForm key={item.version} item={item} onSaved={onClose} />
        </details>
      )}
    </Drawer>
  );
}

function Adjust({ item, onSaved }: { item: Ingredient; onSaved: (text: string) => void }) {
  const { change } = useWorkspace();
  const { run, busy, error } = useAction();
  const [kind, setKind] = useState<"waste" | "count">("waste");
  const [key] = useState(() => crypto.randomUUID());
  const errors = error?.fieldErrors ?? {};
  return (
    <form
      noValidate
      aria-label="Change the stock"
      className="mt-5 grid gap-4 border border-hairline px-4 py-4"
      onSubmit={async (event) => {
        event.preventDefault();
        const form = new FormData(event.currentTarget);
        const done = await run(() =>
          change(() =>
            adjustStock(
              item.id,
              {
                kind,
                quantity: toAmount(String(form.get("quantity"))),
                unit: String(form.get("unit")),
                reason: String(form.get("reason")),
              },
              key,
            ),
          ),
        );
        if (done)
          onSaved(kind === "waste" ? `Waste of ${item.name} recorded.` : `${item.name} counted.`);
      }}
    >
      <fieldset disabled={busy} className="flex flex-wrap gap-x-6">
        <legend className="font-semibold">What happened</legend>
        {(
          [
            ["waste", "Some was wasted"],
            ["count", "I counted what is there"],
          ] as const
        ).map(([value, label]) => (
          <label key={value} className="flex min-h-11 items-center gap-2.5">
            <input
              type="radio"
              name="kind"
              checked={kind === value}
              onChange={() => setKind(value)}
              className="size-5 accent-charcoal"
            />
            {label}
          </label>
        ))}
      </fieldset>
      <Field
        id="quantity"
        label={kind === "waste" ? "Amount wasted" : "Amount that is there now"}
        error={errors.quantity}
      >
        <div className="flex gap-3">
          <input
            {...describe("quantity", errors.quantity)}
            name="quantity"
            inputMode="decimal"
            autoComplete="off"
            className={CONTROL}
          />
          <select aria-label="Unit" name="unit" className={`${CONTROL} w-28!`}>
            {UNITS[item.unit].map(([unit]) => (
              <option key={unit} value={unit}>
                {unitName(unit)}
              </option>
            ))}
          </select>
        </div>
      </Field>
      <Field id="reason" label="Reason" error={errors.reason}>
        <input
          {...describe("reason", errors.reason)}
          name="reason"
          maxLength={200}
          autoComplete="off"
          className={CONTROL}
        />
      </Field>
      <ErrorNote error={error?.code === "invalid" ? null : error} />
      <QuietButton type="submit" disabled={busy}>
        {kind === "waste" ? "Record the waste" : "Save the count"}
      </QuietButton>
    </form>
  );
}

function IngredientForm({
  item,
  onSaved,
}: {
  item: Ingredient | null;
  onSaved: (text: string) => void;
}) {
  const { branch, change } = useWorkspace();
  const { run, busy, error } = useAction();
  const errors = error?.fieldErrors ?? {};
  const save = async (form: HTMLFormElement, archived: boolean) => {
    const values = new FormData(form);
    const name = String(values.get("name"));
    const done = await run(() =>
      change(() =>
        saveIngredient(
          branch.location_id,
          { id: item?.id ?? null, version: item?.version ?? null },
          {
            name,
            unit: item?.fixedUnit ? item.unit : String(values.get("base")),
            threshold: toAmount(String(values.get("threshold"))),
            archived,
          },
        ),
      ),
    );
    if (done) onSaved(archived ? `${name} is no longer used.` : `${name} saved.`);
  };
  return (
    <form
      noValidate
      className="mt-3 grid gap-4"
      onSubmit={(event) => {
        event.preventDefault();
        void save(event.currentTarget, false);
      }}
    >
      <Field id="name" label="Name" error={errors.name}>
        <input
          {...describe("name", errors.name)}
          name="name"
          maxLength={80}
          defaultValue={item?.name}
          autoComplete="off"
          className={CONTROL}
        />
      </Field>
      <Field
        id="base"
        label="Kept in"
        error={errors.unit}
        help={item?.fixedUnit ? "It is in use, so the unit stays." : undefined}
      >
        <select
          {...describe("base", errors.unit, item?.fixedUnit)}
          name="base"
          defaultValue={item?.unit}
          disabled={item?.fixedUnit}
          className={CONTROL}
        >
          <option value="g">Grams</option>
          <option value="ml">Millilitres</option>
          <option value="each">Pieces</option>
        </select>
      </Field>
      <Field
        id="threshold"
        label="Warn at"
        error={errors.threshold}
        help="In grams, millilitres or pieces, as chosen above."
      >
        <input
          {...describe("threshold", errors.threshold, true)}
          name="threshold"
          inputMode="decimal"
          defaultValue={item?.threshold ?? 0}
          className={CONTROL}
        />
      </Field>
      <ErrorNote error={error?.code === "invalid" ? null : error} />
      <div className="flex flex-wrap gap-3">
        <QuietButton type="submit" disabled={busy}>
          {item?.archived ? "Use it again" : "Save"}
        </QuietButton>
        {item && !item.archived && (
          <QuietButton
            disabled={busy}
            onClick={(event) => {
              const form = event.currentTarget.form;
              if (form) void save(form, true);
            }}
          >
            Stop using it
          </QuietButton>
        )}
      </div>
    </form>
  );
}

function Recipes({ stock, onOpen }: { stock: Stock; onOpen: (id: string) => void }) {
  const names = new Map(stock.ingredients.map((item) => [item.id, item]));
  return (
    <ul className="border border-hairline bg-white">
      {stock.dishes.length === 0 && (
        <li className="px-4 py-4">Publish a menu first. Its dishes then show here.</li>
      )}
      {stock.dishes.map((dish) => (
        <li
          key={dish.id}
          className="grid gap-x-6 border-b border-hairline px-3 py-2 last:border-0 md:grid-cols-[16rem_minmax(0,1fr)_9rem] md:items-center"
        >
          <button
            type="button"
            onClick={() => onOpen(dish.id)}
            className="link min-h-11 w-fit text-left font-semibold"
          >
            {dish.name}
          </button>
          <p className={dish.number === 0 ? "font-semibold text-ember" : ""}>
            {dish.number === 0
              ? "No recipe yet, so it sells without taking stock"
              : dish.lines.length === 0
                ? "Does not use tracked stock"
                : dish.lines
                    .map((line) => {
                      const item = names.get(line.ingredientId);
                      return item && `${formatAmount(line.quantity, item.unit)} ${item.name}`;
                    })
                    .join(", ")}
          </p>
          <p className="tabular-nums md:text-right">
            {dish.portions !== null && (
              <strong className={dish.portions === 0 ? "text-ember" : ""}>
                {dish.portions === 0
                  ? "Sold out"
                  : dish.portions === 1
                    ? "1 portion"
                    : `${dish.portions} portions`}
              </strong>
            )}
          </p>
        </li>
      ))}
    </ul>
  );
}

function RecipeForm({
  dish,
  stock,
  onSaved,
}: {
  dish: StockDish;
  stock: Stock;
  onSaved: (text: string) => void;
}) {
  const { branch, change } = useWorkspace();
  const { run, busy, error } = useAction();
  const [tracked, setTracked] = useState(dish.number === 0 || dish.lines.length > 0);
  const [rows, setRows] = useState(() =>
    dish.lines.length === 0
      ? [newRow()]
      : dish.lines.map((line) =>
          toRow(
            line.ingredientId,
            line.quantity,
            stock.ingredients.find((item) => item.id === line.ingredientId)?.unit ?? "g",
          ),
        ),
  );
  if (!can(branch, "stock.write")) return <p>Your role can see recipes, not change them.</p>;
  return (
    <form
      noValidate
      className="grid gap-4"
      onSubmit={async (event) => {
        event.preventDefault();
        const done = await run(() =>
          change(() => saveRecipe(branch.location_id, dish, tracked ? toLines(rows, false) : [])),
        );
        if (done)
          onSaved(`Recipe of ${dish.name} saved. Orders already accepted stay as they are.`);
      }}
    >
      <p>What one portion takes from the stock.</p>
      <label className="flex min-h-11 items-center gap-3">
        <input
          type="checkbox"
          checked={!tracked}
          onChange={(event) => setTracked(!event.target.checked)}
          className="size-5 accent-charcoal"
        />
        This dish does not use tracked stock
      </label>
      {tracked && (
        <AmountRows
          rows={rows}
          setRows={setRows}
          ingredients={stock.ingredients}
          errors={error?.fieldErrors ?? {}}
        />
      )}
      <ErrorNote
        error={error?.code === "invalid" && Object.keys(error.fieldErrors).length ? null : error}
      />
      <button
        type="submit"
        disabled={busy || (tracked && rows.length === 0)}
        className="button-ember"
      >
        Save the recipe
      </button>
    </form>
  );
}

const KINDS: Record<Movement["kind"], string> = {
  receipt: "Delivered",
  sale: "Order accepted",
  return: "Order cancelled",
  waste: "Wasted",
  count: "Counted",
};

/** The ledger, newest first. Nothing in it can be edited. */
function Ledger({ ingredientId }: { ingredientId: string | null }) {
  const { branch, version } = useWorkspace();
  const [older, setOlder] = useState<Movement[]>([]);
  const [ended, setEnded] = useState(false);
  const { run, busy, error: olderError } = useAction();
  const { data, error } = useLoad(`${version} ${ingredientId}`, () =>
    listMovements(branch.location_id, ingredientId),
  );
  if (!data) return error ? <ErrorNote error={error} /> : <p role="status">Loading the changes</p>;
  const last = older.at(-1) ?? data.at(-1);
  const rows = [...data, ...older.filter((row) => row.id < (data.at(-1)?.id ?? 0))];
  return (
    <>
      {rows.length === 0 && <p className="py-3">Nothing has changed yet.</p>}
      <ul>
        {rows.map((row) => {
          const at = localAt(row.at, branch.time_zone);
          return (
            <li key={row.id} className="border-b border-hairline py-2.5 last:border-0">
              <div className="flex flex-wrap justify-between gap-x-5">
                <p className="font-semibold">
                  {!ingredientId && `${row.ingredient}: `}
                  {KINDS[row.kind]}
                  {row.order && ` ${row.order}`}
                  {row.purchase && ` ${row.purchase}`}
                </p>
                <p className="tabular-nums">
                  <strong>
                    {row.quantity > 0 && "+"}
                    {formatAmount(row.quantity, row.unit)}
                  </strong>
                  , leaves {formatAmount(row.balance, row.unit)}
                </p>
              </div>
              <p className="text-stone">
                {formatDate(at.date)}, {at.time}, {row.actor}
                {row.reason && `: ${row.reason}`}
              </p>
            </li>
          );
        })}
      </ul>
      <ErrorNote error={error ?? olderError} />
      {last && data.length === 50 && !ended && (
        <QuietButton
          disabled={busy}
          className="my-3"
          onClick={() =>
            void run(async () => {
              const next = await listMovements(branch.location_id, ingredientId, last.id);
              setOlder([...older, ...next]);
              setEnded(next.length < 50);
            })
          }
        >
          Show older changes
        </QuietButton>
      )}
    </>
  );
}
