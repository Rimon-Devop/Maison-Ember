"use client";

import { useEffect, useRef, useState } from "react";
import { useLanguage } from "@/components/shared/language";
import { Photo, PhotoCaption } from "@/components/shared/photo";
import { GALLERY_GROUPS, type GalleryGroup, galleryItems } from "@/features/gallery/gallery";
import { t } from "@/lib/words";

export function Gallery({ photos }: { photos: readonly string[] }) {
  useLanguage();
  const all = galleryItems(photos);
  const [group, setGroup] = useState<GalleryGroup | null>(null);
  const [open, setOpen] = useState<number | null>(null);
  const dialog = useRef<HTMLDialogElement>(null);
  const items = group ? all.filter((item) => item.group === group) : all;
  const current = open === null ? undefined : items[open];

  useEffect(() => {
    // The native dialog keeps focus inside, closes on Escape and returns focus afterwards.
    if (current && !dialog.current?.open) dialog.current?.showModal();
  }, [current]);

  const step = (by: number) =>
    setOpen((index) => (index === null ? null : (index + by + items.length) % items.length));

  return (
    <>
      <div role="group" aria-label={t("Show photographs of")} className="flex flex-wrap gap-x-7">
        {[null, ...GALLERY_GROUPS].map((value) => (
          <button
            key={value ?? "all"}
            type="button"
            aria-pressed={group === value}
            onClick={() => setGroup(value)}
            className="min-h-11 text-lg text-ash hover:text-ivory aria-pressed:text-ivory aria-pressed:underline aria-pressed:decoration-brass aria-pressed:decoration-2 aria-pressed:underline-offset-8"
          >
            {t(value ?? "Everything")}
          </button>
        ))}
      </div>
      <p role="status" className="sr-only">
        {t("{n} photographs", { n: items.length })}
      </p>
      <ul className="mt-6 flex flex-wrap gap-3 lg:gap-4">
        {items.map((item, index) => (
          <li
            key={item.id}
            style={{
              flexGrow: item.ratio,
              flexBasis: `calc(${item.ratio} * var(--row))`,
              // Rows fill the width, but a short filtered row must not blow up.
              maxWidth: `calc(${item.ratio} * var(--row) * 2)`,
            }}
            className="[--row:11rem] sm:[--row:15rem] lg:[--row:21rem]"
          >
            <button type="button" onClick={() => setOpen(index)} className="block w-full">
              <span className="sr-only">{t("Enlarge:")} </span>
              <span className="block" style={{ aspectRatio: item.ratio }}>
                <Photo
                  id={item.id}
                  sizes="(min-width: 1024px) 40vw, (min-width: 640px) 50vw, 100vw"
                  className="h-full w-full"
                />
              </span>
            </button>
          </li>
        ))}
      </ul>

      <dialog
        ref={dialog}
        aria-label={t("Photograph")}
        onClose={() => setOpen(null)}
        onKeyDown={(event) => {
          if (event.key === "ArrowRight") step(1);
          if (event.key === "ArrowLeft") step(-1);
        }}
        className="m-0 h-dvh max-h-none w-screen max-w-none bg-pit text-ivory"
      >
        {current && open !== null && (
          <div className="flex h-full flex-col">
            <div className="gutter flex min-h-16 items-center justify-between gap-4">
              <p className="tabular-nums">
                {t("{n} of {items}", { n: open + 1, items: items.length })}
              </p>
              <button
                type="button"
                onClick={() => dialog.current?.close()}
                className="link min-h-11 px-2"
              >
                {t("Close")}
              </button>
            </div>
            <div className="flex min-h-0 flex-1 items-center justify-center px-4">
              <div
                className="max-h-full max-w-full"
                style={{
                  aspectRatio: current.ratio,
                  width: `min(100%, calc((100dvh - 11rem) * ${current.ratio}))`,
                }}
              >
                <Photo id={current.id} eager className="h-full w-full" />
              </div>
            </div>
            <div className="gutter flex min-h-28 items-center justify-between gap-6 py-4">
              <p aria-live="polite">
                <PhotoCaption id={current.id} />
              </p>
              <p className="flex shrink-0 gap-3">
                <button type="button" onClick={() => step(-1)} className="link min-h-11 px-2">
                  {t("Previous")}
                </button>
                <button type="button" onClick={() => step(1)} className="link min-h-11 px-2">
                  {t("Next")}
                </button>
              </p>
            </div>
          </div>
        )}
      </dialog>
    </>
  );
}
