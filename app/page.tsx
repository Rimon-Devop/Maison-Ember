import Link from "next/link";
import { PassBooking } from "@/components/booking/pass-booking";
import { CityPicker } from "@/components/public/city-picker";
import { SiteShell } from "@/components/public/site-shell";
import { Photo } from "@/components/shared/photo";
import type { PhotoId } from "@/lib/assets";

const DISHES: { photo: PhotoId; name: string; detail: string; height: string; order: string }[] = [
  {
    photo: "A09",
    name: "Wood-fired sea bass",
    detail: "Seasonal greens, preserved lemon",
    height: "h-96 lg:h-150",
    order: "col-span-2 lg:col-span-1",
  },
  {
    photo: "A08",
    name: "Ember-roasted beetroot",
    detail: "Goat cheese, walnut, garden herbs",
    height: "h-48 sm:h-72 lg:h-96",
    order: "",
  },
  {
    photo: "A12",
    name: "Dark chocolate crémeux",
    detail: "Smoked caramel, hazelnut",
    height: "h-48 sm:h-72 lg:h-125",
    order: "",
  },
];

export default function HomePage() {
  return (
    <SiteShell overlayHeader>
      <section className="relative overflow-hidden">
        <div className="hero-settle absolute inset-0">
          <Photo id="A01" narrowId="A02" eager className="h-full w-full" />
          <div className="absolute inset-0 bg-linear-to-tr from-pit/80 to-transparent to-55%" />
        </div>
        <div className="gutter-wide relative flex min-h-[31rem] flex-col justify-end pt-32 pb-14 text-bone md:min-h-[min(44rem,calc(100svh-11rem))] md:pb-16">
          <h1 className="type-hero">
            Where fire
            <br />
            meets finesse.
          </h1>
          <p className="mt-5 max-w-[30rem] text-lg md:mt-7">
            Seasonal ingredients, open-fire cooking and an unhurried evening at the table.
          </p>
        </div>
      </section>
      <div className="bg-pit">
        <div aria-hidden className="pass-line h-0.5 bg-brass" />
        <PassBooking />
      </div>

      <section
        id="experience"
        className="gutter-wide grid gap-x-6 gap-y-8 pt-16 lg:grid-cols-12 lg:pt-32"
      >
        <Photo
          id="A03"
          sizes="(min-width: 1024px) 42vw, 100vw"
          className="h-105 w-full lg:col-span-5 lg:h-160"
        />
        <div className="self-end lg:col-span-5 lg:col-start-7">
          <h2 className="type-heading">The hearth is the starting point</h2>
          <p className="mt-5 max-w-[52ch] text-lg leading-relaxed text-ash lg:mt-7">
            A changing menu brings produce, seafood and carefully prepared cuts together with smoke,
            heat and patient craftsmanship. Every plate is built around the ingredient, not the
            spectacle.
          </p>
          <p className="mt-6">
            <Link href="/menu/" className="link">
              Explore the menu
            </Link>
          </p>
        </div>
      </section>

      <section aria-label="From the menu" className="gutter-wide py-16 lg:py-32">
        <ul className="grid grid-cols-2 gap-x-4 lg:grid-cols-[5fr_3fr_4fr] lg:gap-x-6">
          {DISHES.map((dish) => (
            <li
              key={dish.photo}
              className={`group row-span-2 grid grid-rows-subgrid gap-y-0 ${dish.order}`}
            >
              <Photo
                id={dish.photo}
                sizes="(min-width: 1024px) 33vw, 100vw"
                className={`w-full self-end ${dish.height}`}
              />
              <div className="border-t-2 border-brass pt-3 max-lg:group-first:pb-10 lg:-mr-6 lg:pr-6 lg:group-last:mr-0 lg:group-last:pr-0">
                <h3 className="type-dish">{dish.name}</h3>
                <p className="mt-1 text-ash">{dish.detail}</p>
              </div>
            </li>
          ))}
        </ul>
      </section>

      <CityPicker />

      <section
        id="private-dining"
        className="surface-paper grid lg:grid-cols-[7fr_5fr]"
        aria-labelledby="private-title"
      >
        <Photo
          id="A05"
          sizes="(min-width: 1024px) 50vw, 100vw"
          className="h-72 w-full max-lg:order-2 lg:h-130"
        />
        <div className="gutter self-end py-14 lg:py-20 lg:pl-14">
          <h2 id="private-title" className="type-heading">
            Gather around one table
          </h2>
          <p className="mt-5 max-w-[52ch] text-lg">
            Celebrate a milestone, host a quiet business dinner or plan an evening for a group of up
            to ten.
          </p>
          <p className="mt-6">
            <Link href="/private-dining/" className="link text-lg">
              See private dining
            </Link>
          </p>
        </div>
      </section>
    </SiteShell>
  );
}
