import type { Metadata } from "next";
import Link from "next/link";
import { Photo } from "@/components/shared/photo";
import { SiteShell } from "@/components/public/site-shell";

export const metadata: Metadata = {
  title: "Dining experience",
  description: "How Maison Ember cooks over an open hearth, and what an evening looks like.",
};

export default function ExperiencePage() {
  return (
    <SiteShell>
      <Photo id="A06" eager className="h-80 w-full md:h-[min(36rem,58svh)]" />
      <div className="gutter-wide grid gap-6 border-t-2 border-brass py-14 lg:grid-cols-2 lg:gap-20 lg:py-24">
        <h1 className="type-title">Cook with care. Give the evening room.</h1>
        <p className="max-w-[52ch] self-end text-xl leading-relaxed text-ash">
          From the first ember to the final course, our approach is simple: cook with care, serve
          with warmth and give the evening room to unfold.
        </p>
      </div>

      <section
        aria-labelledby="fire-title"
        className="gutter-wide grid gap-x-6 gap-y-10 pb-20 lg:grid-cols-12 lg:pb-32"
      >
        <Photo
          id="A07"
          sizes="(min-width: 1024px) 33vw, 100vw"
          className="h-105 w-full lg:col-span-4 lg:h-125 lg:self-end"
        />
        <div className="self-end lg:col-span-4 lg:px-6">
          <h2 id="fire-title" className="type-heading">
            Ingredients first, then fire
          </h2>
          <p className="mt-5 text-lg leading-relaxed text-ash">
            The menu changes with what arrives. Roots go into the embers, fish cooks on the grate
            above them, and beef rests beside the heat until it is ready. The smoke should season a
            plate, never cover it.
          </p>
        </div>
        <Photo
          id="A03"
          sizes="(min-width: 1024px) 33vw, 100vw"
          className="h-105 w-full lg:col-span-4 lg:h-170"
        />
      </section>

      <section aria-labelledby="room-title" className="border-t border-seam">
        <Photo id="A18" className="h-72 w-full md:h-120 lg:h-155" />
        <div className="gutter-wide grid gap-5 border-t-2 border-brass py-14 lg:grid-cols-2 lg:gap-20 lg:py-20">
          <h2 id="room-title" className="type-heading">
            A room that faces the hearth
          </h2>
          <div>
            <p className="max-w-[56ch] text-lg leading-relaxed text-ash">
              In London, forty-four seats look towards the kitchen. Oak, plaster and low light keep
              the attention on the table. A private room next door seats ten.
            </p>
            <p className="mt-6">
              <Link href="/locations/" className="link text-lg">
                Compare the three restaurants
              </Link>
            </p>
          </div>
        </div>
      </section>

      <section
        aria-labelledby="tasting-title"
        className="surface-paper grid lg:grid-cols-[5fr_7fr]"
      >
        <div className="gutter self-center py-14 lg:py-20 lg:pr-14 3xl:pl-[calc((100vw-105rem)/2)]">
          <h2 id="tasting-title" className="type-heading">
            The Hearth Experience
          </h2>
          <p className="mt-5 max-w-[48ch] text-lg leading-relaxed">
            Five seasonal courses, served to the whole table and booked in advance. Tell us about
            allergies or diets when you book, so the kitchen can say what it can adapt.
          </p>
          <p className="mt-8 flex flex-wrap items-center gap-x-8 gap-y-4">
            <Link href="/reservations/" className="button-ember">
              Reserve a table
            </Link>
            <Link href="/menu/#tasting" className="link text-lg">
              See the tasting menu
            </Link>
          </p>
        </div>
        <Photo
          id="A14"
          sizes="(min-width: 1024px) 50vw, 100vw"
          className="h-72 w-full lg:h-full lg:min-h-130"
        />
      </section>
    </SiteShell>
  );
}
