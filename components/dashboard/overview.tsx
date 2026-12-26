"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { ErrorNote, useAction } from "@/components/shared/use-action";
import { useLoad } from "@/components/shared/use-load";
import { localNow, timesOn } from "@/features/locations/hours";
import { getLocation } from "@/lib/api/locations";
import { resetDemo, type Role, ROLES, switchDemoRole } from "@/lib/api/staff";
import { CONTROL, Panel, QuietButton } from "./controls";
import { CAPABILITY_NAMES, ROLE_NAMES } from "./role-names";
import { TodayBookings } from "./today-bookings";
import { can, useWorkspace } from "./workspace";

export function Overview() {
  const { branch, demo } = useWorkspace();
  return (
    <>
      <h1 className="text-2xl font-bold">{branch.city} overview</h1>
      <div className="mt-6 grid items-start gap-6 xl:grid-cols-[minmax(0,1fr)_22rem]">
        <div className="grid min-w-0 gap-6">
          {can(branch, "floor.read") && <TodayBookings key={branch.location_id} />}
          <Today key={`${branch.location_id} facts`} />
          <Panel title={`${ROLE_NAMES[branch.role]} permissions`}>
            <ul className="mt-2 gap-x-8 md:columns-2">
              {branch.capabilities.map((capability) => (
                <li key={capability} className="break-inside-avoid border-b border-hairline py-2">
                  {CAPABILITY_NAMES[capability] ?? capability}
                </li>
              ))}
            </ul>
            <p className="mt-3 text-stone">
              Tools for the kitchen, payments and stock arrive in later phases.
            </p>
          </Panel>
        </div>
        {demo && <DemoControls key={`${branch.slug}-${branch.role}`} />}
      </div>
    </>
  );
}

function Today() {
  const { branch, version } = useWorkspace();
  const { data, error } = useLoad(`${branch.location_id} ${version}`, () =>
    getLocation(branch.location_id),
  );
  const [now, setNow] = useState(() => new Date());
  useEffect(() => {
    const timer = setInterval(() => setNow(new Date()), 15_000);
    return () => clearInterval(timer);
  }, []);

  const local = localNow(branch.time_zone, now);
  const facts = data && [
    ["Local time", local.time],
    ["Open today", timesOn(data.hours, local.day) || "Closed"],
    ["Public site", data.published ? "Published" : "Not published"],
    ["Prices", data.currency === "GBP" ? "Pounds sterling" : "Euros"],
    ["Largest online booking", `${data.max_party} guests`],
  ];
  return (
    <Panel title={branch.name}>
      <ErrorNote error={error} />
      {!data && !error && <p role="status">Loading the restaurant</p>}
      {facts && (
        <dl className="mt-2">
          {facts.map(([term, detail]) => (
            <div
              key={term}
              className="flex flex-wrap justify-between gap-x-6 border-b border-hairline py-2.5 last:border-0"
            >
              <dt>{term}</dt>
              <dd className="font-semibold tabular-nums">{detail}</dd>
            </div>
          ))}
        </dl>
      )}
    </Panel>
  );
}

function DemoControls() {
  const { branch, demo, change } = useWorkspace();
  const { run, busy, error } = useAction();
  const [role, setRole] = useState<Role>(branch.role);
  if (!demo) return null;
  const end = new Intl.DateTimeFormat("en-GB", { timeStyle: "short" }).format(
    new Date(demo.expires_at),
  );
  return (
    <Panel title="Your demo">
      <p className="mt-2">
        Open until {end} on your clock. {demo.writes_left} changes left.
      </p>
      <form
        className="mt-4 grid gap-3"
        onSubmit={(event) => {
          event.preventDefault();
          void run(() => change(() => switchDemoRole(branch.slug, role)));
        }}
      >
        <label>
          <span className="mb-1.5 block font-semibold">See {branch.city} as</span>
          <select
            value={role}
            onChange={(event) => setRole(event.target.value as Role)}
            className={CONTROL}
          >
            {ROLES.map((item) => (
              <option key={item} value={item}>
                {ROLE_NAMES[item]}
              </option>
            ))}
          </select>
        </label>
        <ErrorNote error={error} />
        <QuietButton type="submit" disabled={busy || role === branch.role}>
          Switch role
        </QuietButton>
      </form>
      <Link
        href={`/reservations/?demo=${branch.location_id}`}
        className="link mt-3 flex min-h-11 items-center"
      >
        Book a table as a guest
      </Link>
      <Link href={`/order/?demo=${branch.location_id}`} className="link flex min-h-11 items-center">
        Order for pickup as a guest
      </Link>
      <button
        type="button"
        disabled={busy}
        onClick={() => void run(() => change(resetDemo))}
        className="link min-h-11"
      >
        Restore the starting data
      </button>
    </Panel>
  );
}
