"use client";

import { NotConnectedForm } from "@/components/public/not-connected-form";
import { Photo } from "@/components/shared/photo";
import { usePublicLocations } from "@/lib/api/public";
import { usePage } from "@/lib/api/public-documents";

export function PrivateDiningView() {
  const page = usePage("private-dining");
  const { locations } = usePublicLocations();
  return (
    <>
      <Photo id={page.headerPhoto} eager className="h-80 w-full md:h-[min(38rem,62svh)]" />
      <div className="gutter-wide grid gap-6 border-t-2 border-brass py-14 lg:grid-cols-2 lg:gap-20 lg:py-20">
        <h1 className="type-title">{page.title}</h1>
        <p className="max-w-[54ch] self-end text-xl leading-relaxed text-ash">{page.intro}</p>
      </div>
      <div className="surface-paper gutter-wide grid gap-16 py-14 lg:grid-cols-2 lg:gap-20 lg:py-24">
        <div>
          <h2 className="type-heading">{page.formatsTitle}</h2>
          <dl className="mt-6">
            {page.formats.map((format) => (
              <div key={format.title} className="border-t border-crease py-6">
                <dt className="type-dish">{format.title}</dt>
                <dd className="mt-2 max-w-[52ch] text-lg">{format.text}</dd>
              </div>
            ))}
          </dl>
          <h2 className="type-heading mt-10">{page.processTitle}</h2>
          <p className="mt-4 max-w-[56ch] text-lg">{page.processText}</p>
        </div>
        <NotConnectedForm
          title="Send an inquiry"
          notice="This form is switched off for now. Inquiries open once the restaurant system is connected."
          action="Send inquiry"
          fields={[
            { name: "location", label: "Restaurant", options: locations.map((l) => l.city) },
            { name: "format", label: "Type of evening", options: page.formats.map((f) => f.title) },
            { name: "date", label: "Preferred date", type: "date" },
            { name: "guests", label: "Guests", type: "number" },
            { name: "name", label: "Name" },
            { name: "email", label: "Email", type: "email" },
            { name: "details", label: "Anything we should know", long: true },
          ]}
        />
      </div>
    </>
  );
}
