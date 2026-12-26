"use client";

import {
  ContactFields,
  fieldProps,
  GuestField,
  readContact,
} from "@/components/booking/guest-fields";
import { GuestForm } from "@/components/public/guest-form";
import { useLanguage, Words } from "@/components/shared/language";
import { Photo } from "@/components/shared/photo";
import type { PublicLocation } from "@/features/locations/public";
import { sendEventInquiry } from "@/lib/api/bookings";
import { usePublicLocations } from "@/lib/api/public";
import { usePage } from "@/lib/api/public-documents";
import { t } from "@/lib/words";

import { toPrice } from "@/lib/money";

export function PrivateDiningView() {
  useLanguage();
  const page = usePage("private-dining");
  const { locations } = usePublicLocations();
  return (
    <>
      <Photo id={page.headerPhoto} eager className="h-80 w-full md:h-[min(38rem,62svh)]" />
      <div className="gutter-wide grid gap-6 border-t-2 border-brass py-14 lg:grid-cols-2 lg:gap-20 lg:py-20">
        <h1 className="type-title">
          <Words>{page.title}</Words>
        </h1>
        <p className="max-w-[54ch] self-end text-xl leading-relaxed text-ash">
          <Words>{page.intro}</Words>
        </p>
      </div>
      <div className="surface-paper gutter-wide grid gap-16 py-14 lg:grid-cols-2 lg:gap-20 lg:py-24">
        <div>
          <h2 className="type-heading">
            <Words>{page.formatsTitle}</Words>
          </h2>
          <dl className="mt-6">
            {page.formats.map((format) => (
              <div key={format.title} className="border-t border-crease py-6">
                <dt className="type-dish">
                  <Words>{format.title}</Words>
                </dt>
                <dd className="mt-2 max-w-[52ch] text-lg">
                  <Words>{format.text}</Words>
                </dd>
              </div>
            ))}
          </dl>
          <h2 className="type-heading mt-10">
            <Words>{page.processTitle}</Words>
          </h2>
          <p className="mt-4 max-w-[56ch] text-lg">
            <Words>{page.processText}</Words>
          </p>
        </div>
        <InquiryForm formats={page.formats.map((format) => format.title)} locations={locations} />
      </div>
    </>
  );
}

function InquiryForm({
  formats,
  locations,
}: {
  formats: readonly string[];
  locations: readonly PublicLocation[];
}) {
  useLanguage();
  const places = locations.filter((location) => location.takesBookings);
  return (
    <GuestForm
      title={t("Send an inquiry")}
      action={t("Send inquiry")}
      done={t(
        "Your inquiry is with the restaurant. It is not a booking. This is a fictional restaurant, so nobody will write back.",
      )}
      ready={places.some((place) => place.id)}
      onSend={(form) =>
        sendEventInquiry(
          {
            locationId: String(form.get("place")),
            date: String(form.get("date")),
            guests: Number(form.get("guests")),
            format: String(form.get("format")),
            budget: toPrice(String(form.get("budget"))),
            details: String(form.get("details")),
          },
          readContact(form),
        )
      }
    >
      {(errors) => (
        <>
          <GuestField id="place" label={t("Restaurant")}>
            <select {...fieldProps("place")}>
              {places.map((place) => (
                <option key={place.slug} value={place.id ?? ""}>
                  {t(place.city)}
                </option>
              ))}
            </select>
          </GuestField>
          <GuestField id="format" label={t("Type of evening")} error={errors.format}>
            <select {...fieldProps("format", errors.format)}>
              {formats.map((format) => (
                <option key={format} value={format}>
                  {t(format)}
                </option>
              ))}
            </select>
          </GuestField>
          <GuestField id="date" label={t("Preferred date")} error={errors.date}>
            <input {...fieldProps("date", errors.date)} type="date" />
          </GuestField>
          <GuestField id="guests" label={t("Guests")} error={errors.guests}>
            <input {...fieldProps("guests", errors.guests)} type="number" min={1} max={200} />
          </GuestField>
          <GuestField
            id="budget"
            label={t("Budget for the evening, optional")}
            help={t("In the restaurant's own currency.")}
            error={errors.budget}
          >
            <input {...fieldProps("budget", errors.budget, true)} inputMode="decimal" />
          </GuestField>
          <ContactFields errors={errors} keptFor={t("for 180 days")}>
            <GuestField
              id="details"
              label={t("Anything we should know, optional")}
              error={errors.details}
              wide
            >
              <textarea {...fieldProps("details", errors.details)} rows={4} maxLength={1000} />
            </GuestField>
          </ContactFields>
        </>
      )}
    </GuestForm>
  );
}
