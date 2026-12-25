"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useRef, useState } from "react";
import { ErrorNote, useAction } from "@/components/shared/use-action";
import { useLoad } from "@/components/shared/use-load";
import { localNow } from "@/features/locations/hours";
import {
  createLocation,
  listLocations,
  type LocationStatus,
  type LocationSummary,
  setLocationStatus,
} from "@/lib/api/locations";
import { CONTROL, describe, Field, Panel, QuietButton, Saved } from "./controls";
import { IdentityFields, readIdentity } from "./identity-fields";
import { NotForRole, useWorkspace } from "./workspace";

export const STATUS_NAMES: Record<LocationStatus, string> = {
  draft: "Draft",
  published: "Published",
  archived: "Archived",
};

export function LocationsPage() {
  const { branch } = useWorkspace();
  if (branch.role !== "owner") {
    return <NotForRole title="All restaurants" who="Only an owner can manage every restaurant." />;
  }
  return (
    <>
      <h1 className="text-2xl font-bold">All restaurants</h1>
      <div className="mt-6 grid gap-6">
        <LocationTable />
        <AddLocation />
      </div>
    </>
  );
}

function LocationTable() {
  const { branch, choose, version, change } = useWorkspace();
  const { data: list, error: loadError } = useLoad(`${branch.org_id} ${version}`, () =>
    listLocations(branch.org_id),
  );
  const [now] = useState(() => new Date());
  const [saved, setSaved] = useState("");
  const save = useAction();

  async function move(item: LocationSummary, status: LocationStatus) {
    setSaved("");
    const done = await save.run(() =>
      change(() => setLocationStatus(item.location_id, item.version, status)),
    );
    if (done)
      setSaved(`${item.city} is ${status === "archived" ? "archived" : "back as a draft"}.`);
  }

  const count = (status: LocationStatus) => list?.filter((item) => item.status === status).length;
  return (
    <Panel title="Restaurants">
      <ErrorNote error={loadError ?? save.error} />
      <Saved>{saved || (!list && !loadError && "Loading restaurants")}</Saved>
      {list && (
        <>
          <p>
            {count("published")} published, {count("draft")} in draft, {count("archived")} archived.
          </p>
          <ul className="mt-3">
            {list.map((item) => (
              <li
                key={item.location_id}
                className="grid gap-x-6 gap-y-1 border-t border-hairline py-3.5 md:grid-cols-[1.4fr_2fr_auto] md:items-center"
              >
                <div>
                  <h3 className="font-semibold">{item.city}</h3>
                  <p>{item.name}</p>
                </div>
                <p className="text-stone">
                  <span className="font-semibold text-charcoal">{STATUS_NAMES[item.status]}</span>
                  {`. ${item.currency}, local time ${localNow(item.time_zone, now).time}. Open ${item.days_open} ${item.days_open === 1 ? "day" : "days"} a week. ${item.staff_count} staff.`}
                </p>
                <div className="flex flex-wrap items-center gap-x-5">
                  {item.status !== "archived" && (
                    <Link
                      href="/admin/settings/"
                      onClick={() => choose(item.slug)}
                      className="link inline-flex min-h-11 items-center"
                    >
                      Settings
                      <span className="sr-only">
                        {" "}
                        for {item.city}, {item.name}
                      </span>
                    </Link>
                  )}
                  {item.status === "published" && !branch.is_demo && (
                    <Link
                      href={`/location/?slug=${item.slug}`}
                      className="link inline-flex min-h-11 items-center"
                    >
                      Public page
                      <span className="sr-only">
                        {" "}
                        of {item.city}, {item.name}
                      </span>
                    </Link>
                  )}
                  {item.status !== "published" && (
                    <button
                      type="button"
                      disabled={save.busy}
                      onClick={() =>
                        void move(item, item.status === "archived" ? "draft" : "archived")
                      }
                      className="link min-h-11"
                    >
                      {item.status === "archived" ? "Restore" : "Archive"}
                      <span className="sr-only">
                        {" "}
                        {item.city}, {item.name}
                      </span>
                    </button>
                  )}
                </div>
              </li>
            ))}
          </ul>
          <p className="mt-3 text-stone">
            Archiving hides a restaurant and pauses its staff access. Its records stay, and you can
            restore it. Take a published restaurant off the public site first, in its settings.
          </p>
        </>
      )}
    </Panel>
  );
}

const EMPTY = { name: "", city: "", currency: "EUR", timeZone: "Europe/Paris", locale: "en-GB" };

function AddLocation() {
  const { branch, choose, change } = useWorkspace();
  const router = useRouter();
  const slug = useRef<HTMLInputElement>(null);
  const { run, busy, error } = useAction();
  const errors = error?.fieldErrors ?? {};
  return (
    <Panel title="Add a restaurant">
      <p className="mt-1">It starts as a draft that only your staff can see.</p>
      <form
        noValidate
        className="mt-4 grid gap-5 md:grid-cols-2"
        onSubmit={async (event) => {
          event.preventDefault();
          const data = new FormData(event.currentTarget);
          const address = String(data.get("slug"));
          const done = await run(() =>
            change(() => createLocation(branch.org_id, address, readIdentity(data))),
          );
          if (done) {
            choose(address.trim());
            router.push("/admin/settings/");
          }
        }}
        onBlur={(event) => {
          // Suggests a web address from the city until one is typed.
          const { name, value } = event.target as unknown as HTMLInputElement;
          if (name === "city" && slug.current && !slug.current.value) {
            slug.current.value = value
              .normalize("NFD")
              .replace(/[\u0300-\u036f]/g, "")
              .toLowerCase()
              .replace(/[^a-z0-9]+/g, "-")
              .replace(/^-|-$/g, "");
          }
        }}
      >
        <IdentityFields id="new" value={EMPTY} errors={errors} />
        <Field
          id="new-slug"
          label="Web address"
          help="Used in links, such as london. It cannot change later."
          error={errors.slug}
        >
          <input
            {...describe("new-slug", errors.slug, true)}
            ref={slug}
            name="slug"
            autoComplete="off"
            autoCapitalize="none"
            spellCheck={false}
            className={CONTROL}
          />
        </Field>
        <div className="md:col-span-2">
          <ErrorNote error={error?.code === "invalid" ? null : error} />
        </div>
        <QuietButton type="submit" disabled={busy} className="justify-self-start">
          Add restaurant
        </QuietButton>
      </form>
    </Panel>
  );
}
