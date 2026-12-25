"use client";

import { useState } from "react";
import { ErrorNote, useAction } from "@/components/shared/use-action";
import { useLoad } from "@/components/shared/use-load";
import {
  BRANCH_ROLES,
  type BranchRole,
  deactivateStaff,
  inviteStaff,
  listInvitations,
  listStaff,
  revokeInvitation,
  setStaffRole,
  type StaffMember,
} from "@/lib/api/staff";
import { CONTROL, describe, Field, Panel, QuietButton, Saved } from "./controls";
import { ROLE_NAMES } from "./role-names";
import { can, NotForRole, useWorkspace } from "./workspace";

const LEAVE_HERE = "leave-here";
const LEAVE_ALL = "leave-all";

export function StaffPage() {
  const { branch } = useWorkspace();
  if (!can(branch, "staff.manage")) {
    return (
      <NotForRole title="Staff" who="Only owners and managers can see and change staff roles." />
    );
  }
  return (
    <>
      <h1 className="text-2xl font-bold">Staff, {branch.city}</h1>
      <div
        key={branch.location_id}
        className="mt-6 grid items-start gap-6 xl:grid-cols-[minmax(0,1fr)_22rem]"
      >
        <StaffList />
        <Invitations />
      </div>
    </>
  );
}

function StaffList() {
  const { branch, version, change } = useWorkspace();
  const { data: staff, error: loadError } = useLoad(`${branch.location_id} ${version}`, () =>
    listStaff(branch.location_id),
  );
  const [saved, setSaved] = useState("");
  const save = useAction();

  async function submit(member: StaffMember, value: string, canRefund: boolean) {
    setSaved("");
    const role = BRANCH_ROLES.find((item) => item === value);
    const done = await save.run(() =>
      change(() =>
        value === LEAVE_ALL
          ? deactivateStaff(branch.org_id, member.membership_id)
          : setStaffRole(branch.location_id, member.membership_id, role, canRefund),
      ),
    );
    if (!done) return;
    if (value === LEAVE_ALL) setSaved(`${member.display_name} no longer has any staff access.`);
    else if (role) setSaved(`${member.display_name} is now ${ROLE_NAMES[role].toLowerCase()}.`);
    else setSaved(`${member.display_name} no longer works at ${branch.name}.`);
  }

  return (
    <Panel title="People">
      <ErrorNote error={loadError ?? save.error} />
      <Saved>{saved || (!staff && !loadError && "Loading staff")}</Saved>
      <ul>
        {staff?.map((member) => (
          <li
            key={member.membership_id}
            className="flex flex-wrap items-center justify-between gap-x-6 gap-y-2 border-t border-hairline py-3"
          >
            <span className="min-w-36">
              <span className="font-semibold">{member.display_name}</span>
              {member.is_you && member.display_name !== "You" && " (you)"}
            </span>
            {member.can_edit ? (
              <RoleForm
                key={`${member.role}-${member.can_refund}`}
                member={member}
                isOwner={branch.role === "owner"}
                busy={save.busy}
                onSave={(role, canRefund) => void submit(member, role, canRefund)}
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
  isOwner,
  busy,
  onSave,
}: {
  member: StaffMember;
  isOwner: boolean;
  busy: boolean;
  onSave: (role: string, canRefund: boolean) => void;
}) {
  const [role, setRole] = useState<string>(member.role);
  const [refund, setRefund] = useState(member.can_refund);
  const unchanged = role === member.role && refund === member.can_refund;
  return (
    <form
      className="flex flex-wrap items-center gap-2.5"
      onSubmit={(event) => {
        event.preventDefault();
        onSave(role, refund);
      }}
    >
      {isOwner && role === "cashier" && (
        <label className="flex min-h-11 items-center gap-2">
          <input
            type="checkbox"
            checked={refund}
            onChange={(event) => setRefund(event.target.checked)}
            className="size-5"
          />
          May refund
        </label>
      )}
      <select
        aria-label={`Role of ${member.display_name}`}
        value={role}
        onChange={(event) => setRole(event.target.value)}
        className="min-h-11 rounded-control border border-stone bg-white px-3"
      >
        {BRANCH_ROLES.filter((item) => isOwner || item !== "manager").map((item) => (
          <option key={item} value={item}>
            {ROLE_NAMES[item]}
          </option>
        ))}
        <option value={LEAVE_HERE}>Remove from this restaurant</option>
        {isOwner && <option value={LEAVE_ALL}>End access everywhere</option>}
      </select>
      <QuietButton
        type="submit"
        disabled={busy || unchanged}
        aria-label={`Save role of ${member.display_name}`}
      >
        Save
      </QuietButton>
    </form>
  );
}

function Invitations() {
  const { branch, version, change } = useWorkspace();
  const { data: open, error: loadError } = useLoad(`${branch.location_id} ${version}`, () =>
    listInvitations(branch.location_id),
  );
  const [link, setLink] = useState<{ name: string; url: string } | null>(null);
  const [copied, setCopied] = useState(false);
  const [role, setRole] = useState<BranchRole>("host");
  const save = useAction();

  const errors = save.error?.fieldErrors ?? {};
  const isOwner = branch.role === "owner";
  const date = new Intl.DateTimeFormat("en-GB", { dateStyle: "medium" });

  return (
    <Panel title="Invite someone">
      {link ? (
        <div className="mt-2 grid gap-3">
          <p role="status">
            The link for {link.name} is ready. No email is sent, so copy it and pass it on yourself.
            It works once, for 7 days, and only for the invited email address.
          </p>
          {branch.is_demo && <p>This is a demo link. It does not open a real account.</p>}
          <input
            aria-label="Invitation link"
            readOnly
            value={link.url}
            onFocus={(event) => event.target.select()}
            className={CONTROL}
          />
          <div className="flex flex-wrap gap-2.5">
            <QuietButton
              onClick={() =>
                void navigator.clipboard.writeText(link.url).then(
                  () => setCopied(true),
                  () => setCopied(false),
                )
              }
            >
              {copied ? "Copied" : "Copy link"}
            </QuietButton>
            <QuietButton
              onClick={() => {
                setLink(null);
                setCopied(false);
              }}
            >
              Invite another
            </QuietButton>
          </div>
        </div>
      ) : (
        <form
          noValidate
          className="mt-3 grid gap-4"
          onSubmit={async (event) => {
            event.preventDefault();
            const data = new FormData(event.currentTarget);
            const name = String(data.get("name"));
            let token = "";
            const done = await save.run(() =>
              change(async () => {
                token = await inviteStaff(branch.location_id, {
                  name,
                  email: String(data.get("email")),
                  role,
                  canRefund: data.get("refund") === "on",
                });
              }),
            );
            const base = process.env.NEXT_PUBLIC_BASE_PATH ?? "";
            // The secret follows #, which browsers never send to a server.
            if (done) {
              setLink({
                name,
                url: `${window.location.origin}${base}/auth/invite/#token=${token}`,
              });
            }
          }}
        >
          <Field id="invite-name" label="Name" error={errors.displayName}>
            <input
              {...describe("invite-name", errors.displayName)}
              name="name"
              autoComplete="off"
              className={CONTROL}
            />
          </Field>
          <Field
            id="invite-email"
            label="Email"
            help={
              branch.is_demo ? "Use an invented address ending in @example.invalid." : undefined
            }
            error={errors.email}
          >
            <input
              {...describe("invite-email", errors.email, branch.is_demo)}
              name="email"
              type="email"
              autoComplete="off"
              className={CONTROL}
            />
          </Field>
          <Field id="invite-role" label="Role" error={errors.role}>
            <select
              {...describe("invite-role", errors.role)}
              value={role}
              onChange={(event) => setRole(event.target.value as BranchRole)}
              className={CONTROL}
            >
              {BRANCH_ROLES.filter((item) => isOwner || item !== "manager").map((item) => (
                <option key={item} value={item}>
                  {ROLE_NAMES[item]}
                </option>
              ))}
            </select>
          </Field>
          {isOwner && role === "cashier" && (
            <label className="flex min-h-11 items-center gap-2">
              <input type="checkbox" name="refund" className="size-5" />
              May refund
            </label>
          )}
          <ErrorNote error={save.error?.code === "invalid" ? null : save.error} />
          <button type="submit" disabled={save.busy} className="button-ember">
            Create invitation link
          </button>
        </form>
      )}
      <h3 className="mt-6 font-semibold">Waiting for an answer</h3>
      <ErrorNote error={loadError} />
      {open?.length === 0 && <p className="mt-1">Nobody at the moment.</p>}
      <ul>
        {open?.map((item) => (
          <li
            key={item.invitation_id}
            className="flex flex-wrap items-center justify-between gap-x-4 border-b border-hairline py-2.5 last:border-0"
          >
            <span className="min-w-0 break-words">
              {item.display_name}, {ROLE_NAMES[item.role].toLowerCase()}
              <span className="block text-stone">
                Until {date.format(new Date(item.expires_at))}
              </span>
            </span>
            {(isOwner || item.role !== "manager") && (
              <button
                type="button"
                disabled={save.busy}
                aria-label={`Withdraw the invitation for ${item.display_name}`}
                onClick={() =>
                  void save.run(() =>
                    change(() => revokeInvitation(branch.location_id, item.invitation_id)),
                  )
                }
                className="link min-h-11"
              >
                Withdraw
              </button>
            )}
          </li>
        ))}
      </ul>
    </Panel>
  );
}
