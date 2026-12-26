"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useRef,
  useState,
  type ReactNode,
} from "react";
import { Wordmark } from "@/components/brand/wordmark";
import { StaffLanguage } from "@/components/shared/language";
import { ErrorNote, useAction } from "@/components/shared/use-action";
import { BACKEND_READY } from "@/lib/api/client";
import { toApiError } from "@/lib/api/errors";
import { signInForDemo, signOut, useSession } from "@/lib/api/session";
import {
  type Branch,
  type Demo,
  endDemo,
  getAccess,
  getDemo,
  getSecondStep,
  startDemo,
} from "@/lib/api/staff";
import { PLANNED } from "./modules";
import { SecondStep } from "./second-step";

interface Workspace {
  /** Every restaurant this person works at, with their role there. */
  branches: Branch[];
  branch: Branch;
  choose: (slug: string) => void;
  demo: Demo | null;
  /** Rises after every change, so lists know when to load again. */
  version: number;
  refresh: () => Promise<void>;
  /** Runs a change, then loads the current rights and lists. */
  change: (action: () => Promise<unknown>) => Promise<void>;
}

const Context = createContext<Workspace | null>(null);

export function useWorkspace(): Workspace {
  const value = useContext(Context);
  if (!value) throw new Error("useWorkspace needs StaffWorkspace");
  return value;
}

export const can = (branch: Branch, capability: string) => branch.capabilities.includes(capability);

const CHOICE = "maison-ember-restaurant";

/** Shared frame of the staff pages. It stays mounted while people move between them. */
export function StaffWorkspace({ children }: { children: ReactNode }) {
  if (BACKEND_READY) return <Connected>{children}</Connected>;
  return (
    <Frame>
      <h1 className="text-2xl font-bold">Staff access</h1>
      <p className="mt-4 max-w-[60ch] border-l-3 border-ember pl-4">
        The staff area is not connected in this copy of the site, so nobody can sign in here.
      </p>
    </Frame>
  );
}

function Frame({
  header,
  nav,
  children,
}: {
  header?: ReactNode;
  nav?: ReactNode;
  children: ReactNode;
}) {
  const menu = useRef<HTMLDetailsElement>(null);
  const pathname = usePathname();
  useEffect(() => {
    if (menu.current) menu.current.open = false;
  }, [pathname]);

  return (
    <div
      className={`surface-staff min-h-svh ${nav ? "lg:grid lg:grid-cols-[15rem_minmax(0,1fr)]" : ""}`}
    >
      <StaffLanguage />
      <a
        href="#main"
        className="sr-only z-30 bg-white px-4 py-3 focus:not-sr-only focus:absolute focus:top-2 focus:left-2"
      >
        Skip to content
      </a>
      {nav && (
        <aside
          aria-label="Staff sections"
          className="no-print hidden border-r border-hairline bg-white px-4 py-5 lg:block"
        >
          <Link href="/" className="inline-block py-1">
            <Wordmark className="h-6 w-auto" />
          </Link>
          <nav aria-label="Staff" className="mt-5">
            {nav}
          </nav>
        </aside>
      )}
      <div className="min-w-0">
        <header className="no-print border-b border-hairline bg-white">
          <div className="flex flex-wrap items-center justify-between gap-x-8 gap-y-2 px-4 py-3 md:px-7">
            <Link href="/" className={`py-2 ${nav ? "lg:hidden" : ""}`}>
              <Wordmark className="h-6 w-auto" />
            </Link>
            {header}
            {nav && (
              <details ref={menu} className="w-full lg:hidden">
                <summary className="flex min-h-11 items-center font-semibold underline underline-offset-4">
                  Staff sections
                </summary>
                <nav aria-label="Staff" className="pb-3">
                  {nav}
                </nav>
              </details>
            )}
          </div>
        </header>
        <main id="main" tabIndex={-1} className="max-w-[78rem] px-4 py-7 outline-none md:px-7">
          {children}
        </main>
      </div>
    </div>
  );
}

function Navigation({ branch }: { branch: Branch }) {
  const pathname = usePathname();
  const pages = [
    ["/admin/access/", "Overview", true],
    ["/admin/reservations/", "Reservations", can(branch, "floor.read")],
    ["/admin/floor/", "Floor", can(branch, "floor.read")],
    ["/admin/waitlist/", "Waitlist", can(branch, "reservations.write")],
    ["/admin/orders/", "Orders", can(branch, "orders.write")],
    ["/admin/pos/", "Till", can(branch, "orders.write")],
    ["/admin/kitchen/", "Kitchen", can(branch, "kitchen.read")],
    ["/admin/payments/", "Payments", can(branch, "tender.write")],
    ["/admin/offers/", "Offers and vouchers", can(branch, "vouchers.write")],
    ["/admin/inventory/", "Stock", can(branch, "stock_reports.read")],
    ["/admin/suppliers/", "Suppliers", can(branch, "stock.write")],
    ["/admin/events/", "Inquiries", can(branch, "events.write")],
    ["/admin/notifications/", "Messages to guests", can(branch, "guest_contact.read")],
    ["/admin/locations/", "All restaurants", branch.role === "owner"],
    ["/admin/settings/", "Restaurant settings", true],
    ["/admin/ordering/", "Ordering", can(branch, "branch.write")],
    ["/admin/menu/", "Menu", true],
    ["/admin/cms/", "Website", true],
    ["/admin/staff/", "Staff", can(branch, "staff.manage")],
    ["/admin/activity/", "Changes", can(branch, "audit.read")],
  ] as const;
  return (
    <>
      <ul>
        {pages
          .filter(([, , allowed]) => allowed)
          .map(([href, label]) => {
            const current = pathname === href;
            return (
              <li key={href}>
                <Link
                  href={href}
                  aria-current={current ? "page" : undefined}
                  className={`flex min-h-11 items-center rounded-control px-3 font-semibold ${current ? "bg-charcoal text-white" : "hover:bg-paper"}`}
                >
                  {label}
                </Link>
              </li>
            );
          })}
      </ul>
      <p className="mt-6 text-stone">Planned, not built yet:</p>
      {PLANNED.map(([group, items]) => (
        <div key={group} className="mt-3">
          <h2 className="font-semibold">{group}</h2>
          <p className="text-stone">{items.join(", ")}</p>
        </div>
      ))}
    </>
  );
}

function Connected({ children }: { children: ReactNode }) {
  const session = useSession();
  if (session.status === "loading") {
    return (
      <Frame>
        <h1 className="text-2xl font-bold">Staff access</h1>
        <p role="status" className="mt-4">
          Checking your access
        </p>
      </Frame>
    );
  }
  if (session.status === "signed-out") return <Welcome />;
  // The key drops everything on screen when a different person signs in.
  return (
    <SignedIn key={session.user.id} isDemo={session.user.isDemo}>
      {children}
    </SignedIn>
  );
}

/** Signing in opens the workspace at once, so it waits here until the demo itself is ready. */
let starting: Promise<unknown> | null = null;

function StartDemo({ onStarted }: { onStarted?: () => Promise<void> }) {
  const { run, busy, error } = useAction();
  return (
    <div className="grid justify-items-start gap-4">
      <ErrorNote error={error} />
      <button
        type="button"
        disabled={busy}
        className="button-ember"
        onClick={() =>
          void run(async () => {
            if (onStarted) {
              await startDemo();
              await onStarted();
              return;
            }
            starting = signInForDemo().then(startDemo);
            await starting.finally(() => (starting = null));
          })
        }
      >
        {busy ? "Preparing your demo" : "Start a private demo"}
      </button>
    </div>
  );
}

function Welcome() {
  return (
    <Frame>
      <h1 className="text-2xl font-bold">Staff access</h1>
      <div className="mt-6 grid max-w-[60rem] gap-10 md:grid-cols-2">
        <section aria-labelledby="demo-title">
          <h2 id="demo-title" className="text-lg font-semibold">
            Try it as a visitor
          </h2>
          <p className="mt-2 mb-5 max-w-[46ch]">
            You get your own temporary copy of the restaurants for two hours. Every name in it is
            invented, and nobody else can see your changes.
          </p>
          <StartDemo />
        </section>
        <section aria-labelledby="staff-title">
          <h2 id="staff-title" className="text-lg font-semibold">
            Work here already?
          </h2>
          <p className="mt-2 mb-5 max-w-[46ch]">
            Sign in with your account, then come back to this page.
          </p>
          <Link href="/account/" className="link inline-flex min-h-11 items-center">
            Sign in
          </Link>
        </section>
      </div>
    </Frame>
  );
}

interface Loaded {
  branches: Branch[];
  demo: Demo | null;
  step: "none" | "setup" | "verify";
}

function SignedIn({ isDemo, children }: { isDemo: boolean; children: ReactNode }) {
  const [loaded, setLoaded] = useState<Loaded | null>(null);
  const [chosen, setChosen] = useState(() => sessionStorage.getItem(CHOICE) ?? "");
  const [version, setVersion] = useState(0);
  const load = useAction();
  const leave = useAction();
  const { run } = load;

  const refresh = useCallback(async () => {
    await starting;
    const [branches, demo, step] = await Promise.all([
      getAccess(),
      isDemo ? getDemo() : null,
      isDemo ? ("none" as const) : getSecondStep(),
    ]);
    setLoaded({ branches, demo, step });
    setVersion((current) => current + 1);
  }, [isDemo]);

  const change = useCallback(
    async (action: () => Promise<unknown>) => {
      try {
        await action();
      } catch (cause) {
        // Rights may have changed since the page loaded. Show the current ones.
        const { code } = toApiError(cause);
        if (code === "forbidden" || code === "not_found") await refresh().catch(() => {});
        throw cause;
      }
      await refresh();
    },
    [refresh],
  );

  useEffect(() => {
    void run(refresh);
    // Someone may have changed this person's role while the tab was in the background.
    const onVisible = () => {
      if (document.visibilityState === "visible") void run(refresh);
    };
    document.addEventListener("visibilitychange", onVisible);
    return () => document.removeEventListener("visibilitychange", onVisible);
    // eslint-disable-next-line react-hooks/exhaustive-deps -- `run` changes on every render
  }, [refresh]);

  const choose = useCallback((slug: string) => {
    sessionStorage.setItem(CHOICE, slug);
    setChosen(slug);
  }, []);

  const branches = loaded?.branches ?? [];
  const branch = branches.find((item) => item.slug === chosen) ?? branches[0];
  const demo = loaded?.demo ?? null;

  const header = (
    <>
      <button
        type="button"
        disabled={leave.busy}
        onClick={() =>
          void leave.run(async () => {
            if (demo) await endDemo();
            sessionStorage.removeItem(CHOICE);
            await signOut();
          })
        }
        className="link min-h-11 lg:order-last"
      >
        {demo ? "End demo" : "Sign out"}
      </button>
      {branch && (
        <div className="flex w-full min-w-0 items-center gap-3 lg:w-auto">
          <label htmlFor="restaurant">Restaurant</label>
          <select
            id="restaurant"
            value={branch.slug}
            onChange={(event) => choose(event.target.value)}
            className="min-h-11 min-w-0 flex-1 rounded-control border border-stone bg-white px-3"
          >
            {branches.map((item) => (
              <option key={item.slug} value={item.slug}>
                {item.city}, {item.name}
              </option>
            ))}
          </select>
        </div>
      )}
    </>
  );

  if (loaded && branch) {
    return (
      <Context value={{ branches, branch, choose, demo, version, refresh, change }}>
        <Frame header={header} nav={<Navigation branch={branch} />}>
          <div className="mb-5 empty:hidden">
            {(load.error ?? leave.error) && <ErrorNote error={load.error ?? leave.error} />}
          </div>
          {children}
        </Frame>
      </Context>
    );
  }
  return (
    <Frame header={header}>
      <h1 className="text-2xl font-bold">Staff access</h1>
      <div className="mt-4 grid max-w-[60ch] gap-5">
        <ErrorNote error={load.error ?? leave.error} />
        {load.error && (
          <button
            type="button"
            onClick={() => void run(refresh)}
            className="link min-h-11 justify-self-start"
          >
            Try again
          </button>
        )}
        {!loaded && !load.error && <p role="status">Loading your access</p>}
        {loaded && loaded.step !== "none" && <SecondStep step={loaded.step} onDone={refresh} />}
        {loaded?.step === "none" && (
          <>
            <p>
              {isDemo
                ? "No demo is running. It may have reached its two-hour limit."
                : "Your account has no staff access. An owner or manager has to invite you to a restaurant."}
            </p>
            {isDemo && <StartDemo onStarted={refresh} />}
          </>
        )}
      </div>
    </Frame>
  );
}

/** Shown when a page's tools are not part of the current role. */
export function NotForRole({ title, who }: { title: string; who: string }) {
  return (
    <>
      <h1 className="text-2xl font-bold">{title}</h1>
      <p className="mt-4">{who}</p>
    </>
  );
}
