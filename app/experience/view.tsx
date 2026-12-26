"use client";

import Link from "next/link";
import { useLanguage, Words } from "@/components/shared/language";
import { Photo } from "@/components/shared/photo";
import { usePage } from "@/lib/api/public-documents";
import { t } from "@/lib/words";

export function ExperienceView() {
  useLanguage();
  const page = usePage("experience");
  return (
    <>
      <Photo id={page.headerPhoto} eager className="h-80 w-full md:h-[min(36rem,58svh)]" />
      <div className="gutter-wide grid gap-6 border-t-2 border-brass py-14 lg:grid-cols-2 lg:gap-20 lg:py-24">
        <h1 className="type-title">
          <Words>{page.title}</Words>
        </h1>
        <p className="max-w-[52ch] self-end text-xl leading-relaxed text-ash">
          <Words>{page.intro}</Words>
        </p>
      </div>

      <section
        aria-labelledby="fire-title"
        className="gutter-wide grid gap-x-6 gap-y-10 pb-20 lg:grid-cols-12 lg:pb-32"
      >
        <Photo
          id={page.producePhoto}
          sizes="(min-width: 1024px) 33vw, 100vw"
          className="h-105 w-full lg:col-span-4 lg:h-125 lg:self-end"
        />
        <div className="self-end lg:col-span-4 lg:px-6">
          <h2 id="fire-title" className="type-heading">
            <Words>{page.fireTitle}</Words>
          </h2>
          <p className="mt-5 text-lg leading-relaxed text-ash">
            <Words>{page.fireText}</Words>
          </p>
        </div>
        <Photo
          id={page.firePhoto}
          sizes="(min-width: 1024px) 33vw, 100vw"
          className="h-105 w-full lg:col-span-4 lg:h-170"
        />
      </section>

      <section aria-labelledby="room-title" className="border-t border-seam">
        <Photo id={page.roomPhoto} className="h-72 w-full md:h-120 lg:h-155" />
        <div className="gutter-wide grid gap-5 border-t-2 border-brass py-14 lg:grid-cols-2 lg:gap-20 lg:py-20">
          <h2 id="room-title" className="type-heading">
            <Words>{page.roomTitle}</Words>
          </h2>
          <div>
            <p className="max-w-[56ch] text-lg leading-relaxed text-ash">
              <Words>{page.roomText}</Words>
            </p>
            <p className="mt-6">
              <Link href="/locations/" className="link text-lg">
                {t("Compare the restaurants")}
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
            <Words>{page.tastingTitle}</Words>
          </h2>
          <p className="mt-5 max-w-[48ch] text-lg leading-relaxed">
            <Words>{page.tastingText}</Words>
          </p>
          <p className="mt-8 flex flex-wrap items-center gap-x-8 gap-y-4">
            <Link href="/reservations/" className="button-ember">
              {t("Reserve a table")}
            </Link>
            <Link href="/menu/#tasting" className="link text-lg">
              {t("See the tasting menu")}
            </Link>
          </p>
        </div>
        <Photo
          id={page.tastingPhoto}
          sizes="(min-width: 1024px) 50vw, 100vw"
          className="h-72 w-full lg:h-full lg:min-h-130"
        />
      </section>
    </>
  );
}
