# ADR-010: Backend foundation
Status: **proposed, waiting for the Phase 3 security review**. 25 Dec 2026.

## Decisions
1. **One exposed schema.** Browsers reach only `api`: three read-only views and ten functions. Tables live in `app`; secrets, rate limits and guest links live in `private`. Row rules still apply under the views, so one mistaken grant does not open the data.
2. **Demo start is a database function, not an Edge Function.** This changes ADR-008 step 1 in form only. One transaction creates the demo or nothing, and there is one less service to secure.
3. **Every request checks the live session.** Signing out, a ban, a password change or a role change applies on the next request, not when the token expires. The cost is one indexed lookup per request.
4. **Roles never come from the token.** They are read from the membership tables each time.
5. **The audience claim is checked in our function.** Testing showed that the local API accepts a correctly signed token meant for another service.
6. **Errors have one shape:** code, plain message, correlation ID and field messages. Database text is not shown to people.

## Left for later
| Item | Phase | Until then |
|---|---|---|
| Staff invitations | 4 | Staff members can only be added in the database |
| Second sign-in step for owners and managers | 4, before any hosted staff account | Do not create real privileged accounts on a hosted project |
| Platform-wide super admin | Not built | Owners are limited to their own organisation |
| TanStack Query | 4 | Two small lists do not need a cache |

## Must be verified on the hosted project
- **The visitor's address.** Limits per address trust `cf-connecting-ip`, then the last forwarded address. Locally a caller can set these headers. If the hosted gateway passes on a caller's own value, the per-address limits can be avoided, and only the cap of 40 demos and Auth's own limits remain.
- Scheduled cleanup, Vault and the anonymous sign-in limit.
- Email sign-up stays closed on a hosted demo until a mail provider is approved (ADR-006).
