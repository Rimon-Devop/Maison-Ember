import { msg } from "@/lib/words";
import type { Role } from "@/lib/api/staff";

export const ROLE_NAMES: Record<Role, string> = {
  owner: msg("Owner"),
  manager: msg("Manager"),
  host: msg("Host"),
  server: msg("Server"),
  cashier: msg("Cashier"),
  kitchen: msg("Kitchen"),
  inventory: msg("Inventory"),
  content: msg("Content editor"),
};

/** Plain words for each capability. The list on screen comes from the server. */
export const CAPABILITY_NAMES: Record<string, string> = {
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
