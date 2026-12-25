import type { ReactNode } from "react";
import { NotConnectedForm } from "@/components/public/not-connected-form";
import { SiteShell } from "@/components/public/site-shell";
import { BACKEND_READY } from "@/lib/api/client";

/** Shared frame for account pages. Without a backend it shows a form that is openly switched off. */
export function AccountPage({
  title,
  intro,
  children,
}: {
  title: string;
  intro: ReactNode;
  children: ReactNode;
}) {
  return (
    <SiteShell>
      <div className="surface-paper gutter-wide grid min-h-[60svh] content-start gap-14 py-12 lg:grid-cols-2 lg:gap-20 lg:py-20">
        <div>
          <h1 className="type-title">{title}</h1>
          <div className="mt-5 max-w-[52ch] text-lg leading-relaxed">{intro}</div>
        </div>
        {BACKEND_READY ? (
          children
        ) : (
          <NotConnectedForm
            title="Sign in"
            notice="Accounts are not open yet. Please do not enter a real password anywhere on this site."
            action="Sign in"
            fields={[
              { name: "email", label: "Email", type: "email" },
              { name: "password", label: "Password", type: "password" },
            ]}
          />
        )}
      </div>
    </SiteShell>
  );
}
