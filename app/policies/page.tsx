import type { Metadata } from "next";
import type { ReactNode } from "react";
import { SiteShell } from "@/components/public/site-shell";
import { BACKEND_READY } from "@/lib/api/client";

export const metadata: Metadata = {
  title: "Policies",
  description: "Sample booking, cancellation, privacy and accessibility policies.",
};

const POLICIES: { id: string; title: string; points: ReactNode[] }[] = [
  {
    id: "booking",
    title: "Booking",
    points: [
      "These rules describe the planned booking system. Booking is not connected yet.",
      "Online booking is for one to six guests, up to 45 days ahead and no later than two hours before arrival.",
      "Larger groups use a private dining inquiry. An inquiry is not a booking.",
      "All times are local to the restaurant.",
    ],
  },
  {
    id: "cancellation",
    title: "Changes and cancellation",
    points: [
      "You will be able to change or cancel online until 24 hours before your table.",
      "Inside 24 hours, only the restaurant can change a booking. If you book that late, you will not be able to cancel online.",
      "No real payment or deposit is ever taken on this site.",
    ],
  },
  {
    id: "privacy",
    title: "Privacy",
    points: [
      ...(BACKEND_READY
        ? [
            "An account stores your email address, a scrambled form of your password and the name you enter.",
            "A staff invitation stores the invited name and email address. They are deleted 30 days after the invitation ends.",
            "A staff demo stores only what you change in it, for up to two hours. Use invented names there.",
            "The contact and inquiry forms are switched off.",
          ]
        : [
            "The site does not ask for or store personal details today. The contact and inquiry forms are switched off.",
          ]),
      "There are no analytics, advertising trackers or cookies set by this site.",
      "Restaurant, party size and date appear in the page address when you try the booking steps. They are not saved by us.",
      "The restaurant you chose last, and any sign-in, are remembered in your browser. Closing the tab forgets the restaurant, and signing out forgets the sign-in.",
      "The company hosting the site may keep standard technical logs.",
    ],
  },
  {
    id: "demo",
    title: "Fictional content",
    points: [
      "Maison Ember, its restaurants, dishes, prices and staff data are invented.",
      "Allergen details are samples. Do not use them to make a decision about food.",
    ],
  },
  {
    id: "accessibility",
    title: "Accessibility",
    points: [
      "We design and test towards WCAG 2.2 level AA. This is a target, not a certificate.",
      "The site works by keyboard and respects your reduced-motion setting.",
      "Testing with screen readers and on physical phones has not been done yet.",
    ],
  },
];

export default function PoliciesPage() {
  return (
    <SiteShell>
      <div className="surface-paper gutter-wide grid gap-10 py-12 lg:grid-cols-[4fr_8fr] lg:py-20">
        <div>
          <h1 className="type-title">Policies</h1>
          <p className="mt-4 max-w-[40ch] text-lg">
            Sample policies for a fictional restaurant. They are not legal advice.
          </p>
          <nav aria-label="Policies" className="mt-6">
            <ul>
              {POLICIES.map((policy) => (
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
          {POLICIES.map((policy) => (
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
                  <li key={index}>{point}</li>
                ))}
              </ul>
            </section>
          ))}
        </div>
      </div>
    </SiteShell>
  );
}
