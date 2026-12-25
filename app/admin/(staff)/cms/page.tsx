import type { Metadata } from "next";
import { CmsPage } from "@/components/dashboard/cms-page";

export const metadata: Metadata = {
  title: "Website editor",
  description: "Text and photographs of the public website.",
};

export default function Page() {
  return <CmsPage />;
}
