"use client";

import Link from "next/link";
import { NotConnectedForm } from "@/components/public/not-connected-form";
import { usePublicLocations } from "@/lib/api/public";
import { usePage } from "@/lib/api/public-documents";

export function ContactView() {
  const page = usePage("contact");
  const { locations } = usePublicLocations();
  return (
    <>
      <div className="gutter-wide py-12 lg:py-20">
        <h1 className="type-title">{page.title}</h1>
        <p className="mt-4 max-w-[60ch] text-lg text-ash">
          {page.intro}{" "}
          <Link href="/locations/" className="link">
            Opening hours
          </Link>
        </p>
      </div>
      <div className="surface-paper gutter-wide grid gap-16 py-14 lg:grid-cols-2 lg:gap-20 lg:py-24">
        <section aria-labelledby="questions">
          <h2 id="questions" className="type-heading">
            Common questions
          </h2>
          <dl className="mt-6">
            {page.questions.map(({ title, text }) => (
              <div key={title} className="border-t border-crease py-5">
                <dt className="text-lg font-semibold">{title}</dt>
                <dd className="mt-1 max-w-[58ch] text-lg">{text}</dd>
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
              options: ["Any", ...locations.map((l) => l.city)],
            },
            { name: "message", label: "Message", long: true },
          ]}
        />
      </div>
    </>
  );
}
