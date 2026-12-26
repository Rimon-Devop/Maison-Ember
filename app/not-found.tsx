import Link from "next/link";
import { T } from "@/components/shared/language";
import { SiteShell } from "@/components/public/site-shell";

export default function NotFound() {
  return (
    <SiteShell>
      <div className="gutter-wide py-24">
        <h1 className="type-title">
          <T>This page does not exist</T>
        </h1>
        <p className="mt-6 text-lg text-ash">
          <T>Go to the</T>{" "}
          <Link href="/" className="link text-ivory">
            <T>home page</T>
          </Link>{" "}
          <T>or</T>{" "}
          <Link href="/menu/" className="link text-ivory">
            <T>read the menu</T>
          </Link>
          .
        </p>
      </div>
    </SiteShell>
  );
}
