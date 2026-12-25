# API contracts
Phases 3 to 5. The source of truth is `supabase/migrations`; types are generated into `lib/api/database.types.ts` with `npm run db:types`.

All calls need the publishable key. Everything except `public_locations`, `public_documents` and `get_photo` also needs a signed-in session.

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

Every save that takes `p_version` is refused if the record changed since that version. All changes are recorded in `audit_events`.

## Errors
`{ code, message, details }`, where `details` is JSON text holding `correlationId` and `fieldErrors`. Send `x-correlation-id` (a UUID) to choose the ID.

| Status | Codes |
|---|---|
| 400 | `invalid` |
| 401 | `sign_in_required` |
| 403 | `forbidden`, `confirmed_email_required` |
| 404 | `not_found`, `no_demo`. A branch you cannot access looks the same as one that does not exist |
| 409 | `changed_elsewhere`, `limit_reached`, `not_allowed`, `not_ready` |
| 429 | `rate_limited` with `Retry-After`, `demo_limit` |
| 503 | `demo_full`, `unavailable` |

Guest links (`private.issue_guest_token`, `private.redeem_guest_token`) are not callable from a browser until Phase 6 uses them.
