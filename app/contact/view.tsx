"use client";

import Link from "next/link";
import {
  ContactFields,
  fieldProps,
  GuestField,
  readContact,
} from "@/components/booking/guest-fields";
import { GuestForm } from "@/components/public/guest-form";
import { useLanguage, Words } from "@/components/shared/language";
import { sendMessage } from "@/lib/api/bookings";
import { usePublicLocations } from "@/lib/api/public";
import { usePage } from "@/lib/api/public-documents";
import { t } from "@/lib/words";

export function ContactView() {
  useLanguage();
  const page = usePage("contact");
  const { status, locations } = usePublicLocations();
  return (
    <>
      <div className="gutter-wide py-12 lg:py-20">
        <h1 className="type-title">
          <Words>{page.title}</Words>
        </h1>
        <p className="mt-4 max-w-[60ch] text-lg text-ash">
          <Words>{page.intro}</Words>{" "}
          <Link href="/locations/" className="link">
            {t("Opening hours")}
          </Link>
        </p>
      </div>
      <div className="surface-paper gutter-wide grid gap-16 py-14 lg:grid-cols-2 lg:gap-20 lg:py-24">
        <section aria-labelledby="questions">
          <h2 id="questions" className="type-heading">
            {t("Common questions")}
          </h2>
          <dl className="mt-6">
            {page.questions.map(({ title, text }) => (
              <div key={title} className="border-t border-crease py-5">
                <dt className="text-lg font-semibold">
                  <Words>{title}</Words>
                </dt>
                <dd className="mt-1 max-w-[58ch] text-lg">
                  <Words>{text}</Words>
                </dd>
              </div>
            ))}
          </dl>
        </section>
        <GuestForm
          title={t("Send a message")}
          action={t("Send message")}
          done={t(
            "Your message is with the restaurant. This is a fictional restaurant, so nobody will write back.",
          )}
          ready={status === "live"}
          onSend={(form) =>
            sendMessage(
              String(form.get("place")) || null,
              String(form.get("message")),
              readContact(form),
            )
          }
        >
          {(errors) => (
            <>
              <GuestField id="place" label={t("Restaurant")} wide>
                <select {...fieldProps("place")}>
                  <option value="">{t("Any restaurant")}</option>
                  {locations
                    .filter((location) => location.takesBookings)
                    .map((location) => (
                      <option key={location.slug} value={location.id ?? ""}>
                        {t(location.city)}
                      </option>
                    ))}
                </select>
              </GuestField>
              <GuestField id="message" label={t("Message")} error={errors.message} wide>
                <textarea {...fieldProps("message", errors.message)} rows={5} maxLength={1000} />
              </GuestField>
              <ContactFields errors={errors} phone={false} keptFor={t("for 90 days")} />
            </>
          )}
        </GuestForm>
      </div>
    </>
  );
}
