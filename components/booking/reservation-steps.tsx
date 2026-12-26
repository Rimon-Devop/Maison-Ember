"use client";

import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { useEffect, useRef, useState, type FormEvent, type ReactNode } from "react";
import { AccountFill } from "@/components/account/account-fill";
import { useLanguage } from "@/components/shared/language";
import { Photo } from "@/components/shared/photo";
import { ErrorNote, useAction } from "@/components/shared/use-action";
import { useLoad } from "@/components/shared/use-load";
import { describeHours } from "@/features/locations/hours";
import type { PublicLocation } from "@/features/locations/public";
import {
  addDays,
  checkRequest,
  formatDate,
  guestCount,
  localToday,
  type DiningRequest,
} from "@/features/reservations/request";
import { type Contact, createBooking, findTimes, getDemoPlace } from "@/lib/api/bookings";
import { BACKEND_READY } from "@/lib/api/client";
import { getPayments } from "@/lib/api/payments";
import { usePublicLocations } from "@/lib/api/public";
import { rememberRestaurant, useChosenRestaurant } from "@/lib/chosen-restaurant";
import { keepLink } from "@/lib/guest-links";
import { formatMinor } from "@/lib/money";
import { useNow } from "@/lib/use-now";
import { t } from "@/lib/words";
import {
  ContactFields,
  fieldProps,
  useFocusProblem,
  GuestField,
  readContact,
} from "./guest-fields";
import { NO_TIMES, TimeChoice } from "./time-choice";
import { WaitlistForm } from "./waitlist-form";

/** What the guest typed. It stays in memory and never enters the address. */
interface Draft {
  contact: Contact;
  note: string;
  /** Sent with the booking, so a repeated request cannot book twice. */
  key: string;
}

export function ReservationSteps() {
  const demoId = useSearchParams().get("demo");
  return demoId ? <DemoSteps id={demoId} /> : <PublicSteps />;
}

function PublicSteps() {
  const { status, locations } = usePublicLocations();
  const open = locations.filter((location) => location.takesBookings);
  return <Steps places={open} checking={status === "checking"} down={status === "unavailable"} />;
}

function DemoSteps({ id }: { id: string }) {
  useLanguage();
  const { data, error } = useLoad(id, async () => {
    const place = await getDemoPlace(id);
    if (!place) return { place };
    // A demo role without payments sees no deposit rule here. The server applies it all the same.
    const rule = await getPayments(id).catch(() => null);
    return {
      place: rule ? { ...place, deposit: rule.deposit, depositFrom: rule.depositFrom } : place,
    };
  });
  if (data?.place) return <Steps places={[data.place]} demoId={id} />;
  return (
    <div className="surface-paper gutter-wide min-h-[60svh] py-16">
      <h1 className="type-title">{t("Demo booking")}</h1>
      <p role="status" className="mt-5 text-lg">
        {error || data
          ? t("This demo is not open in this browser any more.")
          : t("Opening your demo")}
      </p>
      {(error || data) && (
        <p className="mt-5 text-lg">
          <Link href="/admin/access/" className="link">
            {t("Go to the staff area")}
          </Link>
        </p>
      )}
    </div>
  );
}

const Loading = ({ text }: { text: string }) => (
  <div className="surface-paper gutter-wide min-h-[60svh] py-16">
    <h1 className="type-title">{t("Reserve a table")}</h1>
    <p role="status" className="mt-4 text-lg">
      {text}
    </p>
  </div>
);

function Steps({
  places,
  demoId,
  checking = false,
  down = false,
}: {
  places: readonly PublicLocation[];
  demoId?: string;
  checking?: boolean;
  down?: boolean;
}) {
  useLanguage();
  const params = useSearchParams();
  const now = useNow();
  const chosen = useChosenRestaurant();
  const [draft, setDraft] = useState<Draft | null>(null);
  if (!now) return null;
  const wanted = params.get("location") ?? chosen;
  const location = places.find((item) => item.slug === wanted) ?? places[0];
  // A newer restaurant is only known once the server has answered.
  if (checking && wanted && location?.slug !== wanted) return <Loading text={t("One moment.")} />;
  if (!location) return <Loading text={t("No restaurant takes online bookings right now.")} />;

  const check = checkRequest(location, params.get("guests"), params.get("date"), now);
  const step = params.get("step");
  const shared = { location, places, demoId, now };
  if (params.get("change") === "1" || !check.ok) {
    return <RequestStep key={params.toString()} {...shared} params={params} />;
  }
  const request = { ...shared, request: check.request, time: params.get("time") };
  if (step === "details" && request.time) {
    return <DetailsStep {...request} draft={draft} save={setDraft} />;
  }
  if (step === "review" && request.time && draft) {
    return <ReviewStep {...request} draft={draft} />;
  }
  return <TimeStep key={params.toString()} {...request} checking={checking} down={down} />;
}

interface StepProps {
  location: PublicLocation;
  places: readonly PublicLocation[];
  demoId?: string;
  now: Date;
}
interface RequestedProps extends StepProps {
  request: DiningRequest;
  time: string | null;
}

const address = (
  { location, request, demoId }: Pick<RequestedProps, "location" | "request" | "demoId">,
  more: Record<string, string> = {},
) =>
  `/reservations/?${new URLSearchParams({
    location: location.slug,
    guests: String(request.guests),
    date: request.date,
    ...(demoId && { demo: demoId }),
    ...more,
  })}`;

/** Puts the focus on the new heading, so keyboard and screen reader users notice each step. */
function StepTitle({ step, children }: { step: number; children: ReactNode }) {
  useLanguage();
  const title = useRef<HTMLHeadingElement>(null);
  useEffect(() => {
    if (step > 1) title.current?.focus({ preventScroll: false });
  }, [step]);
  return (
    <>
      <p>{t("Step {step} of 4", { step })}</p>
      <h1 ref={title} tabIndex={-1} className="type-title mt-1 outline-none">
        {children}
      </h1>
    </>
  );
}

function Frame({
  summary,
  demoId,
  children,
}: {
  summary: ReactNode;
  demoId?: string;
  children: ReactNode;
}) {
  useLanguage();
  return (
    <div className="grid lg:grid-cols-[5fr_7fr]">
      <div className="hidden flex-col lg:flex">
        <Photo id="A04" sizes="42vw" className="min-h-96 flex-1" />
        <div className="gutter py-12 3xl:pl-[calc((100vw-105rem)/2)]">{summary}</div>
      </div>
      <div className="surface-paper px-5 py-10 md:px-10 lg:min-h-[46rem] lg:py-16 lg:pr-[clamp(1.25rem,5.55vw,6rem)] lg:pl-16">
        <div className="max-w-[46rem]">
          {demoId && (
            <p className="mb-6 border-l-3 border-ember pl-4">
              {t("This books in your private demo.")}{" "}
              <Link href="/admin/reservations/" className="link">
                {t("Back to the staff area")}
              </Link>
            </p>
          )}
          {children}
        </div>
      </div>
    </div>
  );
}

/** The restaurant's clock at the chosen moment, read from the address. */
const clock = (time: string | null, timeZone: string) => {
  const at = time ? new Date(time) : null;
  return at && !Number.isNaN(at.getTime())
    ? new Intl.DateTimeFormat("en-GB", { timeZone, timeStyle: "short" }).format(at)
    : null;
};

function Summary({ location, request, time }: RequestedProps) {
  useLanguage();
  const label = clock(time, location.timeZone);
  return (
    <>
      <h2 className="type-heading">{t("Your table")}</h2>
      <p className="mt-4 text-lg leading-loose">
        {t(location.city)}, {location.name}
        <br />
        {guestCount(request.guests)}
        <br />
        {formatDate(request.date)}
        <br />
        <span className={label ? "" : "text-ash"}>{label ?? t("Time not chosen yet")}</span>
      </p>
    </>
  );
}

function RequestStep({
  location,
  places,
  demoId,
  params,
  now,
}: StepProps & { params: URLSearchParams }) {
  useLanguage();
  const router = useRouter();
  const [slug, setSlug] = useState(location.slug);
  const [error, setError] = useState<{ field: "guests" | "date"; message: string } | null>(() => {
    const initial = checkRequest(location, params.get("guests") ?? "2", params.get("date"), now);
    return params.get("date") && !initial.ok ? initial : null;
  });
  const selected = places.find((item) => item.slug === slug) ?? location;
  const today = localToday(selected.timeZone, now);
  const guestParam = Number(params.get("guests"));
  const guestDefault = guestParam >= 1 && guestParam <= selected.maxParty ? guestParam : 2;

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = event.currentTarget;
    const data = new FormData(form);
    const result = checkRequest(
      selected,
      String(data.get("guests")),
      String(data.get("date")),
      now,
    );
    if (!result.ok) {
      setError(result);
      form.querySelector<HTMLElement>(`[name="${result.field}"]`)?.focus();
      return;
    }
    router.push(address({ location: selected, request: result.request, demoId }));
  }

  return (
    <Frame
      demoId={demoId}
      summary={
        <>
          <h2 className="type-heading">
            {t(selected.city)}, {selected.name}
          </h2>
          {describeHours(selected.hours).map((line) => (
            <p key={line} className="mt-4 text-lg text-ash">
              {t("Open {hours}.", { hours: line })}
            </p>
          ))}
        </>
      }
    >
      <StepTitle step={1}>{t("Reserve a table")}</StepTitle>
      <form onSubmit={submit} noValidate className="mt-8 grid gap-6">
        <label className="block">
          <span className="mb-2 block font-semibold">{t("Restaurant")}</span>
          <select
            name="location"
            value={slug}
            onChange={(event) => {
              setSlug(event.target.value);
              if (!demoId) rememberRestaurant(event.target.value);
              setError(null);
            }}
            className="field"
          >
            {places.map((item) => (
              <option key={item.slug} value={item.slug}>
                {t(item.city)}, {item.name}
              </option>
            ))}
          </select>
        </label>
        <div className="grid gap-6 sm:grid-cols-2">
          <div>
            <label htmlFor="guests" className="mb-2 block font-semibold">
              {t("Guests")}
            </label>
            <select
              id="guests"
              name="guests"
              defaultValue={guestDefault}
              aria-describedby="guests-help"
              className="field"
            >
              {Array.from({ length: selected.maxParty }, (_, i) => i + 1).map((count) => (
                <option key={count} value={count}>
                  {guestCount(count)}
                </option>
              ))}
            </select>
            <p id="guests-help" className="mt-2 text-ink-soft">
              {t("More than {maxParty}? See", { maxParty: selected.maxParty })}{" "}
              <Link href="/private-dining/" className="link">
                {t("private dining")}
              </Link>
              .
            </p>
          </div>
          <div>
            <label htmlFor="date" className="mb-2 block font-semibold">
              {t("Date")}
            </label>
            <input
              id="date"
              type="date"
              name="date"
              defaultValue={params.get("date") ?? ""}
              min={today}
              max={addDays(today, selected.windowDays)}
              aria-invalid={error?.field === "date"}
              aria-describedby="date-help"
              className="field"
            />
            <p id="date-help" role="status" className="mt-2">
              {error ? (
                <span className="font-semibold text-ember-deep">{t(error.message)}</span>
              ) : (
                <span className="text-ink-soft">
                  {t("Up to {windowDays} days ahead.", { windowDays: selected.windowDays })}
                </span>
              )}
            </p>
          </div>
        </div>
        <button type="submit" className="button-ember justify-self-stretch sm:justify-self-start">
          {t("See times")}
        </button>
      </form>
    </Frame>
  );
}

function TimeStep(props: RequestedProps & { checking: boolean; down: boolean }) {
  useLanguage();
  const { location, request, demoId, checking, down } = props;
  return (
    <Frame demoId={demoId} summary={<Summary {...props} />}>
      <StepTitle step={2}>{t("Choose a time")}</StepTitle>
      <p className="mt-4 text-lg">
        {t(location.city)}, {guestCount(request.guests)}, {formatDate(request.date)}.{" "}
        <Link href={address(props, { change: "1" })} className="link">
          {t("Change")}
        </Link>
      </p>
      <p className="mt-1 text-ink-soft">
        {t("Times are local to {city}.", { city: t(location.city) })}
      </p>
      {!BACKEND_READY && (
        <p className="mt-8 border-l-3 border-ember pl-4 text-lg">
          {t(
            "Free tables are not connected in this copy of the site, so no times can be shown and nothing can be reserved here.",
          )}
        </p>
      )}
      {checking && (
        <p role="status" className="mt-8 text-lg">
          {t("Looking for free tables")}
        </p>
      )}
      {down && <Unavailable />}
      {location.id && <LiveTimes {...props} id={location.id} />}
    </Frame>
  );
}

const Unavailable = () => (
  <div role="alert" className="mt-8">
    <p className="border-l-3 border-ember pl-4 text-lg">
      {t("Availability is temporarily unavailable. Try again before continuing.")}
    </p>
    <button
      type="button"
      onClick={() => window.location.reload()}
      className="link mt-3 min-h-11 text-lg"
    >
      {t("Try again")}
    </button>
  </div>
);

function LiveTimes(props: RequestedProps & { id: string }) {
  useLanguage();
  const { id, request, time } = props;
  const router = useRouter();
  const [chosen, setChosen] = useState(time);
  const { data, error } = useLoad(`${id} ${request.date} ${request.guests}`, () =>
    findTimes(id, request.date, request.guests),
  );
  if (error) {
    return error.code === "invalid" || error.code === "rate_limited" ? (
      <div className="mt-8 text-lg">
        <ErrorNote error={error} />
        {Object.values(error.fieldErrors).map((message) => (
          <p key={message}>{message}</p>
        ))}
      </div>
    ) : (
      <Unavailable />
    );
  }
  if (!data) {
    return (
      <p role="status" className="mt-8 text-lg">
        {t("Looking for free tables")}
      </p>
    );
  }
  const picked = data.times.find((item) => item.startsAt === chosen && item.available);
  return (
    <>
      {data.reason && (
        <p role="status" className="mt-8 border-l-3 border-ember pl-4 text-lg">
          {t(NO_TIMES[data.reason] ?? "")}{" "}
          {data.reason === "full" ? t("Try a different time or join the waitlist.") : ""}
        </p>
      )}
      {data.times.length > 0 && data.reason !== "no_tables" && (
        <form
          className="mt-8"
          onSubmit={(event) => {
            event.preventDefault();
            if (picked) {
              router.push(address(props, { time: picked.startsAt, step: "details" }));
            }
          }}
        >
          <TimeChoice times={data.times} value={picked?.startsAt ?? null} onChange={setChosen} />
          {data.reason !== "full" && (
            <button
              type="submit"
              disabled={!picked}
              className="button-ember mt-10 w-full sm:w-auto"
            >
              {picked
                ? t("Continue with {label}", { label: picked.label })
                : t("Choose a time to continue")}
            </button>
          )}
        </form>
      )}
      {data.reason === "full" && (
        <WaitlistForm
          locationId={id}
          date={request.date}
          guests={request.guests}
          times={data.times}
        />
      )}
    </>
  );
}

function DetailsStep(
  props: RequestedProps & { draft: Draft | null; save: (draft: Draft) => void },
) {
  useLanguage();
  const { draft, save, demoId, location, time } = props;
  const router = useRouter();
  const form = useRef<HTMLFormElement>(null);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [filled, setFilled] = useState<Pick<Draft, "contact" | "note"> | null>(null);
  const start = filled ?? draft;
  useFocusProblem(form, errors);
  return (
    <Frame demoId={demoId} summary={<Summary {...props} />}>
      <StepTitle step={3}>{t("Your details")}</StepTitle>
      <Chosen {...props} />
      <form
        ref={form}
        noValidate
        className="mt-8 grid gap-6 sm:grid-cols-2"
        onSubmit={(event) => {
          event.preventDefault();
          const data = new FormData(event.currentTarget);
          const contact = readContact(data);
          const problems: Record<string, string> = {
            ...(!contact.name && { name: t("Enter a name of up to 80 characters.") }),
            ...(!/^\S+@\S+\.\S+$/.test(contact.email) && {
              email: t("Enter an email address such as name@example.com."),
            }),
            ...(!contact.agreed && { agreed: t("Confirm this to continue.") }),
          };
          setErrors(problems);
          if (Object.keys(problems).length > 0) return;
          const note = String(data.get("note")).trim();
          const same =
            draft &&
            JSON.stringify([draft.contact, draft.note]) === JSON.stringify([contact, note]);
          save({ contact, note, key: same ? draft.key : crypto.randomUUID() });
          router.push(address(props, { time: time ?? "", step: "review" }));
        }}
      >
        <AccountFill
          onFill={({ name, email, note }) =>
            setFilled({
              contact: { name, email: email ?? "", phone: "", agreed: false },
              note: note ?? "",
            })
          }
        />
        <ContactFields
          key={filled ? "filled" : "typed"}
          errors={errors}
          value={start?.contact}
          keptFor={t("until 30 days after your visit to {city}", { city: t(location.city) })}
        >
          <GuestField
            id="note"
            label={t("Anything we should know, optional")}
            help={t(
              "Such as a high chair or step-free access. Please leave out private health details.",
            )}
            wide
          >
            <textarea
              {...fieldProps("note", undefined, true)}
              rows={3}
              maxLength={400}
              defaultValue={start?.note}
            />
          </GuestField>
        </ContactFields>
        <button type="submit" className="button-ember justify-self-stretch sm:justify-self-start">
          {t("Review the booking")}
        </button>
      </form>
    </Frame>
  );
}

function Chosen(props: RequestedProps) {
  useLanguage();
  const { location, request, time } = props;
  return (
    <p className="mt-4 text-lg">
      {t(location.city)}, {guestCount(request.guests)}, {formatDate(request.date)},{" "}
      {clock(time, location.timeZone)}.{" "}
      <Link href={address(props, { time: time ?? "" })} className="link">
        {t("Change the time")}
      </Link>
    </p>
  );
}

function ReviewStep(props: RequestedProps & { draft: Draft }) {
  useLanguage();
  const { location, request, time, draft, demoId } = props;
  const router = useRouter();
  const { run, busy, error } = useAction();
  const [opened] = useState(() => Date.now());
  const { contact } = draft;
  const facts = [
    [t("Restaurant"), `${location.name}, ${t(location.city)}`],
    [t("Date"), formatDate(request.date)],
    [t("Time"), t("{time}, local time", { time: clock(time, location.timeZone) ?? "" })],
    [t("Table for"), guestCount(request.guests)],
    [t("Name"), contact.name],
    [t("Email"), contact.email],
    ...(contact.phone ? [[t("Phone"), contact.phone]] : []),
    ...(draft.note ? [[t("Note"), draft.note]] : []),
  ];
  const deposit =
    location.deposit > 0 && request.guests >= location.depositFrom
      ? formatMinor(location.deposit * request.guests, location.currency)
      : null;
  const late = Date.parse(time ?? "") - opened < 86_400_000;
  const lost = error?.code === "unexpected";
  return (
    <Frame demoId={demoId} summary={<Summary {...props} />}>
      <StepTitle step={4}>{t("Check and book")}</StepTitle>
      <dl className="mt-8">
        {facts.map(([term, detail]) => (
          <div key={term} className="border-b border-crease py-3 sm:grid sm:grid-cols-[9rem_1fr]">
            <dt className="font-semibold">{term}</dt>
            <dd className="min-w-0 break-words whitespace-pre-line">{detail}</dd>
          </div>
        ))}
      </dl>
      <p className="mt-3">
        <Link href={address(props, { time: time ?? "", step: "details" })} className="link">
          {t("Change the details")}
        </Link>
      </p>
      {deposit && (
        <p className="mt-6 max-w-[58ch] border-l-3 border-brass pl-4">
          {t(
            "A group of this size leaves a deposit of {deposit}. The next page holds your table for ten minutes while you pay it. The payment is simulated, so no money moves.",
            { deposit },
          )}
        </p>
      )}
      <p className="mt-6 max-w-[58ch]">
        {late
          ? t(
              "This booking starts within 24 hours, so you will not be able to change or cancel it online.",
            )
          : t("You can change or cancel online until 24 hours before.")}{" "}
        <Link href="/policies/#cancellation" className="link">
          {t("Read the policy")}
        </Link>
      </p>
      <div className="mt-8 grid justify-items-start gap-4">
        {lost ? (
          <p role="alert" className="border-l-3 border-ember pl-4">
            {t(
              "The restaurant system did not answer, so we do not know if your table is booked. Send it again. The same request never books twice.",
            )}
          </p>
        ) : (
          <ErrorNote error={error} />
        )}
        {Object.values(error?.fieldErrors ?? {}).map((message) => (
          <p key={message}>{message}</p>
        ))}
        {(error?.code === "no_table" || error?.fieldErrors.time) && (
          <Link href={address(props)} className="link text-lg">
            {t("See the times that are free now")}
          </Link>
        )}
        <button
          type="button"
          disabled={busy}
          className="button-ember w-full sm:w-auto"
          onClick={async () => {
            const done = await run(async () => {
              const booking = await createBooking(
                {
                  locationId: location.id ?? "",
                  startsAt: time ?? "",
                  guests: request.guests,
                  note: draft.note,
                  key: draft.key,
                },
                contact,
              );
              keepLink({ kind: "booking", token: booking.token ?? "" });
            });
            // Replaces this step, so Back does not return to a form that was already sent.
            if (done) router.replace("/manage-booking/");
          }}
        >
          {busy
            ? t("Booking your table")
            : lost
              ? t("Send it again")
              : deposit
                ? t("Hold the table and pay")
                : t("Book this table")}
        </button>
      </div>
    </Frame>
  );
}
