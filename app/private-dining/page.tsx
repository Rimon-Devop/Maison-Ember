import type { Metadata } from "next";
import { Photo } from "@/components/shared/photo";
import { NotConnectedForm } from "@/components/public/not-connected-form";
import { LOCATIONS } from "@/features/demo/locations";
import { SiteShell } from "@/components/public/site-shell";

export const metadata: Metadata = {
  title: "Private dining",
  description: "A private room for ten, exclusive evenings and celebration menus.",
};

const FORMATS = [
  {
    name: "The Hearth Table",
    text: "The private room for up to ten guests, with a seasonal menu to share.",
  },
  {
    name: "After Hours",
    text: "The dining room to yourselves. A manager checks each date, so this is not always possible.",
  },
  {
    name: "Celebration Menu",
    text: "A birthday or anniversary dinner, with special diets reviewed before the menu is set.",
  },
];

export default function PrivateDiningPage() {
  return (
    <SiteShell>
      <Photo id="A05" eager className="h-80 w-full md:h-[min(38rem,62svh)]" />
      <div className="gutter-wide grid gap-6 border-t-2 border-brass py-14 lg:grid-cols-2 lg:gap-20 lg:py-20">
        <h1 className="type-title">Gather around one table</h1>
        <p className="max-w-[54ch] self-end text-xl leading-relaxed text-ash">
          Celebrate a milestone, host a quiet business dinner or plan an evening for a group.
        </p>
      </div>
      <div className="surface-paper gutter-wide grid gap-16 py-14 lg:grid-cols-2 lg:gap-20 lg:py-24">
        <div>
          <h2 className="type-heading">Ways to dine</h2>
          <dl className="mt-6">
            {FORMATS.map((format) => (
              <div key={format.name} className="border-t border-crease py-6">
                <dt className="type-dish">{format.name}</dt>
                <dd className="mt-2 max-w-[52ch] text-lg">{format.text}</dd>
              </div>
            ))}
          </dl>
          <h2 className="type-heading mt-10">How it will work</h2>
          <p className="mt-4 max-w-[56ch] text-lg">
            You send a date and the details. A manager reviews them and replies with what is
            possible. An inquiry is not a booking: the room is yours only once the restaurant
            confirms it.
          </p>
        </div>
        <NotConnectedForm
          title="Send an inquiry"
          notice="This form is switched off for now. Inquiries open once the restaurant system is connected."
          action="Send inquiry"
          fields={[
            { name: "location", label: "Restaurant", options: LOCATIONS.map((l) => l.city) },
            { name: "format", label: "Type of evening", options: FORMATS.map((f) => f.name) },
            { name: "date", label: "Preferred date", type: "date" },
            { name: "guests", label: "Guests", type: "number" },
            { name: "name", label: "Name" },
            { name: "email", label: "Email", type: "email" },
            { name: "details", label: "Anything we should know", long: true },
          ]}
        />
      </div>
    </SiteShell>
  );
}
