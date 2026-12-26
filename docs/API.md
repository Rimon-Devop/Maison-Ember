# API contracts
Phases 3 to 5. The source of truth is `supabase/migrations`; types are generated into `lib/api/database.types.ts` with `npm run db:types`.

All calls need the publishable key. The two public views, `get_photo` and the guest booking calls work without signing in. Everything else needs a signed-in session.

## Views, read only
| View | Who | Returns |
|---|---|---|
| `public_locations` | Everyone | Published restaurants with hours, guest information and booking rules |
| `public_documents` | Everyone | The published version of each menu and page, with sold-out dishes |
| `my_profile` | Signed in | Your own name |
| `audit_events` | Owners and managers | Changes at branches you manage |

## Functions
| Function | Who | Effect |
|---|---|---|
| `my_access()` | Signed in | Your branches, role and capabilities |
| `update_my_profile(p_display_name)` | Signed in | 20 changes per 10 minutes |
| `open_guest_account()` | Confirmed email | Creates your guest record once |
| `list_staff(p_location_id)` | `staff.manage` | Staff of one branch |
| `set_staff_role(p_location_id, p_membership_id, p_role, p_can_refund)` | `staff.manage` | Without a role, removes the person. Managers cannot create managers or grant refunds. Audited |
| `my_second_step()` | Signed in | `none`, `setup` or `verify`. Until it is `none`, owners and managers have no staff rights |
| `get_location(p_location_id)` | Staff of that branch | All settings, the version and what is missing before publication |
| `list_locations(p_org_id)` | Owner | Every restaurant, archived ones included |
| `create_location(...)` | Owner | Adds a draft |
| `save_location_identity(...)` | Owner | Name, city, formats. Currency and time zone only before the first publication |
| `save_location_details(...)`, `save_service_hours(...)` | `branch.write` | Guest information, booking rules, hours |
| `set_location_status(p_location_id, p_version, p_status)` | Owner | `draft`, `published` or `archived` |
| `invite_staff(...)`, `list_invitations(p_location_id)`, `revoke_invitation(...)` | `staff.manage` | The secret is returned once |
| `preview_invitation(p_token)`, `accept_invitation(p_token)` | Signed in | Accepting needs the invited, confirmed address |
| `deactivate_staff(p_org_id, p_membership_id)` | Owner | Ends access everywhere |
| `list_documents(p_location_id)`, `get_document(p_document_id)` | `content.read` | Menus and pages with draft, problems and the last 20 versions |
| `save_document(p_document_id, p_version, p_content)` | `content.write` | Replaces the draft. Unknown fields are dropped |
| `publish_document(p_document_id, p_version)` | `content.write` | Makes the draft the version guests see |
| `restore_document(p_document_id, p_version, p_number)` | `content.write` | Publishes an earlier version again |
| `copy_menu(p_document_id, p_version, p_from_document_id)` | `content.write` | Fills a draft from another published menu |
| `set_sold_out(p_location_id, p_item_id, p_sold_out)` | `content.write` | Applies at once |
| `list_photos(p_location_id)` | `content.read` | The photograph register |
| `upload_photo(p_location_id, p_alt, p_rights_note, p_file)` | `content.write` | JPEG as base64, 20 an hour. Not in demos |
| `set_photo_status(p_location_id, p_photo_id, p_status)` | Owner | `approved` or `withdrawn` |
| `get_photo(p_photo_id)` | Everyone | Approved uploads. Staff also get their own waiting ones |
| `my_demo()` | Signed in | End time and changes left |
| `start_demo()` | Anonymous session | One private copy; repeated calls return the same one |
| `switch_demo_role(p_role, p_location_slug)` | Demo visitor | Changes your role in your copy |
| `reset_demo()`, `end_demo()` | Demo visitor | Restores or deletes your copy |

### Guest bookings
| Function | Effect |
|---|---|
| `find_times(p_location_id, p_date, p_guests)` | Start times and which are free, or the reason there are none |
| `create_booking(...)` | Books, or sends a request. Returns the private link's secret. The same `p_key` returns the same booking. 20 an hour per network |
| `open_booking(p_token)` | The booking, or nothing for an unknown link |
| `find_new_times(p_token, ...)`, `move_booking(p_token, p_version, ...)`, `cancel_booking(p_token, p_version)` | Until 24 hours before |
| `join_waitlist(...)`, `open_waitlist(p_token)`, `accept_offer(p_token)`, `leave_waitlist(p_token)` | The waitlist, with its own private link |
| `send_event_inquiry(...)`, `send_message(...)` | Stored for the restaurant's staff |

### Guest orders and accounts
| Function | Effect |
|---|---|
| `order_menu(p_location_id)` | The published menu with dish IDs and what is sold out |
| `quote_order(p_location_id, p_lines, p_at_table, p_code)` | Prices the lines, with an offer if its code fits. A code that does not fit gives `offerProblem` and the full price. Returns `problems`, or totals with a `quote` fingerprint. No price is accepted |
| `find_pickup_times(p_location_id, p_date)` | Pickup times for today and the next seven days |
| `open_table(p_code)` | The table behind a printed code, or nothing |
| `place_order(...)` | Prices again and refuses with `quote_changed` if anything differs from `p_quote`. The same `p_key` returns the same order. 20 an hour per network, or 30 an hour per table |
| `open_order(p_token)`, `cancel_order(p_token, p_version)` | The order behind a private link. Cancelling works until staff answer |
| `claim_link(p_token)` | Adds a booking or an order to the signed-in guest's account. Only the link counts, never a matching email address |
| `my_visits()`, `my_preferences()`, `save_preferences(...)` | The guest's own records |
| `delete_my_account()` | Deletes the sign-in and erases contact details. Refused while a booking or an order is open, and for staff |

### Payments by guests
All payments are simulated. `p_kind` is `reservation` or `order`.

| Function | Effect |
|---|---|
| `pay(p_token, p_kind, p_key)` | Pays a deposit, or what is left of an order. Returns the booking or the order. The same `p_key` pays once |
| `check_payment(p_token, p_kind)` | The same record, after reading answers that came since |
| `pay_with_voucher(p_token, p_code, p_key)` | Pays an order as far as the balance goes. A code that does not work returns `problem`. 20 codes an hour per network |
| `save_voucher(p_code)`, `my_vouchers()` | Vouchers in the signed-in guest's account, without their codes |

Where a function takes `p_token`, a signed-in guest may send the ID of a record in their own account instead.

### Orders for staff
| Function | Who | Effect |
|---|---|---|
| `list_orders(...)`, `get_order(...)` | `orders.write` | Open orders, and the closed ones of a day |
| `set_order_status(...)` | `orders.write`; `kitchen.write` for cooking and ready; `branch.write` to cancel while cooking | One step at a time. Refusing or cancelling needs a reason |
| `get_ordering(...)`, `save_ordering(...)`, `renew_table_code(...)` | `branch.write` | The rules and the table codes |

### Till and kitchen
| Function | Who | Effect |
|---|---|---|
| `get_till(p_location_id)`, `get_bill(p_bill_id)` | `orders.write` | Tables, open bills and today's closed ones; one bill with orders and payments |
| `get_till_menu(...)`, `quote_till_order(...)` | `orders.write` | As for guests, also while online ordering is off. A discount in `p_rate` needs `branch.write` |
| `send_till_order(...)` | `orders.write` | Prices again, accepts the order and returns its bill. The same `p_key` returns the same bill |
| `move_bill(p_bill_id, p_version, p_table_id)` | `orders.write` | To a table without an open bill |
| `check_voucher(p_location_id, p_code)` | `tender.write` | What is left on a voucher, or why it does not work |
| `add_payment(...)` | `tender.write` | A simulated payment by cash, card, voucher or deposit, up to what is due. `p_items` pays for chosen dishes. The same `p_key` counts once |
| `refund_payment(...)` | `refund.write` | Up to what is left of one payment. Needs a reason. Voucher and online payments go back where they came from |
| `close_bill(p_bill_id, p_version)` | `tender.write` | When everything is paid and handed over. Finishes the orders |
| `list_tickets(p_location_id)` | `kitchen.read` | Tickets with the server's time. No names, contacts or amounts |
| `mark_dish(...)`, `dismiss_ticket(...)` | `kitchen.write` | Ticks a dish; puts away a cancelled ticket |

### Payments, offers and vouchers for staff
| Function | Who | Effect |
|---|---|---|
| `get_payments(p_location_id)` | `tender.write` | The last 100 online payments with their events, and the deposit rule |
| `refund_online_payment(...)` | `refund.write` | Up to what is left and not on a bill. Needs a reason. The same `p_key` counts once |
| `save_deposit(...)` | `branch.write` | Amount for each guest, and from how many guests |
| `set_payment_scenario(...)` | `branch.write` | The simulator's next answer. Refused outside a demo |
| `get_offers(p_location_id)`, `save_offer(...)` | `vouchers.write` | Offers with their uses; adds or changes one |
| `issue_voucher(...)` | `vouchers.write` | Returns the full code. It is never shown again, except to the same `p_key` |
| `get_voucher(p_voucher_id)`, `set_voucher(...)` | `vouchers.write` | Every change of one voucher; withdraws it or lets it work again |

### Messages to guests
| Function | Who | Effect |
|---|---|---|
| `get_notifications(p_location_id, p_status, p_before)` | `guest_contact.read` | 50 messages with their attempts, and how many have each status. The address is partly hidden |
| `retry_notification(p_location_id, p_message_id)` | `branch.write` | Tries a failed message again and returns its new status |
| `set_notifications_failing(p_location_id, p_failing)` | `branch.write` | Makes attempts fail. Refused outside a demo |

A job in the database writes the messages. No function starts it. Send `accept-language: nl` with a booking, order or inquiry to get its messages in Dutch.

### Stock and purchases
| Function | Who | Effect |
|---|---|---|
| `get_stock(p_location_id)`, `list_movements(...)` | `stock_reports.read` | Ingredients with balances, recipes and portions left; the ledger, 50 lines at a time |
| `save_ingredient(...)` | `stock.write` | Name, unit and warning level. The unit is fixed once it is in use |
| `adjust_stock(...)` | `stock.write` | Waste or a count, with a reason. The same `p_key` counts once |
| `save_recipe(...)` | `stock.write` | Adds a version. `p_number` is the version it replaces |
| `get_purchases(p_location_id)`, `save_supplier(...)`, `save_purchase(...)` | `stock.write` | Suppliers and purchases. Only a draft can be edited |
| `set_purchase_status(...)` | `stock.write` | Marks a draft as ordered, or closes a purchase. Nothing is sent |
| `receive_purchase(...)` | `stock.write` | A delivery, in base units, up to what is still expected. The same `p_key` counts once |

Accepting an order takes stock and fails with `out_of_stock` if there is too little. The message names what is missing.

### Reports
| Function | Who | Effect |
|---|---|---|
| `get_report(p_from, p_to, p_location_id or p_currency)` | `reports.read` | Totals, days, restaurants, peak times, orders, payments, dishes and stock. At most 92 days. A currency means every restaurant with that currency in which the person has the right |
| `export_report(p_table, ...)` | `reports.read` | CSV text of `days`, `dishes` or `stock`. Each export is recorded |

`occupancy`, `cancelRate` and `average` are `null` when there is nothing to divide by. A text cell that starts like a formula gets an apostrophe in front.

### Staff bookings and floor
| Function | Who | Effect |
|---|---|---|
| `list_reservations(...)`, `get_floor(p_location_id, p_at)` | `floor.read` | Up to a week of bookings, and every table at one moment |
| `get_reservation(...)`, `find_staff_times(...)`, `add_reservation(...)`, `move_reservation(...)`, `set_reservation_status(...)` | `reservations.write` | Phone bookings, walk-ins, moves and status |
| `correct_reservation(...)` | `branch.write` | Reopens a finished booking, with a reason, if the table is free |
| `block_tables(...)`, `release_block(...)` | `reservations.write` | Takes tables out of use for a time |
| `save_area(...)`, `save_table(...)`, `add_table_group(...)`, `remove_table_group(...)` | `branch.write` | The floor |
| `add_closure(...)`, `remove_closure(...)`, `set_manual_confirmation(...)` | `branch.write` | A closure that touches bookings must be confirmed |
| `list_waitlist(...)`, `offer_table(...)`, `close_waitlist_entry(...)` | `reservations.write` | The waitlist |
| `list_inquiries(...)`, `update_inquiry(...)`, `list_messages(...)`, `set_message_status(...)` | `events.write` | Quotes also need `events.quote` |

Every save that takes `p_version` is refused if the record changed since that version. All changes are recorded in `audit_events`.

## Errors
`{ code, message, details }`, where `details` is JSON text holding `correlationId` and `fieldErrors`. Send `x-correlation-id` (a UUID) to choose the ID.

| Status | Codes |
|---|---|
| 400 | `invalid` |
| 401 | `sign_in_required` |
| 403 | `forbidden`, `confirmed_email_required` |
| 404 | `not_found`, `no_demo`. A branch you cannot access looks the same as one that does not exist |
| 409 | `changed_elsewhere`, `no_table`, `limit_reached`, `not_allowed`, `not_ready`, `out_of_stock`, `quote_changed` |
| 429 | `rate_limited` with `Retry-After`, `demo_limit` |
| 503 | `demo_full`, `unavailable` |
