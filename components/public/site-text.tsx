"use client";

import { usePage } from "@/lib/api/public-documents";

export function Announcement() {
  const { announcement } = usePage("site");
  if (!announcement) return null;
  return (
    <aside
      aria-label="Announcement"
      className="surface-paper no-print gutter-wide py-3 text-lg font-semibold"
    >
      {announcement}
    </aside>
  );
}

export function FooterText() {
  return <>{usePage("site").footer}</>;
}
