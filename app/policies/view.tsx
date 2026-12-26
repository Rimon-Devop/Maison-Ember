"use client";

import { useLanguage, Words } from "@/components/shared/language";
import { BACKEND_READY } from "@/lib/api/client";
import { usePage } from "@/lib/api/public-documents";
import { msg, t } from "@/lib/words";

/**
 * Describes what the software stores, so it changes with the code and not in the website editor.
 */
const PRIVACY = [
  ...(BACKEND_READY
    ? [
        msg(
          "An account stores your email address, a scrambled form of your password and the name you enter.",
        ),
        msg(
          "A staff invitation stores the invited name and email address. They are deleted 30 days after the invitation ends.",
        ),
        msg(
          "A staff demo stores only what you change in it, for up to two hours. Use invented names there.",
        ),
        msg(
          "A booking stores the name, email address, phone number and note you enter. They are erased 30 days after the visit. The date, time and party size stay, without your details.",
        ),
        msg(
          "An order stores the name and note you enter, and for pickup also your email address and phone number. They are erased 30 days later. The dishes and the amount stay.",
        ),
        msg(
          "An account can also keep a usual restaurant, a usual party size and a note. Only you see them, until you use them in a booking or an order. Deleting the account removes them at once, with the contact details of earlier visits.",
        ),
        msg(
          "A waitlist place is erased 7 days after its date, a message after 90 days, and a private dining inquiry after 180 days.",
        ),
        msg(
          "Staff of the restaurant can read these details. Hosts see only part of an email address or phone number. No email or text message is sent from this site.",
        ),
      ]
    : [
        msg(
          "The site does not ask for or store personal details today. The contact and inquiry forms are switched off.",
        ),
      ]),
  msg("There are no analytics, advertising trackers or cookies set by this site."),
  msg(
    "Restaurant, party size, date and time appear in the page address during the booking steps. Your name and contact details never do.",
  ),
  msg(
    "Your browser remembers the language, the restaurant you chose last, the booking or order you opened last, the dishes you picked, your table and any sign-in. Closing the tab forgets all but the language and the sign-in, and signing out forgets that one.",
  ),
  msg("The company hosting the site may keep standard technical logs."),
];

export function PoliciesView() {
  useLanguage();
  const page = usePage("policies");
  const policies = [
    { id: "booking", title: t("Booking"), points: page.booking },
    { id: "cancellation", title: t("Changes and cancellation"), points: page.cancellation },
    { id: "privacy", title: t("Privacy"), points: PRIVACY },
    { id: "demo", title: t("Fictional content"), points: page.fiction },
    { id: "accessibility", title: t("Accessibility"), points: page.accessibility },
  ];
  return (
    <div className="surface-paper gutter-wide grid gap-10 py-12 lg:grid-cols-[4fr_8fr] lg:py-20">
      <div>
        <h1 className="type-title">
          <Words>{page.title}</Words>
        </h1>
        <p className="mt-4 max-w-[40ch] text-lg">
          <Words>{page.intro}</Words>
        </p>
        <nav aria-label={t("Policies")} className="mt-6">
          <ul>
            {policies.map((policy) => (
              <li key={policy.id}>
                <a href={`#${policy.id}`} className="link inline-block py-1.5">
                  {policy.title}
                </a>
              </li>
            ))}
          </ul>
        </nav>
      </div>
      <div className="max-w-[65ch] text-lg leading-relaxed">
        {policies.map((policy) => (
          <section
            key={policy.id}
            id={policy.id}
            aria-labelledby={`${policy.id}-title`}
            className="border-t border-crease py-8 first:border-t-0 first:pt-0"
          >
            <h2 id={`${policy.id}-title`} className="type-heading">
              {policy.title}
            </h2>
            <ul className="mt-4 list-disc space-y-2 pl-5">
              {policy.points.map((point, index) => (
                <li key={index}>
                  <Words>{point}</Words>
                </li>
              ))}
            </ul>
          </section>
        ))}
      </div>
    </div>
  );
}
