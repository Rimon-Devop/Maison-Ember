"use client";

import { useState } from "react";
import { ErrorNote, useAction } from "@/components/shared/use-action";
import {
  addTableGroup,
  type Floor,
  type FloorTable,
  removeTableGroup,
  saveArea,
  saveTable,
} from "@/lib/api/staff-bookings";
import { CONTROL, describe, Field, Panel, QuietButton, Saved } from "./controls";
import { useWorkspace } from "./workspace";

const count = (form: FormData, name: string) => {
  const text = String(form.get(name)).trim();
  return /^\d+$/.test(text) ? Number(text) : (null as unknown as number);
};

/** Every position is a number, so the plan can be arranged without dragging. */
export function TableForm({ areas, table }: { areas: Floor["areas"]; table: FloorTable | null }) {
  const { branch, change } = useWorkspace();
  const { run, busy, error } = useAction();
  const [saved, setSaved] = useState(0);
  const errors = error?.fieldErrors ?? {};
  const id = table ? "edit" : "new";
  const number = (name: "min" | "max" | "x" | "y", label: string, value: number) => (
    <Field id={`${id}-${name}`} label={label} error={errors[name]}>
      <input
        {...describe(`${id}-${name}`, errors[name])}
        name={name}
        type="number"
        min={name === "x" || name === "y" ? 0 : 1}
        max={name === "x" ? 23 : name === "y" ? 13 : 30}
        defaultValue={value}
        className={CONTROL}
      />
    </Field>
  );
  return (
    <form
      key={saved}
      noValidate
      className="grid gap-4"
      onSubmit={async (event) => {
        event.preventDefault();
        const form = new FormData(event.currentTarget);
        const done = await run(() =>
          change(() =>
            saveTable(branch.location_id, table, {
              areaId: String(form.get("area")),
              code: String(form.get("code")),
              min: count(form, "min"),
              max: count(form, "max"),
              shape: String(form.get("shape")) as FloorTable["shape"],
              x: count(form, "x"),
              y: count(form, "y"),
              autoBook: form.get("auto") === "on",
              active: table ? form.get("active") === "on" : true,
            }),
          ),
        );
        if (done) setSaved((current) => current + 1);
      }}
    >
      <div className="grid grid-cols-2 gap-4">
        <Field id={`${id}-code`} label="Table name" error={errors.code}>
          <input
            {...describe(`${id}-code`, errors.code)}
            name="code"
            maxLength={8}
            defaultValue={table?.code}
            autoComplete="off"
            className={CONTROL}
          />
        </Field>
        <Field id={`${id}-area`} label="Area" error={errors.area}>
          <select
            {...describe(`${id}-area`, errors.area)}
            name="area"
            defaultValue={table?.areaId}
            className={CONTROL}
          >
            {areas.map((area) => (
              <option key={area.id} value={area.id}>
                {area.name}
              </option>
            ))}
          </select>
        </Field>
        {number("min", "Fewest guests", table?.min ?? 1)}
        {number("max", "Most guests", table?.max ?? 2)}
        {number("x", "From the left, 0 to 23", table?.x ?? 0)}
        {number("y", "From the top, 0 to 13", table?.y ?? 0)}
        <Field id={`${id}-shape`} label="Shape" error={errors.shape}>
          <select
            {...describe(`${id}-shape`, errors.shape)}
            name="shape"
            defaultValue={table?.shape ?? "round"}
            className={CONTROL}
          >
            <option value="round">Round</option>
            <option value="rectangle">Rectangle</option>
          </select>
        </Field>
      </div>
      <label className="flex min-h-9 items-center gap-3">
        <input
          type="checkbox"
          name="auto"
          defaultChecked={table?.autoBook ?? true}
          className="size-5 accent-charcoal"
        />
        Guests can book it online
      </label>
      {table && (
        <label className="flex min-h-9 items-center gap-3">
          <input
            type="checkbox"
            name="active"
            defaultChecked={table.active}
            className="size-5 accent-charcoal"
          />
          In use
        </label>
      )}
      <ErrorNote error={error?.code === "invalid" ? null : error} />
      <div className="flex flex-wrap items-center gap-x-5 gap-y-2">
        <QuietButton type="submit" disabled={busy || areas.length === 0}>
          {table ? "Save the table" : "Add the table"}
        </QuietButton>
        <Saved>{saved > 0 && !error && "Saved."}</Saved>
      </div>
    </form>
  );
}

export function ArrangeFloor({ floor }: { floor: Floor }) {
  return (
    <details className="border border-hairline bg-white">
      <summary className="flex min-h-12 items-center px-4 text-lg font-semibold underline underline-offset-4 md:px-5">
        Arrange the floor
      </summary>
      <div className="grid items-start gap-5 border-t border-hairline bg-paper p-4 md:p-5 xl:grid-cols-3">
        <Panel title="Add a table">
          <p className="mt-1 mb-4 text-stone">
            {floor.areas.length === 0
              ? "Add an area first."
              : "To change a table, open it from the list above."}
          </p>
          <TableForm areas={floor.areas} table={null} />
        </Panel>
        <Areas areas={floor.areas} />
        <Groups floor={floor} />
      </div>
    </details>
  );
}

function Areas({ areas }: { areas: Floor["areas"] }) {
  return (
    <Panel title="Areas">
      <div className="mt-3 grid gap-5">
        {[...areas, null].map((area) => (
          <AreaForm key={area ? `${area.id} ${area.name}` : `new ${areas.length}`} area={area} />
        ))}
      </div>
    </Panel>
  );
}

function AreaForm({ area }: { area: Floor["areas"][number] | null }) {
  const { branch, change } = useWorkspace();
  const { run, busy, error } = useAction();
  const id = `area-name-${area?.id ?? "new"}`;
  return (
    <form
      noValidate
      onSubmit={(event) => {
        event.preventDefault();
        const name = String(new FormData(event.currentTarget).get("name"));
        void run(() => change(() => saveArea(branch.location_id, area?.id ?? null, name)));
      }}
    >
      <Field
        id={id}
        label={area ? `Name of ${area.name}` : "New area"}
        error={error?.fieldErrors.name}
      >
        <span className="flex gap-2.5">
          <input
            {...describe(id, error?.fieldErrors.name)}
            name="name"
            maxLength={60}
            defaultValue={area?.name}
            autoComplete="off"
            className={CONTROL}
          />
          <QuietButton
            type="submit"
            disabled={busy}
            aria-label={area ? `Rename ${area.name}` : "Add the area"}
          >
            {area ? "Rename" : "Add"}
          </QuietButton>
        </span>
      </Field>
      <ErrorNote error={error?.code === "invalid" ? null : error} />
    </form>
  );
}

function Groups({ floor }: { floor: Floor }) {
  const { branch, change } = useWorkspace();
  const { run, busy, error } = useAction();
  const [picked, setPicked] = useState<string[]>([]);
  const codes = new Map(floor.tables.map((table) => [table.id, table.code]));
  const errors = error?.fieldErrors ?? {};
  const names = (ids: readonly string[]) =>
    ids
      .map((id) => codes.get(id))
      .sort()
      .join(" and ");
  return (
    <Panel title="Tables that join">
      <p className="mt-1 text-stone">
        Only these are ever combined for a larger party. List tables that staff can really push
        together.
      </p>
      <ul className="mt-2">
        {floor.groups.map((group) => (
          <li
            key={group.id}
            className="flex items-center justify-between gap-4 border-b border-hairline py-1"
          >
            <span>
              {names(group.tableIds)}, {group.min} to {group.max} guests
            </span>
            <button
              type="button"
              disabled={busy}
              aria-label={`Remove ${names(group.tableIds)}`}
              onClick={() =>
                void run(() => change(() => removeTableGroup(branch.location_id, group.id)))
              }
              className="link min-h-11"
            >
              Remove
            </button>
          </li>
        ))}
      </ul>
      <form
        noValidate
        className="mt-4 grid gap-4"
        onSubmit={async (event) => {
          event.preventDefault();
          const element = event.currentTarget;
          const form = new FormData(element);
          const done = await run(() =>
            change(() =>
              addTableGroup(
                branch.location_id,
                picked,
                count(form, "groupMin"),
                count(form, "groupMax"),
              ),
            ),
          );
          if (done) setPicked([]);
        }}
      >
        <fieldset aria-describedby={errors.tables ? "group-tables-error" : undefined}>
          <legend className="mb-1.5 font-semibold">Join these tables</legend>
          <div className="flex flex-wrap gap-x-5">
            {floor.tables
              .filter((table) => table.active)
              .map((table) => (
                <label key={table.id} className="flex min-h-9 items-center gap-2">
                  <input
                    type="checkbox"
                    checked={picked.includes(table.id)}
                    onChange={(event) =>
                      setPicked((current) =>
                        event.target.checked
                          ? [...current, table.id]
                          : current.filter((id) => id !== table.id),
                      )
                    }
                    className="size-5 accent-charcoal"
                  />
                  {table.code}
                </label>
              ))}
          </div>
          {errors.tables && (
            <p id="group-tables-error" className="mt-1 font-semibold text-ember">
              {errors.tables}
            </p>
          )}
        </fieldset>
        <div className="grid grid-cols-2 gap-4">
          <Field id="groupMin" label="Fewest guests" error={errors.min}>
            <input
              {...describe("groupMin", errors.min)}
              name="groupMin"
              type="number"
              min={1}
              max={60}
              className={CONTROL}
            />
          </Field>
          <Field id="groupMax" label="Most guests" error={errors.max}>
            <input
              {...describe("groupMax", errors.max)}
              name="groupMax"
              type="number"
              min={1}
              max={60}
              className={CONTROL}
            />
          </Field>
        </div>
        <ErrorNote error={error?.code === "invalid" ? null : error} />
        <QuietButton type="submit" disabled={busy} className="justify-self-start">
          Add the group
        </QuietButton>
      </form>
    </Panel>
  );
}
