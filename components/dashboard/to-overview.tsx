"use client";

import { useRouter } from "next/navigation";
import { useEffect } from "react";

/** Older links to /admin/ arrive at the overview. */
export function ToOverview() {
  const router = useRouter();
  useEffect(() => router.replace("/admin/access/"), [router]);
  return null;
}
