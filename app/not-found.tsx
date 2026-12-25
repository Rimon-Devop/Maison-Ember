import Link from "next/link";
import { SiteShell } from "@/components/public/site-shell";

export default function NotFound() {
  return (
    <SiteShell>
      <div className="gutter-wide py-24">
        <h1 className="type-title">This page does not exist</h1>
        <p className="mt-6 text-lg text-ash">
          Go to the{" "}
          <Link href="/" className="link text-ivory">
            home page
          </Link>{" "}
          or{" "}
          <Link href="/menu/" className="link text-ivory">
            read the menu
          </Link>
          .
        </p>
      </div>
    </SiteShell>
  );
}
