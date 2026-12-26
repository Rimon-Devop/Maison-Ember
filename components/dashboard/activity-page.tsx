"use client";

import { useState } from "react";
import { ErrorNote, useAction } from "@/components/shared/use-action";
import { useLoad } from "@/components/shared/use-load";
import { PAGE_KEYS, type PageKey, PAGES } from "@/features/content/fields";
import {
  AUDIT_PAGE,
  type AuditEvent,
  listAudit,
  listStaff,
  type Role,
  ROLES,
} from "@/lib/api/staff";
import { Panel, QuietButton } from "./controls";
import { ROLE_NAMES } from "./role-names";
import { can, NotForRole, useWorkspace } from "./workspace";

const roleName = (role: string | null | undefined) =>
  ROLES.some((item) => item === role) ? ROLE_NAMES[role as Role].toLowerCase() : "none";
const STATUS_WORDS: Record<string, string> = {
  draft: "taken off the public site or restored",
  published: "published",
  archived: "archived",
};

const contentName = ({ summary: { page } }: AuditEvent) =>
  page === "menu"
    ? "Menu"
    : `Website, ${PAGE_KEYS.find((key) => key === page) ? PAGES[page as PageKey].name.toLowerCase() : "page"}`;

function sentence(event: AuditEvent, names: Map<string, string>): string {
  const person = names.get(event.resource_id ?? "") ?? "Someone";
  const { from, to } = event.summary;
  switch (event.action) {
    case "staff.role_changed":
      if (!to) return `${person} removed, was ${roleName(from)}`;
      if (!from) return `${person} added as ${roleName(to)}`;
      return from === to
        ? `${person}'s refund permission changed`
        : `${person} changed from ${roleName(from)} to ${roleName(to)}`;
    case "staff.invited":
      return `Invitation created for a ${roleName(to)}`;
    case "staff.invitation_revoked":
      return "Invitation withdrawn";
    case "staff.joined":
      return `${person} joined as ${roleName(to)}`;
    case "demo.role_switched":
      return `Your demo role changed to ${roleName(to)}`;
    case "location.created":
      return "Restaurant added";
    case "location.identity_changed":
      return "Name or formats changed";
    case "location.details_changed":
      return "Guest information or booking rules changed";
    case "location.ordering_changed":
      return "Ordering rules changed";
    case "stock.wasted":
      return `Waste of ${event.summary.name} recorded`;
    case "stock.counted":
      return `${event.summary.name} counted`;
    case "stock.recipe_saved":
      return `Recipe of ${event.summary.name} changed, version ${event.summary.number}`;
    case "stock.received":
      return `Delivery added to the stock, purchase ${event.summary.reference}`;
    case "stock.purchase_ordered":
      return `Purchase ${event.summary.reference} marked as ordered`;
    case "stock.purchase_cancelled":
      return `Purchase ${event.summary.reference} closed`;
    case "bill.refunded":
      return "Simulated payment given back";
    case "bill.moved":
      return `Bill moved to table ${event.summary.table}`;
    case "floor.table_code_renewed":
      return "New code made for a table";
    case "location.hours_changed":
      return "Opening hours changed";
    case "location.status_changed":
      return `Restaurant ${STATUS_WORDS[to ?? ""] ?? "status changed"}`;
    case "content.draft_saved":
      return `${contentName(event)}: draft saved`;
    case "content.published":
      return `${contentName(event)}: version ${event.summary.number} published`;
    case "content.restored":
      return `${contentName(event)}: version ${from} published again as version ${event.summary.number}`;
    case "content.menu_copied":
      return "Menu: draft replaced with another restaurant's menu";
    case "content.sold_out_changed":
      return to === "sold_out" ? "Dish marked sold out" : "Dish back on the menu";
    case "content.photo_added":
      return "Photograph uploaded";
    case "content.photo_status_changed":
      return `Photograph ${to}`;
    case "booking.corrected":
      return `Booking ${event.summary.reference} corrected`;
    case "floor.area_saved":
      return `Area ${event.summary.name} saved`;
    case "floor.table_saved":
      return `Table ${event.summary.code} saved`;
    case "floor.group_added":
      return "Tables joined into a group";
    case "floor.group_removed":
      return "Group of tables removed";
    case "floor.tables_blocked":
      return "Table blocked";
    case "floor.block_released":
      return "Block lifted";
    case "floor.closure_added":
      return "Closed dates added";
    case "floor.closure_removed":
      return "Closed dates removed";
    case "waitlist.offered":
      return "Table offered to a waiting guest";
    case "waitlist.closed":
      return "Guest removed from the waitlist";
    case "inquiry.updated":
      return `Private dining inquiry moved from ${from} to ${to}`;
    case "message.updated":
      return `Guest message marked ${to}`;
    case "order.discounted":
      return `Order ${event.summary.reference}: ${event.summary.percent}% taken off`;
    case "offer.saved":
      return `Offer ${event.summary.code} saved`;
    case "voucher.issued":
      return `Voucher ending in ${event.summary.code} issued`;
    case "voucher.withdrawn":
      return `Voucher ending in ${event.summary.code} withdrawn`;
    case "voucher.restored":
      return `Voucher ending in ${event.summary.code} works again`;
    case "payment.refunded":
      return "Online payment given back";
    case "message.retried":
      return "Message to a guest tried again";
    case "location.deposit_changed":
      return "Deposit rule changed";
    case "report.exported":
      return `Report file downloaded, ${event.summary.from} to ${event.summary.to}`;
    default:
      return event.action;
  }
}

export function ActivityPage() {
  const { branch } = useWorkspace();
  if (!can(branch, "audit.read")) {
    return <NotForRole title="Changes" who="Only owners and managers can see this record." />;
  }
  return (
    <>
      <h1 className="text-2xl font-bold">Changes, {branch.city}</h1>
      <div className="mt-6 max-w-[56rem]">
        <Changes key={branch.location_id} />
      </div>
    </>
  );
}

function Changes() {
  const { branch, version } = useWorkspace();
  const { data, error: loadError } = useLoad(`${branch.location_id} ${version}`, async () => {
    const [recent, staff] = await Promise.all([
      listAudit(branch.location_id),
      listStaff(branch.location_id),
    ]);
    return {
      recent,
      names: new Map(staff.map((member) => [member.membership_id, member.display_name])),
    };
  });
  const [older, setOlder] = useState<{
    after: AuditEvent[];
    events: AuditEvent[];
    ended: boolean;
  } | null>(null);
  const { run, busy, error } = useAction();
  // Older pages belong to one loaded list. A new list starts again from its own end.
  const extra = older && older.after === data?.recent ? older.events : [];
  const events = data && [...data.recent, ...extra];
  const more =
    older && older.after === data?.recent ? !older.ended : data?.recent.length === AUDIT_PAGE;

  const time = new Intl.DateTimeFormat("en-GB", {
    dateStyle: "medium",
    timeStyle: "short",
    timeZone: branch.time_zone,
  });
  return (
    <Panel title="Record of changes">
      <p className="mt-1 text-stone">
        Times are local to {branch.city}. Nobody can edit this record.
      </p>
      <ErrorNote error={loadError ?? error} />
      {events?.length === 0 && <p className="mt-3">No changes yet at this restaurant.</p>}
      <ol className="mt-2">
        {events?.map((event) => (
          <li
            key={event.id}
            className="flex flex-wrap justify-between gap-x-6 border-b border-hairline py-2.5 last:border-0"
          >
            <span>{sentence(event, data?.names ?? new Map())}</span>
            <time dateTime={event.occurred_at} className="text-stone tabular-nums">
              {time.format(new Date(event.occurred_at))}
            </time>
          </li>
        ))}
      </ol>
      {more && (
        <QuietButton
          disabled={busy}
          className="mt-4"
          onClick={() =>
            void run(async () => {
              if (!data) return;
              const next = await listAudit(branch.location_id, events?.at(-1)?.id);
              setOlder({
                after: data.recent,
                events: [...extra, ...next],
                ended: next.length < AUDIT_PAGE,
              });
            })
          }
        >
          Show older changes
        </QuietButton>
      )}
    </Panel>
  );
}
