import type { Client } from "pg";
import { afterAll, beforeAll, expect, test } from "vitest";
import { openDatabase } from "./support";

/** Reads the database's own catalogue, so a table or grant added later cannot slip through. */
let db: Client;
beforeAll(async () => void (db = await openDatabase()));
afterAll(() => db.end());

const OURS = "('app', 'api', 'private', 'public')";
const list = async (sql: string) => (await db.query(sql)).rows.map((row) => row.item as string);

test("row level security is on for every table", async () => {
  const tables = await list(
    `select c.oid::regclass::text item from pg_class c
     where c.relkind in ('r', 'p') and c.relnamespace::regnamespace::text in ${OURS}`,
  );
  expect(tables.length).toBeGreaterThan(9);
  expect(
    await list(
      `select c.oid::regclass::text item from pg_class c where c.relkind in ('r', 'p')
       and c.relnamespace::regnamespace::text in ${OURS} and not c.relrowsecurity`,
    ),
  ).toEqual([]);
});

test("views run with the caller's rights", async () => {
  expect(
    await list(
      `select c.oid::regclass::text item from pg_class c where c.relkind in ('v', 'm')
       and c.relnamespace::regnamespace::text in ${OURS}
       and not coalesce(c.reloptions @> '{security_invoker=true}', false)`,
    ),
  ).toEqual([]);
});

test("every function fixes its search path", async () => {
  expect(
    await list(
      `select p.oid::regprocedure::text item from pg_proc p
       where p.pronamespace::regnamespace::text in ${OURS}
       and not coalesce(p.proconfig @> array['search_path=""'], false)`,
    ),
  ).toEqual([]);
});

test("browser roles can read only the listed relations and write none", async () => {
  expect(
    await list(
      `select grantee || ' ' || privilege_type || ' ' || table_schema || '.' || table_name item
       from information_schema.role_table_grants
       where grantee in ('anon', 'authenticated', 'PUBLIC') and table_schema in ${OURS}
       order by 1`,
    ),
  ).toEqual([
    "anon SELECT api.public_documents",
    "anon SELECT api.public_locations",
    "authenticated SELECT api.audit_events",
    "authenticated SELECT api.my_profile",
    "authenticated SELECT api.public_documents",
    "authenticated SELECT api.public_locations",
  ]);
  expect(
    await list(
      `select distinct grantee || ' ' || privilege_type || ' ' || table_schema || '.' || table_name item
       from information_schema.role_column_grants
       where grantee in ('anon', 'authenticated', 'PUBLIC') and table_schema in ('app', 'private')
       order by 1`,
    ),
  ).toEqual([
    "anon SELECT app.document_versions",
    "anon SELECT app.documents",
    "anon SELECT app.locations",
    "anon SELECT app.menu_items",
    "anon SELECT app.service_periods",
    "authenticated SELECT app.audit_events",
    "authenticated SELECT app.document_versions",
    "authenticated SELECT app.documents",
    "authenticated SELECT app.locations",
    "authenticated SELECT app.menu_items",
    "authenticated SELECT app.profiles",
    "authenticated SELECT app.service_periods",
  ]);
});

test("browser roles can run only the listed functions", async () => {
  const runnable = (role: string) =>
    list(
      `select p.pronamespace::regnamespace || '.' || p.proname item from pg_proc p
       where p.pronamespace::regnamespace::text in ${OURS}
       and has_function_privilege('${role}', p.oid, 'execute') order by 1`,
    );
  expect(await runnable("anon")).toEqual([
    "api.accept_offer",
    "api.cancel_booking",
    "api.cancel_order",
    "api.check_payment",
    "api.create_booking",
    "api.find_new_times",
    "api.find_pickup_times",
    "api.find_times",
    "api.get_photo",
    "api.join_waitlist",
    "api.leave_waitlist",
    "api.move_booking",
    "api.open_booking",
    "api.open_order",
    "api.open_table",
    "api.open_waitlist",
    "api.order_menu",
    "api.pay",
    "api.pay_with_voucher",
    "api.place_order",
    "api.quote_order",
    "api.send_event_inquiry",
    "api.send_message",
    "private.is_current_version",
    "private.is_public_location",
    "private.is_public_org",
    "private.takes_bookings",
  ]);
  expect(await runnable("authenticated")).toEqual([
    "api.accept_invitation",
    "api.accept_offer",
    "api.add_closure",
    "api.add_payment",
    "api.add_reservation",
    "api.add_table_group",
    "api.adjust_stock",
    "api.block_tables",
    "api.cancel_booking",
    "api.cancel_order",
    "api.check_payment",
    "api.check_voucher",
    "api.claim_link",
    "api.close_bill",
    "api.close_waitlist_entry",
    "api.copy_menu",
    "api.correct_reservation",
    "api.create_booking",
    "api.create_location",
    "api.deactivate_staff",
    "api.delete_my_account",
    "api.dismiss_ticket",
    "api.end_demo",
    "api.export_report",
    "api.find_new_times",
    "api.find_pickup_times",
    "api.find_staff_times",
    "api.find_times",
    "api.get_bill",
    "api.get_document",
    "api.get_floor",
    "api.get_location",
    "api.get_notifications",
    "api.get_offers",
    "api.get_order",
    "api.get_ordering",
    "api.get_payments",
    "api.get_photo",
    "api.get_purchases",
    "api.get_report",
    "api.get_reservation",
    "api.get_stock",
    "api.get_till",
    "api.get_till_menu",
    "api.get_voucher",
    "api.invite_staff",
    "api.issue_voucher",
    "api.join_waitlist",
    "api.leave_waitlist",
    "api.list_documents",
    "api.list_inquiries",
    "api.list_invitations",
    "api.list_locations",
    "api.list_messages",
    "api.list_movements",
    "api.list_orders",
    "api.list_photos",
    "api.list_reservations",
    "api.list_staff",
    "api.list_tickets",
    "api.list_waitlist",
    "api.mark_dish",
    "api.move_bill",
    "api.move_booking",
    "api.move_reservation",
    "api.my_access",
    "api.my_demo",
    "api.my_preferences",
    "api.my_second_step",
    "api.my_visits",
    "api.my_vouchers",
    "api.offer_table",
    "api.open_booking",
    "api.open_guest_account",
    "api.open_order",
    "api.open_table",
    "api.open_waitlist",
    "api.order_menu",
    "api.pay",
    "api.pay_with_voucher",
    "api.place_order",
    "api.preview_invitation",
    "api.publish_document",
    "api.quote_order",
    "api.quote_till_order",
    "api.receive_purchase",
    "api.refund_online_payment",
    "api.refund_payment",
    "api.release_block",
    "api.remove_closure",
    "api.remove_table_group",
    "api.renew_table_code",
    "api.reset_demo",
    "api.restore_document",
    "api.retry_notification",
    "api.revoke_invitation",
    "api.save_area",
    "api.save_deposit",
    "api.save_document",
    "api.save_ingredient",
    "api.save_location_details",
    "api.save_location_identity",
    "api.save_offer",
    "api.save_ordering",
    "api.save_preferences",
    "api.save_purchase",
    "api.save_recipe",
    "api.save_service_hours",
    "api.save_supplier",
    "api.save_table",
    "api.save_voucher",
    "api.send_event_inquiry",
    "api.send_message",
    "api.send_till_order",
    "api.set_location_status",
    "api.set_manual_confirmation",
    "api.set_message_status",
    "api.set_notifications_failing",
    "api.set_order_status",
    "api.set_payment_scenario",
    "api.set_photo_status",
    "api.set_purchase_status",
    "api.set_reservation_status",
    "api.set_sold_out",
    "api.set_staff_role",
    "api.set_voucher",
    "api.start_demo",
    "api.switch_demo_role",
    "api.update_inquiry",
    "api.update_my_profile",
    "api.upload_photo",
    "private.is_current_version",
    "private.is_public_location",
    "private.is_public_org",
    "private.my_branches",
    "private.my_locations_with",
    "private.my_owned_orgs",
    "private.session_user_id",
    "private.takes_bookings",
  ]);
  // The policies above need execute rights, but nobody can name anything inside the schema.
  const { rows } = await db.query(
    `select has_schema_privilege('anon', 'private', 'usage') a,
       has_schema_privilege('authenticated', 'private', 'usage') b,
       has_schema_privilege('anon', 'vault', 'usage') c,
       has_schema_privilege('authenticated', 'vault', 'usage') d`,
  );
  expect(rows[0]).toEqual({ a: false, b: false, c: false, d: false });
});

test("the cleanup jobs are scheduled", async () => {
  const { rows } = await db.query(
    "select jobname, schedule, active from cron.job order by jobname",
  );
  expect(rows).toEqual([
    { jobname: "erase-old-contacts", schedule: "37 3 * * *", active: true },
    { jobname: "expire-holds", schedule: "* * * * *", active: true },
    { jobname: "plan-summaries", schedule: "*/5 * * * *", active: true },
    { jobname: "purge-expired-demos", schedule: "*/10 * * * *", active: true },
    { jobname: "purge-old-invitations", schedule: "17 3 * * *", active: true },
    { jobname: "purge-old-messages", schedule: "47 3 * * *", active: true },
    { jobname: "read-payment-answers", schedule: "* * * * *", active: true },
    { jobname: "run-messages", schedule: "* * * * *", active: true },
  ]);
});
