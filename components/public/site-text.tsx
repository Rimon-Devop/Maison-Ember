"use client";

import { useLanguage, Words } from "@/components/shared/language";
import { usePage } from "@/lib/api/public-documents";
import { t } from "@/lib/words";

export function Announcement() {
  useLanguage();
  const { announcement } = usePage("site");
  if (!announcement) return null;
  return (
    <aside
      aria-label={t("Announcement")}
      className="surface-paper no-print gutter-wide py-3 text-lg font-semibold"
    >
      <Words>{announcement}</Words>
    </aside>
  );
}

export function FooterText() {
  return <Words>{usePage("site").footer}</Words>;
}
