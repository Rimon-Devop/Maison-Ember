"use client";

import { BACKEND_READY } from "@/lib/api/client";
import { usePage } from "@/lib/api/public-documents";

/**
 * Describes what the software stores, so it changes with the code and not in the website editor.
 */
const PRIVACY = [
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
];

export function PoliciesView() {
  const page = usePage("policies");
  const policies = [
    { id: "booking", title: "Booking", points: page.booking },
    { id: "cancellation", title: "Changes and cancellation", points: page.cancellation },
    { id: "privacy", title: "Privacy", points: PRIVACY },
    { id: "demo", title: "Fictional content", points: page.fiction },
    { id: "accessibility", title: "Accessibility", points: page.accessibility },
  ];
  return (
    <div className="surface-paper gutter-wide grid gap-10 py-12 lg:grid-cols-[4fr_8fr] lg:py-20">
      <div>
        <h1 className="type-title">{page.title}</h1>
        <p className="mt-4 max-w-[40ch] text-lg">{page.intro}</p>
        <nav aria-label="Policies" className="mt-6">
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
                <li key={index}>{point}</li>
              ))}
            </ul>
          </section>
        ))}
      </div>
    </div>
  );
}
