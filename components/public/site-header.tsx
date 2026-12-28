"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { Wordmark } from "@/components/brand/wordmark";
import { LanguageSwitch, useLanguage } from "@/components/shared/language";
import { msg, t } from "@/lib/words";

const LINKS = [
  { href: "/menu/", label: msg("Menu") },
  { href: "/experience/", label: msg("Experience") },
  { href: "/locations/", label: msg("Locations") },
  { href: "/private-dining/", label: msg("Private dining") },
];

export function SiteHeader({ overlay = false }: { overlay?: boolean }) {
  useLanguage();
  const [open, setOpen] = useState(false);
  const pathname = usePathname();
  const current = (href: string) => (pathname === href ? "page" : undefined);
  const toggle = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    if (!open) return;
    const onKey = (event: KeyboardEvent) => {
      if (event.key !== "Escape") return;
      setOpen(false);
      toggle.current?.focus();
    };
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, [open]);

  return (
    <header
      className={`no-print z-20 text-ivory ${overlay ? "absolute inset-x-0 top-0" : "relative border-b-2 border-brass bg-charcoal"}`}
    >
      <div className="gutter-wide flex min-h-18 items-center justify-between md:min-h-24">
        <Link href="/" className="py-2">
          <Wordmark className="h-7 w-auto md:h-8" />
        </Link>
        <nav aria-label={t("Main")} className="hidden lg:block">
          <ul className="flex items-center gap-9">
            {LINKS.map((link) => (
              <li key={link.href}>
                <Link
                  href={link.href}
                  aria-current={current(link.href)}
                  className="py-3 decoration-1 underline-offset-8 hover:underline aria-[current]:underline"
                >
                  {t(link.label)}
                </Link>
              </li>
            ))}
            <li>
              <Link
                href="/reservations/"
                aria-current={current("/reservations/")}
                className="border-b-2 border-brass py-1 hover:border-ivory"
              >
                {t("Reserve a table")}
              </Link>
            </li>
            <li>
              <LanguageSwitch className="py-3 text-ash decoration-1 underline-offset-8 hover:text-ivory hover:underline" />
            </li>
          </ul>
        </nav>
        <button
          ref={toggle}
          type="button"
          aria-expanded={open}
          aria-controls="mobile-navigation"
          aria-label={open ? t("Close navigation") : t("Open navigation")}
          onClick={() => setOpen(!open)}
          className="-mr-2.5 flex size-12 items-center justify-center lg:hidden"
        >
          <span aria-hidden className="relative block h-4 w-6.5">
            <span
              className={`absolute inset-x-0 border-t-2 ${open ? "top-1.75 rotate-45" : "top-0"}`}
            />
            <span
              className={`absolute inset-x-0 border-t-2 ${open ? "top-1.75 -rotate-45" : "bottom-0"}`}
            />
          </span>
        </button>
      </div>
      <nav
        id="mobile-navigation"
        aria-label={t("Main")}
        hidden={!open}
        className="absolute inset-x-0 top-full border-y border-seam bg-pit lg:hidden"
      >
        <ul className="gutter py-4">
          {[
            ...LINKS,
            { href: "/gallery/", label: t("Gallery") },
            { href: "/reservations/", label: t("Reserve a table") },
          ].map((link) => (
            <li key={link.href}>
              <Link
                href={link.href}
                aria-current={current(link.href)}
                onClick={() => setOpen(false)}
                className="block py-2.5 text-2xl font-medium tracking-tight"
              >
                {t(link.label)}
              </Link>
            </li>
          ))}
          <li>
            <LanguageSwitch className="block min-h-11 py-2.5 text-lg underline underline-offset-4" />
          </li>
        </ul>
      </nav>
    </header>
  );
}
