import * as z from "zod/mini";
import { getClient, type Client } from "./client";
import { toApiError } from "./errors";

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
  location_id: z.uuid(),
  slug: z.string(),
  name: z.string(),
  city: z.string(),
  time_zone: z.string(),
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
  }),
});
const Demo = z.object({ expires_at: z.string(), writes_left: z.number() });
const Profile = z.object({ display_name: z.nullable(z.string()) });

export type Branch = z.infer<typeof Branch>;
export type StaffMember = z.infer<typeof StaffMember>;
export type AuditEvent = z.infer<typeof AuditEvent>;
export type Demo = z.infer<typeof Demo>;

async function call<T>(
  request: (client: Client) => PromiseLike<{ data: unknown; error: unknown }>,
  schema: z.ZodMiniType<T>,
): Promise<T> {
  try {
    const { data, error } = await request(await getClient());
    if (error) throw error;
    return schema.parse(data);
  } catch (cause) {
    throw toApiError(cause);
  }
}
const Nothing = z.nullish(z.unknown());

export const getAccess = () => call((c) => c.rpc("my_access"), z.array(Branch));

export const listStaff = (locationId: string) =>
  call((c) => c.rpc("list_staff", { p_location_id: locationId }), z.array(StaffMember));

/** Without a role, the person is removed from this restaurant. */
export const setStaffRole = (locationId: string, membershipId: string, role?: BranchRole) =>
  call(
    (c) =>
      c.rpc("set_staff_role", {
        p_location_id: locationId,
        p_membership_id: membershipId,
        ...(role && { p_role: role }),
      }),
    Nothing,
  );

export const listAudit = (locationId: string) =>
  call(
    (c) =>
      c
        .from("audit_events")
        .select("id, action, resource_id, occurred_at, summary")
        .eq("location_id", locationId)
        .order("id", { ascending: false })
        .limit(10),
    z.array(AuditEvent),
  );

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
