"use client";

import Link from "next/link";
import { useCallback, useEffect, useState, type ReactNode } from "react";
import { Wordmark } from "@/components/brand/wordmark";
import { ErrorNote, useAction } from "@/components/shared/use-action";
import { BACKEND_READY } from "@/lib/api/client";
import { signInForDemo, signOut, useSession } from "@/lib/api/session";
import {
  type AuditEvent,
  type Branch,
  BRANCH_ROLES,
  type BranchRole,
  type Demo,
  endDemo,
  getAccess,
  getDemo,
  listAudit,
  listStaff,
  resetDemo,
  type Role,
  ROLES,
  setStaffRole,
  type StaffMember,
  startDemo,
  switchDemoRole,
} from "@/lib/api/staff";

const ROLE_NAMES: Record<Role, string> = {
  owner: "Owner",
  manager: "Manager",
  host: "Host",
  server: "Server",
  cashier: "Cashier",
  kitchen: "Kitchen",
  inventory: "Inventory",
  content: "Content editor",
};

/** Plain words for each capability. The list on screen comes from the server. */
const CAPABILITY_NAMES: Record<string, string> = {
  "branch.read": "See the restaurant's details",
  "branch.write": "Change the restaurant's details",
  "staff.manage": "Manage staff roles",
  "reservations.write": "Manage reservations, floor and waitlist",
  "floor.read": "See the floor",
  "guest_contact.read": "See guest contact details",
  "guest_contact.read_minimal": "See the guest details needed at the door",
  "events.write": "Manage private dining inquiries",
  "events.quote": "Send private dining quotes",
  "content.read": "See the menu and website content",
  "content.write": "Edit the menu and website content",
  "orders.write": "Take and change orders",
  "kitchen.read": "See kitchen tickets",
  "kitchen.write": "Update kitchen tickets",
  "tender.write": "Take simulated payments",
  "refund.write": "Give simulated refunds",
  "stock.write": "Manage stock and purchasing",
  "stock_reports.read": "See stock reports",
  "vouchers.write": "Manage vouchers and offers",
  "vouchers.redeem": "Accept vouchers",
  "reports.read": "See reports and exports",
  "audit.read": "See the record of changes",
};

export function StaffAccess() {
  return BACKEND_READY ? (
    <Connected />
  ) : (
    <Frame>
      <h1 className="text-2xl font-bold">Staff access</h1>
      <p className="mt-4 max-w-[60ch] border-l-3 border-ember pl-4">
        The staff area is not connected in this copy of the site, so nobody can sign in here.
      </p>
      <p className="mt-5">
        <Link href="/admin/" className="link">
          See the design prototype with invented data
        </Link>
      </p>
    </Frame>
  );
}

function Frame({ header, children }: { header?: ReactNode; children: ReactNode }) {
  return (
    <div className="surface-staff min-h-svh">
      <a
        href="#main"
        className="sr-only z-30 bg-white px-4 py-3 focus:not-sr-only focus:absolute focus:top-2 focus:left-2"
      >
        Skip to content
      </a>
      <header className="border-b border-hairline bg-white">
        <div className="mx-auto flex max-w-[76rem] flex-wrap items-center justify-between gap-x-8 gap-y-2 px-4 py-3 md:px-7">
          <Link href="/" className="py-2">
            <Wordmark className="h-6 w-auto" />
          </Link>
          {header}
        </div>
      </header>
      <main
        id="main"
        tabIndex={-1}
        className="mx-auto max-w-[76rem] px-4 py-7 outline-none md:px-7"
      >
        {children}
      </main>
    </div>
  );
}

function Connected() {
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
  return <Workspace key={session.user.id} isDemo={session.user.isDemo} />;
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
            You get your own temporary copy of the restaurant for two hours. Every name in it is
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

function Workspace({ isDemo }: { isDemo: boolean }) {
  const [branches, setBranches] = useState<Branch[] | null>(null);
  const [demo, setDemo] = useState<Demo | null>(null);
  const [chosen, setChosen] = useState("");
  // Counts successful changes, so the lists below load again.
  const [version, setVersion] = useState(0);
  const load = useAction();
  const leave = useAction();
  const { run } = load;

  const refresh = useCallback(async () => {
    await starting;
    const [access, session] = await Promise.all([getAccess(), isDemo ? getDemo() : null]);
    setBranches(access);
    setDemo(session);
    setVersion((current) => current + 1);
  }, [isDemo]);

  useEffect(() => {
    void run(refresh);
    // eslint-disable-next-line react-hooks/exhaustive-deps -- `run` changes on every render
  }, [refresh]);

  const branch = branches?.find((item) => item.slug === chosen) ?? branches?.[0];
  const header = (
    <div className="flex flex-wrap items-center gap-x-6 gap-y-2">
      {branch && branches && (
        <label className="flex items-center gap-3">
          <span>Restaurant</span>
          <select
            value={branch.slug}
            onChange={(event) => setChosen(event.target.value)}
            className="min-h-11 rounded-control border border-stone bg-white px-3"
          >
            {branches.map((item) => (
              <option key={item.slug} value={item.slug}>
                {item.city}, {item.name}
              </option>
            ))}
          </select>
        </label>
      )}
      <button
        type="button"
        disabled={leave.busy}
        onClick={() =>
          void leave.run(async () => {
            if (demo) await endDemo();
            await signOut();
          })
        }
        className="link min-h-11"
      >
        {demo ? "End demo" : "Sign out"}
      </button>
    </div>
  );

  return (
    <Frame header={header}>
      <h1 className="text-2xl font-bold">
        {branch ? `Staff access, ${branch.city}` : "Staff access"}
      </h1>
      <div className="mt-4 empty:hidden">
        <ErrorNote error={load.error ?? leave.error} />
      </div>
      {load.error && (
        <button type="button" onClick={() => void run(refresh)} className="link min-h-11">
          Try again
        </button>
      )}
      {!branches && !load.error && (
        <p role="status" className="mt-4">
          Loading your access
        </p>
      )}
      {branches && !branch && !load.error && (
        <div className="mt-5 grid max-w-[60ch] gap-5">
          <p>
            {isDemo
              ? "No demo is running. It may have reached its two-hour limit."
              : "Your account has no staff access. An owner or manager has to add you to a restaurant."}
          </p>
          {isDemo && <StartDemo onStarted={refresh} />}
        </div>
      )}
      {branch && (
        <div className="mt-6 grid items-start gap-6 lg:grid-cols-[1fr_20rem]">
          <div className="grid min-w-0 gap-6">
            {branch.capabilities.includes("staff.manage") ? (
              <StaffList
                key={`staff-${branch.location_id}`}
                branch={branch}
                version={version}
                onChanged={refresh}
              />
            ) : (
              <Panel title="Staff">
                <p className="mt-2">Only owners and managers can see and change staff roles.</p>
              </Panel>
            )}
            {branch.capabilities.includes("audit.read") && (
              <Changes key={`audit-${branch.location_id}`} branch={branch} version={version} />
            )}
          </div>
          <div className="grid gap-6">
            {demo && <DemoControls branch={branch} demo={demo} onChanged={refresh} />}
            <Panel title={`${ROLE_NAMES[branch.role]} permissions`}>
              <ul className="mt-2">
                {branch.capabilities.map((capability) => (
                  <li key={capability} className="border-b border-hairline py-2 last:border-0">
                    {CAPABILITY_NAMES[capability] ?? capability}
                  </li>
                ))}
              </ul>
              <p className="mt-3 text-stone">Most of these tools arrive in later phases.</p>
            </Panel>
          </div>
        </div>
      )}
    </Frame>
  );
}

function Panel({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section
      aria-label={title}
      className="min-w-0 border border-hairline bg-white px-4 py-4 md:px-5"
    >
      <h2 className="text-lg font-semibold">{title}</h2>
      {children}
    </section>
  );
}

function StaffList({
  branch,
  version,
  onChanged,
}: {
  branch: Branch;
  version: number;
  onChanged: () => Promise<void>;
}) {
  const [staff, setStaff] = useState<StaffMember[] | null>(null);
  const [saved, setSaved] = useState("");
  const load = useAction();
  const save = useAction();
  const { run } = load;

  useEffect(() => {
    void run(async () => setStaff(await listStaff(branch.location_id)));
    // eslint-disable-next-line react-hooks/exhaustive-deps -- `run` changes on every render
  }, [branch.location_id, version]);

  const choices = BRANCH_ROLES.filter((role) => branch.role === "owner" || role !== "manager");

  async function change(member: StaffMember, value: string) {
    setSaved("");
    const role = BRANCH_ROLES.find((item) => item === value);
    const done = await save.run(async () => {
      await setStaffRole(branch.location_id, member.membership_id, role);
      await onChanged();
    });
    if (done) {
      setSaved(
        role
          ? `${member.display_name} is now ${ROLE_NAMES[role].toLowerCase()}.`
          : `${member.display_name} no longer works at ${branch.name}.`,
      );
    }
  }

  return (
    <Panel title="Staff">
      <ErrorNote error={load.error ?? save.error} />
      <p role="status" className="min-h-6 font-semibold text-pine">
        {saved || (!staff && !load.error && "Loading staff")}
      </p>
      <ul>
        {staff?.map((member) => (
          <li
            key={member.membership_id}
            className="flex flex-wrap items-center justify-between gap-x-6 gap-y-2 border-t border-hairline py-3"
          >
            <span className="min-w-40">
              <span className="font-semibold">{member.display_name}</span>
              {member.is_you && member.display_name !== "You" && " (you)"}
            </span>
            {member.can_edit ? (
              <RoleForm
                key={member.role}
                member={member}
                choices={choices}
                busy={save.busy}
                onSave={(role) => void change(member, role)}
              />
            ) : (
              <span>{ROLE_NAMES[member.role]}</span>
            )}
          </li>
        ))}
      </ul>
    </Panel>
  );
}

function RoleForm({
  member,
  choices,
  busy,
  onSave,
}: {
  member: StaffMember;
  choices: readonly BranchRole[];
  busy: boolean;
  onSave: (role: string) => void;
}) {
  const [role, setRole] = useState<string>(member.role);
  return (
    <form
      className="flex flex-wrap items-center gap-2.5"
      onSubmit={(event) => {
        event.preventDefault();
        onSave(role);
      }}
    >
      <select
        aria-label={`Role of ${member.display_name}`}
        value={role}
        onChange={(event) => setRole(event.target.value)}
        className="min-h-11 rounded-control border border-stone bg-white px-3"
      >
        {choices.map((item) => (
          <option key={item} value={item}>
            {ROLE_NAMES[item]}
          </option>
        ))}
        <option value="">Remove from this restaurant</option>
      </select>
      <button
        type="submit"
        disabled={busy || role === member.role}
        aria-label={`Save role of ${member.display_name}`}
        className="min-h-11 rounded-control border border-charcoal px-4 font-semibold disabled:border-hairline disabled:text-stone"
      >
        Save
      </button>
    </form>
  );
}

function describe(event: AuditEvent, names: Map<string, string>): string {
  const person = names.get(event.resource_id ?? "") ?? "Someone";
  const name = (role: string | null | undefined) =>
    ROLES.some((item) => item === role) ? ROLE_NAMES[role as Role].toLowerCase() : "none";
  if (event.action === "staff.role_changed") {
    return event.summary.to
      ? `${person} changed from ${name(event.summary.from)} to ${name(event.summary.to)}`
      : `${person} removed, was ${name(event.summary.from)}`;
  }
  if (event.action === "demo.role_switched") {
    return `Your demo role changed to ${name(event.summary.to)}`;
  }
  return event.action;
}

function Changes({ branch, version }: { branch: Branch; version: number }) {
  const [events, setEvents] = useState<{ list: AuditEvent[]; names: Map<string, string> } | null>(
    null,
  );
  const load = useAction();
  const { run } = load;
  useEffect(() => {
    void run(async () => {
      const [list, staff] = await Promise.all([
        listAudit(branch.location_id),
        listStaff(branch.location_id),
      ]);
      setEvents({
        list,
        names: new Map(staff.map((member) => [member.membership_id, member.display_name])),
      });
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps -- `run` changes on every render
  }, [branch.location_id, version]);

  const time = new Intl.DateTimeFormat("en-GB", {
    dateStyle: "medium",
    timeStyle: "short",
    timeZone: branch.time_zone,
  });
  return (
    <Panel title="Latest changes">
      <ErrorNote error={load.error} />
      {events?.list.length === 0 && <p className="mt-2">No changes yet at this restaurant.</p>}
      <ol className="mt-2">
        {events?.list.map((event) => (
          <li
            key={event.id}
            className="flex flex-wrap justify-between gap-x-6 border-b border-hairline py-2.5 last:border-0"
          >
            <span>{describe(event, events.names)}</span>
            <time dateTime={event.occurred_at} className="text-stone">
              {time.format(new Date(event.occurred_at))}
            </time>
          </li>
        ))}
      </ol>
    </Panel>
  );
}

function DemoControls({
  branch,
  demo,
  onChanged,
}: {
  branch: Branch;
  demo: Demo;
  onChanged: () => Promise<void>;
}) {
  const { run, busy, error } = useAction();
  const [role, setRole] = useState<Role>(branch.role);
  const end = new Intl.DateTimeFormat("en-GB", { timeStyle: "short" }).format(
    new Date(demo.expires_at),
  );
  return (
    <Panel title="Your demo">
      <p className="mt-2">
        Open until {end} on your clock. {demo.writes_left} changes left.
      </p>
      <form
        className="mt-4 grid gap-3"
        onSubmit={(event) => {
          event.preventDefault();
          void run(async () => {
            await switchDemoRole(branch.slug, role);
            await onChanged();
          });
        }}
      >
        <label>
          <span className="mb-1.5 block font-semibold">See {branch.city} as</span>
          <select
            value={role}
            onChange={(event) => setRole(event.target.value as Role)}
            className="min-h-11 w-full rounded-control border border-stone bg-white px-3"
          >
            {ROLES.map((item) => (
              <option key={item} value={item}>
                {ROLE_NAMES[item]}
              </option>
            ))}
          </select>
        </label>
        <ErrorNote error={error} />
        <button type="submit" disabled={busy || role === branch.role} className="button-ember">
          Switch role
        </button>
      </form>
      <button
        type="button"
        disabled={busy}
        onClick={() =>
          void run(async () => {
            await resetDemo();
            await onChanged();
          })
        }
        className="link mt-3 min-h-11"
      >
        Restore the starting data
      </button>
    </Panel>
  );
}
