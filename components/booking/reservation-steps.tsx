"use client";

import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { useState, type FormEvent, type ReactNode } from "react";
import { Photo } from "@/components/shared/photo";
import { HOURS_TEXT, LOCATIONS, findLocation, type DemoLocation } from "@/features/demo/locations";
import {
  BOOKING_WINDOW_DAYS,
  MAX_ONLINE_PARTY,
  addDays,
  checkRequest,
  formatDate,
  localToday,
  serviceStartTimes,
  type DiningRequest,
} from "@/features/reservations/request";
import { rememberRestaurant, useChosenRestaurant } from "@/lib/chosen-restaurant";
import { useNow } from "@/lib/use-now";

/** Fixed so reviewers can see the "full" state. Real availability arrives with the database. */
const SAMPLE_FULL_TIMES = ["18:30", "19:30"];

const guestLabel = (count: number) => (count === 1 ? "1 guest" : `${count} guests`);

export function ReservationSteps() {
  const params = useSearchParams();
  const now = useNow();
  const chosen = useChosenRestaurant();
  if (!now) return null;

  const location = findLocation(params.get("location") ?? chosen);
  const check = checkRequest(location, params.get("guests"), params.get("date"), now);
  const editing = params.get("change") === "1" || !check.ok;
  const key = params.toString();

  return editing ? (
    <RequestStep key={key} location={location} params={params} now={now} />
  ) : (
    <TimeStep key={key} location={location} request={check.request} />
  );
}

function Frame({ summary, children }: { summary: ReactNode; children: ReactNode }) {
  return (
    <div className="grid lg:grid-cols-[5fr_7fr]">
      <div className="hidden flex-col lg:flex">
        <Photo id="A04" sizes="42vw" className="min-h-96 flex-1" />
        <div className="gutter py-12 3xl:pl-[calc((100vw-105rem)/2)]">{summary}</div>
      </div>
      <div className="surface-paper px-5 py-10 md:px-10 lg:min-h-[46rem] lg:py-16 lg:pr-[clamp(1.25rem,5.55vw,6rem)] lg:pl-16">
        <div className="max-w-[46rem]">{children}</div>
      </div>
    </div>
  );
}

function RequestStep({
  location,
  params,
  now,
}: {
  location: DemoLocation;
  params: URLSearchParams;
  now: Date;
}) {
  const router = useRouter();
  const [slug, setSlug] = useState(location.slug);
  const [error, setError] = useState<{ field: "guests" | "date"; message: string } | null>(() => {
    const initial = checkRequest(location, params.get("guests") ?? "2", params.get("date"), now);
    return params.get("date") && !initial.ok ? initial : null;
  });
  const selected = findLocation(slug);
  const today = localToday(selected.timeZone, now);
  const guestParam = Number(params.get("guests"));
  const guestDefault = guestParam >= 1 && guestParam <= MAX_ONLINE_PARTY ? guestParam : 2;

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = event.currentTarget;
    const data = new FormData(form);
    const guests = String(data.get("guests"));
    const date = String(data.get("date"));
    const result = checkRequest(selected, guests, date, now);
    if (!result.ok) {
      setError(result);
      form.querySelector<HTMLElement>(`[name="${result.field}"]`)?.focus();
      return;
    }
    router.push(`/reservations/?${new URLSearchParams({ location: slug, guests, date })}`);
  }

  return (
    <Frame
      summary={
        <>
          <h2 className="type-heading">
            {selected.city}, {selected.name}
          </h2>
          <p className="mt-4 text-lg text-ash">Open {HOURS_TEXT}.</p>
        </>
      }
    >
      <p>Step 1 of 4</p>
      <h1 className="type-title mt-1">Reserve a table</h1>
      <form onSubmit={submit} noValidate className="mt-8 grid gap-6">
        <label className="block">
          <span className="mb-2 block font-semibold">Restaurant</span>
          <select
            name="location"
            value={slug}
            onChange={(event) => {
              setSlug(event.target.value);
              rememberRestaurant(event.target.value);
              setError(null);
            }}
            className="field"
          >
            {LOCATIONS.map((item) => (
              <option key={item.slug} value={item.slug}>
                {item.city}, {item.name}
              </option>
            ))}
          </select>
        </label>
        <div className="grid gap-6 sm:grid-cols-2">
          <div>
            <label htmlFor="guests" className="mb-2 block font-semibold">
              Guests
            </label>
            <select
              id="guests"
              name="guests"
              defaultValue={guestDefault}
              aria-describedby="guests-help"
              className="field"
            >
              {Array.from({ length: MAX_ONLINE_PARTY }, (_, i) => i + 1).map((count) => (
                <option key={count} value={count}>
                  {guestLabel(count)}
                </option>
              ))}
            </select>
            <p id="guests-help" className="mt-2 text-ink-soft">
              Seven or more? See{" "}
              <Link href="/private-dining/" className="link">
                private dining
              </Link>
              .
            </p>
          </div>
          <div>
            <label htmlFor="date" className="mb-2 block font-semibold">
              Date
            </label>
            <input
              id="date"
              type="date"
              name="date"
              defaultValue={params.get("date") ?? ""}
              min={today}
              max={addDays(today, BOOKING_WINDOW_DAYS)}
              aria-invalid={error?.field === "date"}
              aria-describedby="date-help"
              className="field"
            />
            <p id="date-help" role="status" className="mt-2">
              {error ? (
                <span className="font-semibold text-ember-deep">{error.message}</span>
              ) : (
                <span className="text-ink-soft">
                  Up to {BOOKING_WINDOW_DAYS} days ahead. Closed Monday and Tuesday.
                </span>
              )}
            </p>
          </div>
        </div>
        <button type="submit" className="button-ember justify-self-stretch sm:justify-self-start">
          See times
        </button>
      </form>
    </Frame>
  );
}

function TimeStep({ location, request }: { location: DemoLocation; request: DiningRequest }) {
  const [time, setTime] = useState<string | null>(null);
  const change = `/reservations/?${new URLSearchParams({
    location: location.slug,
    guests: String(request.guests),
    date: request.date,
    change: "1",
  })}`;

  return (
    <Frame
      summary={
        <>
          <h2 className="type-heading">Your table</h2>
          <p className="mt-4 text-lg leading-loose">
            {location.city}, {location.name}
            <br />
            {guestLabel(request.guests)}
            <br />
            {formatDate(request.date)}
            <br />
            <span className={time ? "" : "text-ash"}>{time ?? "Time not chosen yet"}</span>
          </p>
        </>
      }
    >
      <p>Step 2 of 4</p>
      <h1 className="type-title mt-1">Choose a time</h1>
      <p className="mt-4 text-lg">
        {location.city}, {guestLabel(request.guests)}, {formatDate(request.date)}.{" "}
        <Link href={change} className="link">
          Change
        </Link>
      </p>
      <p className="mt-1 text-ink-soft">Times are local to {location.city}.</p>
      <p className="mt-6 border-l-3 border-ember pl-4">
        These are sample times for design review, not live availability.
      </p>
      <fieldset className="mt-6">
        <legend className="sr-only">Start time</legend>
        <div className="grid grid-cols-3 gap-2.5 sm:grid-cols-4 sm:gap-3">
          {serviceStartTimes().map((start) => {
            const full = SAMPLE_FULL_TIMES.includes(start);
            return (
              <label
                key={start}
                className={`relative flex min-h-13.5 items-center justify-center rounded-control border border-stone text-lg tabular-nums has-focus-visible:outline-3 has-focus-visible:outline-offset-3 has-focus-visible:outline-charcoal ${
                  full
                    ? "border-dashed text-ink-soft"
                    : "cursor-pointer bg-bone font-semibold hover:border-charcoal has-checked:bg-charcoal has-checked:text-bone"
                }`}
              >
                <input
                  type="radio"
                  name="time"
                  value={start}
                  disabled={full}
                  checked={time === start}
                  onChange={() => setTime(start)}
                  className="absolute inset-0 cursor-[inherit] opacity-0"
                />
                <span className={full ? "line-through" : ""}>{start}</span>
                {full && <span className="sr-only">, full</span>}
              </label>
            );
          })}
        </div>
      </fieldset>
      <p className="mt-4">Crossed-out times are full.</p>
      <div className="mt-10 border-t border-stone pt-8">
        <button
          type="button"
          disabled
          aria-describedby="continue-help"
          className="button-ember w-full sm:w-auto"
        >
          {time ? `Continue with ${time}` : "Continue"}
        </button>
        <p id="continue-help" className="mt-4 max-w-[58ch]">
          Booking stops here in this prototype. Your details and the final review come once real
          tables are connected. Nothing has been reserved.
        </p>
      </div>
    </Frame>
  );
}
