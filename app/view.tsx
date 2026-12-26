"use client";

import Link from "next/link";
import { PassBooking } from "@/components/booking/pass-booking";
import { CityPicker } from "@/components/public/city-picker";
import { useLanguage, Words } from "@/components/shared/language";
import { Photo } from "@/components/shared/photo";
import { usePage } from "@/lib/api/public-documents";
import { t } from "@/lib/words";

export function HomeView() {
  useLanguage();
  const page = usePage("home");
  const dishes = [
    {
      photo: page.dish1Photo,
      name: page.dish1Name,
      detail: page.dish1Text,
      height: "h-96 lg:h-150",
      order: "col-span-2 lg:col-span-1",
    },
    {
      photo: page.dish2Photo,
      name: page.dish2Name,
      detail: page.dish2Text,
      height: "h-48 sm:h-72 lg:h-96",
      order: "col-span-1",
    },
    {
      photo: page.dish3Photo,
      name: page.dish3Name,
      detail: page.dish3Text,
      height: "h-48 sm:h-72 lg:h-125",
      order: "lg:col-span-1",
    },
  ];
  return (
    <>
      <section className="relative overflow-hidden">
        <div className="hero-settle absolute inset-0">
          <Photo
            id={page.heroPhoto}
            narrowId={page.heroPhoto === "A01" ? "A02" : undefined}
            eager
            className="h-full w-full"
          />
          <div className="absolute inset-0 bg-linear-to-tr from-pit/80 to-transparent to-55%" />
        </div>
        <div className="gutter-wide relative flex min-h-[31rem] flex-col justify-end pt-32 pb-14 text-bone md:min-h-[min(44rem,calc(100svh-11rem))] md:pb-16">
          <h1 className="type-hero max-w-[8em] text-balance">
            <Words>{page.heroTitle}</Words>
          </h1>
          <p className="mt-5 max-w-[30rem] text-lg md:mt-7">
            <Words>{page.heroText}</Words>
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
          id={page.storyPhoto}
          sizes="(min-width: 1024px) 42vw, 100vw"
          className="h-105 w-full lg:col-span-5 lg:h-160"
        />
        <div className="self-end lg:col-span-5 lg:col-start-7">
          <h2 className="type-heading">
            <Words>{page.storyTitle}</Words>
          </h2>
          <p className="mt-5 max-w-[52ch] text-lg leading-relaxed text-ash lg:mt-7">
            <Words>{page.storyText}</Words>
          </p>
          <p className="mt-6">
            <Link href="/menu/" className="link">
              {t("Explore the menu")}
            </Link>
          </p>
        </div>
      </section>

      <section aria-label={t("From the menu")} className="gutter-wide py-16 lg:py-32">
        <ul className="grid grid-cols-2 gap-x-4 lg:grid-cols-[5fr_3fr_4fr] lg:gap-x-6">
          {dishes.map((dish) => (
            <li
              key={dish.order}
              className={`group row-span-2 grid grid-rows-subgrid gap-y-0 ${dish.order}`}
            >
              <Photo
                id={dish.photo}
                sizes="(min-width: 1024px) 33vw, 100vw"
                className={`w-full self-end ${dish.height}`}
              />
              <div className="border-t-2 border-brass pt-3 max-lg:group-first:pb-10 lg:-mr-6 lg:pr-6 lg:group-last:mr-0 lg:group-last:pr-0">
                <h3 className="type-dish">
                  <Words>{dish.name}</Words>
                </h3>
                <p className="mt-1 text-ash">
                  <Words>{dish.detail}</Words>
                </p>
              </div>
            </li>
          ))}
        </ul>
      </section>

      <CityPicker title={page.restaurantsTitle} />

      <section
        id="private-dining"
        className="surface-paper grid lg:grid-cols-[7fr_5fr]"
        aria-labelledby="private-title"
      >
        <Photo
          id={page.privatePhoto}
          sizes="(min-width: 1024px) 50vw, 100vw"
          className="h-72 w-full max-lg:order-2 lg:h-130"
        />
        <div className="gutter self-end py-14 lg:py-20 lg:pl-14">
          <h2 id="private-title" className="type-heading">
            <Words>{page.privateTitle}</Words>
          </h2>
          <p className="mt-5 max-w-[52ch] text-lg">
            <Words>{page.privateText}</Words>
          </p>
          <p className="mt-6">
            <Link href="/private-dining/" className="link text-lg">
              {t("See private dining")}
            </Link>
          </p>
        </div>
      </section>
    </>
  );
}
