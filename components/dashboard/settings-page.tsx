"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { ErrorNote, useAction } from "@/components/shared/use-action";
import { describeHours } from "@/features/locations/hours";
import {
  getLocation,
  type LocationSettings,
  type LocationStatus,
  saveDetails,
  saveIdentity,
  setLocationStatus,
} from "@/lib/api/locations";
import type { ApiError } from "@/lib/api/errors";
import { formatMinor } from "@/lib/money";
import { ClosuresPanel, ConfirmationPanel } from "./booking-settings";
import { CONTROL, describe, Field, Panel, QuietButton, Saved } from "./controls";
import { HoursForm } from "./hours-form";
import { IdentityFields, readIdentity } from "./identity-fields";
import { can, useWorkspace } from "./workspace";

export function SettingsPage() {
  const { branch } = useWorkspace();
  return (
    <>
      <h1 className="text-2xl font-bold">
        {branch.city}, {branch.name}
      </h1>
      <Settings key={branch.location_id} />
    </>
  );
}

export type SaveChange = (action: (version: number) => Promise<unknown>) => Promise<void>;

function Settings() {
  const { branch, change } = useWorkspace();
  const [data, setData] = useState<LocationSettings | null>(null);
  // Rises when the latest version replaces what is in the forms.
  const [copy, setCopy] = useState(0);
  const { run, error, busy } = useAction();
  const id = branch.location_id;

  const load = async () => {
    setData(await getLocation(id));
    setCopy((current) => current + 1);
  };
  useEffect(() => {
    void run(load);
    // eslint-disable-next-line react-hooks/exhaustive-deps -- loads once for each restaurant
  }, [id]);

  const save: SaveChange = async (action) => {
    if (!data) return;
    const next = data.version + 1;
    await change(() => action(data.version));
    // Keep counting from our own save. If someone else saved in between, the next save is refused
    // instead of overwriting their change with the older text in these forms.
    setData({ ...(await getLocation(id)), version: next });
  };

  if (!data) {
    return (
      <div className="mt-4">
        <ErrorNote error={error} />
        {!error && <p role="status">Loading the settings</p>}
      </div>
    );
  }
  const reload = (
    <QuietButton disabled={busy} onClick={() => void run(load)}>
      Load the latest version
    </QuietButton>
  );
  if (!can(branch, "branch.write")) return <ReadOnly data={data} />;
  return (
    <div key={copy} className="mt-6 grid items-start gap-6 xl:grid-cols-[minmax(0,1fr)_22rem]">
      <div className="grid min-w-0 gap-6">
        <DetailsForm data={data} save={save} reload={reload} />
        <HoursForm data={data} save={save} reload={reload} />
      </div>
      <div className="grid gap-6">
        <Visibility data={data} save={save} reload={reload} />
        <ConfirmationPanel data={data} save={save} reload={reload} />
        <ClosuresPanel />
        <IdentityForm data={data} save={save} reload={reload} />
      </div>
    </div>
  );
}

export interface FormProps {
  data: LocationSettings;
  save: SaveChange;
  reload: React.ReactNode;
}

/** Field errors appear beside their fields, so only other problems are repeated here. */
export function FormError({ error, reload }: { error: ApiError | null; reload: React.ReactNode }) {
  return (
    <div className="grid justify-items-start gap-3 empty:hidden">
      <ErrorNote error={error?.code === "invalid" ? null : error} />
      {error?.code === "changed_elsewhere" && reload}
    </div>
  );
}

function ReadOnly({ data }: { data: LocationSettings }) {
  const facts: [string, string][] = [
    ["Public site", data.published ? "Published" : "Not published"],
    ["Introduction", data.intro || "Not written yet"],
    ["Access", data.access_note || "Not written yet"],
    ["Opening hours", describeHours(data.hours).join(". ") || "Not set yet"],
    ["Online bookings", `Up to ${data.max_party} guests, ${data.booking_window_days} days ahead`],
  ];
  return (
    <div className="mt-6 max-w-[56rem]">
      <Panel title="Restaurant details">
        <p className="mt-1 text-stone">
          Your role can read these. Owners and managers change them.
        </p>
        <dl className="mt-2">
          {facts.map(([term, detail]) => (
            <div
              key={term}
              className="border-b border-hairline py-2.5 last:border-0 sm:grid sm:grid-cols-[10rem_1fr]"
            >
              <dt className="font-semibold">{term}</dt>
              <dd>{detail}</dd>
            </div>
          ))}
        </dl>
      </Panel>
    </div>
  );
}

function DetailsForm({ data, save, reload }: FormProps) {
  const { branch } = useWorkspace();
  const { run, busy, error } = useAction();
  const [saved, setSaved] = useState(false);
  const errors = error?.fieldErrors ?? {};
  const number = (form: FormData, name: string) => {
    const text = String(form.get(name)).trim();
    return text === "" ? NaN : Number(text);
  };
  return (
    <Panel title="Guest information and booking rules">
      <form
        noValidate
        className="mt-3 grid gap-5"
        onSubmit={async (event) => {
          event.preventDefault();
          const form = new FormData(event.currentTarget);
          setSaved(false);
          setSaved(
            await run(() =>
              save((version) =>
                saveDetails(branch.location_id, version, {
                  intro: String(form.get("intro")),
                  accessNote: String(form.get("accessNote")),
                  bookingWindowDays: Math.round(number(form, "window")),
                  minNoticeMinutes: Math.round(number(form, "notice") * 60),
                  maxParty: Math.round(number(form, "party")),
                }),
              ),
            ),
          );
        }}
      >
        <Field id="intro" label="Introduction" error={errors.intro}>
          <textarea
            {...describe("intro", errors.intro)}
            name="intro"
            rows={3}
            maxLength={400}
            defaultValue={data.intro}
            className={CONTROL}
          />
        </Field>
        <Field id="accessNote" label="Access" error={errors.accessNote}>
          <textarea
            {...describe("accessNote", errors.accessNote)}
            name="accessNote"
            rows={2}
            maxLength={400}
            defaultValue={data.access_note}
            className={CONTROL}
          />
        </Field>
        <div className="grid gap-5 sm:grid-cols-3">
          <Field id="window" label="Days bookable ahead" error={errors.bookingWindowDays}>
            <input
              {...describe("window", errors.bookingWindowDays)}
              name="window"
              type="number"
              min={1}
              max={180}
              defaultValue={data.booking_window_days}
              className={CONTROL}
            />
          </Field>
          <Field id="notice" label="Shortest notice, hours" error={errors.minNoticeMinutes}>
            <input
              {...describe("notice", errors.minNoticeMinutes)}
              name="notice"
              type="number"
              min={0}
              max={168}
              step={0.5}
              defaultValue={data.min_notice_minutes / 60}
              className={CONTROL}
            />
          </Field>
          <Field id="party" label="Largest party online" error={errors.maxParty}>
            <input
              {...describe("party", errors.maxParty)}
              name="party"
              type="number"
              min={1}
              max={20}
              defaultValue={data.max_party}
              className={CONTROL}
            />
          </Field>
        </div>
        <FormError error={error} reload={reload} />
        <div className="flex flex-wrap items-center gap-x-5 gap-y-2">
          <QuietButton type="submit" disabled={busy}>
            Save details
          </QuietButton>
          <Saved>{saved && "Details saved."}</Saved>
        </div>
      </form>
    </Panel>
  );
}

const PROBLEMS: Record<string, string> = {
  intro: "Write an introduction",
  accessNote: "Describe the access",
  hours: "Set the opening hours",
};

function Visibility({ data, save, reload }: FormProps) {
  const { branch } = useWorkspace();
  const { run, busy, error } = useAction();
  const isOwner = branch.role === "owner";
  const next: LocationStatus = data.published ? "draft" : "published";
  return (
    <Panel title="Public site">
      <p role="status" className="mt-2">
        {data.published
          ? branch.is_demo
            ? "Published in your demo. The real public site does not change."
            : "Guests can see this restaurant."
          : "Only staff can see this restaurant."}
      </p>
      {!data.published && data.publish_problems.length > 0 && (
        <>
          <p className="mt-3">Before you can publish:</p>
          <ul className="mt-1 list-disc pl-5">
            {data.publish_problems.map((problem) => (
              <li key={problem}>{PROBLEMS[problem] ?? problem}</li>
            ))}
          </ul>
        </>
      )}
      <div className="mt-4 grid gap-3">
        <FormError error={error} reload={reload} />
        {isOwner ? (
          <button
            type="button"
            disabled={busy || (!data.published && data.publish_problems.length > 0)}
            onClick={() =>
              void run(() =>
                save((version) => setLocationStatus(branch.location_id, version, next)),
              )
            }
            className={
              data.published
                ? "min-h-11 rounded-control border border-charcoal bg-white px-4 font-semibold"
                : "button-ember"
            }
          >
            {data.published ? "Take off the public site" : "Publish"}
          </button>
        ) : (
          <p className="text-stone">Only an owner can change this.</p>
        )}
        {data.published && !branch.is_demo && (
          <Link
            href={`/location/?slug=${branch.slug}`}
            className="link inline-flex min-h-11 items-center"
          >
            See the public page
          </Link>
        )}
      </div>
    </Panel>
  );
}

function IdentityForm({ data, save, reload }: FormProps) {
  const { branch } = useWorkspace();
  const { run, busy, error } = useAction();
  const [saved, setSaved] = useState(false);
  const [now] = useState(() => new Date());
  const example = `${new Intl.DateTimeFormat(data.locale, {
    dateStyle: "long",
    timeStyle: "short",
    timeZone: data.time_zone,
  }).format(now)}, ${formatMinor(123450, data.currency, data.locale)}`;

  if (branch.role !== "owner") {
    return (
      <Panel title="Name and formats">
        <p className="mt-2">Example: {example}</p>
        <p className="mt-2 text-stone">Only an owner can change the name, city and formats.</p>
      </Panel>
    );
  }
  const value = {
    name: data.name,
    city: data.city,
    currency: data.currency,
    timeZone: data.time_zone,
    locale: data.locale,
  };
  return (
    <Panel title="Name and formats">
      <form
        noValidate
        className="mt-3 grid gap-5"
        onSubmit={async (event) => {
          event.preventDefault();
          const form = new FormData(event.currentTarget);
          setSaved(false);
          setSaved(
            await run(() =>
              save((version) =>
                saveIdentity(
                  branch.location_id,
                  version,
                  readIdentity(form, data.identity_locked ? value : undefined),
                ),
              ),
            ),
          );
        }}
      >
        <IdentityFields
          id="identity"
          value={value}
          errors={error?.fieldErrors ?? {}}
          locked={data.identity_locked}
        />
        <p>Example: {example}</p>
        <FormError error={error} reload={reload} />
        <div className="flex flex-wrap items-center gap-x-5 gap-y-2">
          <QuietButton type="submit" disabled={busy}>
            Save name and formats
          </QuietButton>
          <Saved>{saved && "Name and formats saved."}</Saved>
        </div>
      </form>
    </Panel>
  );
}
