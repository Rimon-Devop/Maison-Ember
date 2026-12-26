"use client";

import { usePathname } from "next/navigation";
import { useEffect, useState, useSyncExternalStore } from "react";
import {
  ENGLISH,
  getActive,
  isTranslated,
  type Language,
  setActive,
  subscribe,
  t,
} from "@/lib/words";

const CHOICE = "maison-ember-language";

/** Every component that shows words calls this, so it renders again when the language changes. */
export const useLanguage = (): Language =>
  useSyncExternalStore(
    subscribe,
    () => getActive().language,
    () => "en" as const,
  );

function show(language: Language, words: Record<string, string> = {}) {
  setActive(language === "en" ? ENGLISH : { language, words });
  document.documentElement.lang = language;
}

/** The Dutch words are downloaded only by people who ask for them. */
async function apply(language: Language): Promise<void> {
  if (language === "en") show("en");
  else show(language, (await import("@/content/nl.json")).default);
}

function stored(): Language {
  try {
    return localStorage.getItem(CHOICE) === "nl" ? "nl" : "en";
  } catch {
    return "en";
  }
}

/** On the guest pages: brings back the chosen language, and keeps the title of the tab in it. */
export function GuestLanguage() {
  const language = useLanguage();
  const pathname = usePathname();
  useEffect(() => {
    // If the words cannot be loaded, the page stays in English and says so in its lang attribute.
    apply(stored()).catch(() => {});
  }, []);
  useEffect(() => {
    if (language === "en") return;
    let english = document.title;
    let dutch = "";
    const translate = () => {
      if (document.title === dutch) return;
      english = document.title;
      const [name = "", ...rest] = english.split(" | ");
      dutch = [t(name), ...rest].join(" | ");
      if (dutch !== english) document.title = dutch;
    };
    translate();
    const observer = new MutationObserver(translate);
    observer.observe(document.head, { childList: true, subtree: true, characterData: true });
    return () => {
      observer.disconnect();
      if (document.title === dutch) document.title = english;
    };
  }, [language, pathname]);
  return null;
}

/** On the staff pages, which are in English whatever a guest chose. */
export function StaffLanguage() {
  useEffect(() => show("en"), []);
  return null;
}

export function LanguageSwitch({ className = "" }: { className?: string }) {
  const language = useLanguage();
  const next: Language = language === "en" ? "nl" : "en";
  const [failed, setFailed] = useState(false);
  return (
    <>
      <button
        type="button"
        lang={next}
        className={className}
        onClick={() => {
          setFailed(false);
          apply(next).then(
            () => {
              try {
                localStorage.setItem(CHOICE, next);
              } catch {
                // Without storage the choice lasts until the page is loaded again.
              }
            },
            () => setFailed(true),
          );
        }}
      >
        {next === "nl" ? "Nederlands" : "English"}
      </button>
      {failed && <span role="status">Dutch could not be loaded. Try again.</span>}
    </>
  );
}

/** One text for places without a component of their own, such as built page headings. */
export function T({ children }: { children: string }) {
  useLanguage();
  return t(children);
}

/** Text that staff can edit. If nobody has translated it, it is marked as English. */
export function Words({ children }: { children: string }) {
  useLanguage();
  return isTranslated(children) ? t(children) : <span lang="en">{children}</span>;
}
