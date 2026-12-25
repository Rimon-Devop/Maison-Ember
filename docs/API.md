# API contracts
Phase 3. The source of truth is `supabase/migrations`; types are generated into `lib/api/database.types.ts` with `npm run db:types`.

All calls need the publishable key. Everything except `public_locations` also needs a signed-in session.

## Views, read only
| View | Who | Returns |
|---|---|---|
| `public_locations` | Everyone | Active branches of the public restaurant |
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
| `my_demo()` | Signed in | End time and changes left |
| `start_demo()` | Anonymous session | One private copy; repeated calls return the same one |
| `switch_demo_role(p_role, p_location_slug)` | Demo visitor | Changes your role in your copy |
| `reset_demo()`, `end_demo()` | Demo visitor | Restores or deletes your copy |

## Errors
`{ code, message, details }`, where `details` is JSON text holding `correlationId` and `fieldErrors`. Send `x-correlation-id` (a UUID) to choose the ID.

| Status | Codes |
|---|---|
| 400 | `invalid` |
| 401 | `sign_in_required` |
| 403 | `forbidden`, `confirmed_email_required` |
| 404 | `not_found`, `no_demo`. A branch you cannot access looks the same as one that does not exist |
| 429 | `rate_limited` with `Retry-After`, `demo_limit` |
| 503 | `demo_full`, `unavailable` |

Guest links (`private.issue_guest_token`, `private.redeem_guest_token`) are not callable from a browser until Phase 6 uses them.
