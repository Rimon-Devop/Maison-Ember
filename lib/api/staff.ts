import * as z from "zod/mini";
import { call, Nothing } from "./call";

/** Calls for staff access, demos and profiles. Every reply is checked before the page uses it. */

export const BRANCH_ROLES = [
  "manager",
  "host",
  "server",
  "cashier",
  "kitchen",
  "inventory",
  "content",
] as const;
export const ROLES = ["owner", ...BRANCH_ROLES] as const;
export type Role = (typeof ROLES)[number];
export type BranchRole = (typeof BRANCH_ROLES)[number];

const Branch = z.object({
  org_id: z.uuid(),
  location_id: z.uuid(),
  slug: z.string(),
  name: z.string(),
  city: z.string(),
  currency: z.enum(["GBP", "EUR"]),
  time_zone: z.string(),
  locale: z.string(),
  published: z.boolean(),
  role: z.enum(ROLES),
  capabilities: z.array(z.string()),
  is_demo: z.boolean(),
});
const StaffMember = z.object({
  membership_id: z.uuid(),
  display_name: z.string(),
  role: z.enum(ROLES),
  can_refund: z.boolean(),
  is_you: z.boolean(),
  can_edit: z.boolean(),
});
const AuditEvent = z.object({
  id: z.number(),
  action: z.string(),
  resource_id: z.nullable(z.string()),
  occurred_at: z.string(),
  summary: z.looseObject({
    from: z.optional(z.nullable(z.string())),
    to: z.optional(z.nullable(z.string())),
    page: z.optional(z.string()),
    number: z.optional(z.int()),
    reference: z.optional(z.string()),
    name: z.optional(z.string()),
    code: z.optional(z.string()),
  }),
});
export const AUDIT_PAGE = 20;
const Invitation = z.object({
  invitation_id: z.uuid(),
  display_name: z.string(),
  email: z.string(),
  role: z.enum(BRANCH_ROLES),
  expires_at: z.string(),
});
const Offer = z.object({
  restaurant: z.string(),
  city: z.string(),
  role: z.enum(BRANCH_ROLES),
  right_account: z.boolean(),
});
const Demo = z.object({ expires_at: z.string(), writes_left: z.number() });
const Profile = z.object({ display_name: z.nullable(z.string()) });

export type Branch = z.infer<typeof Branch>;
export type StaffMember = z.infer<typeof StaffMember>;
export type AuditEvent = z.infer<typeof AuditEvent>;
export type Invitation = z.infer<typeof Invitation>;
export type Offer = z.infer<typeof Offer>;
export type Demo = z.infer<typeof Demo>;

/** What the second sign-in step still needs before staff rights apply. */
export const getSecondStep = () =>
  call((c) => c.rpc("my_second_step"), z.enum(["none", "setup", "verify"]));

export const getAccess = () => call((c) => c.rpc("my_access"), z.array(Branch));

export const listStaff = (locationId: string) =>
  call((c) => c.rpc("list_staff", { p_location_id: locationId }), z.array(StaffMember));

/** Without a role, the person is removed from this restaurant. */
export const setStaffRole = (
  locationId: string,
  membershipId: string,
  role?: BranchRole,
  canRefund = false,
) =>
  call(
    (c) =>
      c.rpc("set_staff_role", {
        p_location_id: locationId,
        p_membership_id: membershipId,
        ...(role && { p_role: role, p_can_refund: canRefund }),
      }),
    Nothing,
  );

/** Ends access to every restaurant in the group. */
export const deactivateStaff = (orgId: string, membershipId: string) =>
  call(
    (c) => c.rpc("deactivate_staff", { p_org_id: orgId, p_membership_id: membershipId }),
    Nothing,
  );

export const listInvitations = (locationId: string) =>
  call((c) => c.rpc("list_invitations", { p_location_id: locationId }), z.array(Invitation));

/** Returns the secret part of the link. The server shows it once and keeps only a hash. */
export const inviteStaff = (
  locationId: string,
  person: { name: string; email: string; role: string; canRefund: boolean },
) =>
  call(
    (c) =>
      c.rpc("invite_staff", {
        p_location_id: locationId,
        p_display_name: person.name,
        p_email: person.email,
        p_role: person.role,
        p_can_refund: person.canRefund,
      }),
    z.string(),
  );
export const revokeInvitation = (locationId: string, invitationId: string) =>
  call(
    (c) => c.rpc("revoke_invitation", { p_location_id: locationId, p_invitation_id: invitationId }),
    Nothing,
  );
export const previewInvitation = async (token: string) =>
  (await call((c) => c.rpc("preview_invitation", { p_token: token }), z.array(Offer))).at(0) ??
  null;
export const acceptInvitation = (token: string) =>
  call((c) => c.rpc("accept_invitation", { p_token: token }), Nothing);

export const listAudit = (locationId: string, before?: number) =>
  call((c) => {
    const query = c
      .from("audit_events")
      .select("id, action, resource_id, occurred_at, summary")
      .eq("location_id", locationId)
      .order("id", { ascending: false })
      .limit(AUDIT_PAGE);
    return before ? query.lt("id", before) : query;
  }, z.array(AuditEvent));

export const getDemo = async () =>
  (await call((c) => c.rpc("my_demo"), z.array(Demo))).at(0) ?? null;
export const startDemo = () => call((c) => c.rpc("start_demo"), z.string());
export const resetDemo = () => call((c) => c.rpc("reset_demo"), Nothing);
export const endDemo = () => call((c) => c.rpc("end_demo"), Nothing);
export const switchDemoRole = (slug: string, role: Role) =>
  call((c) => c.rpc("switch_demo_role", { p_location_slug: slug, p_role: role }), Nothing);

export const getProfile = async () =>
  (await call((c) => c.from("my_profile").select("display_name"), z.array(Profile))).at(0) ?? null;
export const updateProfile = (displayName: string) =>
  call((c) => c.rpc("update_my_profile", { p_display_name: displayName }), Nothing);
export const openGuestAccount = () => call((c) => c.rpc("open_guest_account"), z.string());
