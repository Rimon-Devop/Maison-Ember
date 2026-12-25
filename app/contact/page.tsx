import type { Metadata } from "next";
import Link from "next/link";
import type { ReactNode } from "react";
import { NotConnectedForm } from "@/components/public/not-connected-form";
import { HOURS_TEXT, LOCATIONS } from "@/features/demo/locations";
import { SiteShell } from "@/components/public/site-shell";

export const metadata: Metadata = {
  title: "Contact and questions",
  description: "Opening hours and answers to common questions about Maison Ember.",
};

const QUESTIONS: [question: string, answer: ReactNode][] = [
  [
    "Can I book a table here?",
    "Not yet. You can try the first two steps, but the times are samples and nothing is reserved.",
  ],
  [
    "How large a group can book online?",
    <>
      Up to six guests. For more, see{" "}
      <Link href="/private-dining/" className="link">
        private dining
      </Link>
      .
    </>,
  ],
  [
    "Can you cater for allergies?",
    "The menu lists sample allergens and says when they are not verified. In a real restaurant, always ask staff. Cross-contact cannot be ruled out.",
  ],
  [
    "Are the menus the same in every city?",
    "The dishes are shared for now. Prices, currency and what is available differ by restaurant.",
  ],
  ["Who made this site?", "It is an independent portfolio concept by Sikder Creative Agency."],
];

export default function ContactPage() {
  return (
    <SiteShell>
      <div className="gutter-wide py-12 lg:py-20">
        <h1 className="type-title">Contact and questions</h1>
        <p className="mt-4 max-w-[60ch] text-lg text-ash">
          Maison Ember is fictional, so there is no phone number or address. All three restaurants
          share the same sample hours: {HOURS_TEXT}, local time.
        </p>
      </div>
      <div className="surface-paper gutter-wide grid gap-16 py-14 lg:grid-cols-2 lg:gap-20 lg:py-24">
        <section aria-labelledby="questions">
          <h2 id="questions" className="type-heading">
            Common questions
          </h2>
          <dl className="mt-6">
            {QUESTIONS.map(([question, answer]) => (
              <div key={question} className="border-t border-crease py-5">
                <dt className="text-lg font-semibold">{question}</dt>
                <dd className="mt-1 max-w-[58ch] text-lg">{answer}</dd>
              </div>
            ))}
          </dl>
        </section>
        <NotConnectedForm
          title="Send a message"
          notice="This form is switched off for now. Messages open once the restaurant system is connected."
          action="Send message"
          fields={[
            { name: "name", label: "Name" },
            { name: "email", label: "Email", type: "email" },
            {
              name: "location",
              label: "Restaurant",
              options: ["Any", ...LOCATIONS.map((l) => l.city)],
            },
            { name: "message", label: "Message", long: true },
          ]}
        />
      </div>
    </SiteShell>
  );
}
