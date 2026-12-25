# ADR-008: Public demo sessions
Status: **accepted by the owner, 25 Dec 2026**. Sizes are planning estimates to measure in Phase 4.

## Decision
Each visitor gets a private, temporary copy of the restaurant:
1. "Start demo" creates a Supabase anonymous user and calls a throttled function.
2. The function creates a new organization from a small template and links it to that user.
3. Normal membership and RLS rules protect it. The demo has no special read or write path.
4. A role switcher changes the membership inside that organization only, so visitors experience real permission denials.
5. After expiry, access stops immediately. A scheduled job deletes the organization and anonymous user in small batches.

| Limit | Starting value |
|---|---|
| Session length | 2 hours |
| Active sessions | 40 |
| Starts per IP | 3 per hour (Supabase also limits anonymous sign-ins to 30 per hour per IP) |
| Writes | 200 per session |
| Cart, page and note size | 20 items, 50 rows, 300 characters |
| Target size per session | Under 2 MB, about 80 MB in total |

At the limit, visitors see a clear "demo is full" message and can still browse the public site.

## Privacy
Guest details are prefilled with invented names and `example.invalid` addresses. The server rejects other email domains in demo organizations. No uploads, outgoing messages, card fields or third-party analytics. Abuse limits store a keyed, daily-rotating hash of the IP address, not the address itself.

CAPTCHA is not included because it adds a third-party script. Add it only if abuse occurs and the owner approves.

## Release condition
Two parallel sessions must fail to read, change, reset or subscribe to each other, including with copied IDs. If that proof fails on the hosted project, the public release falls back to a read-only demo and a recording of the tested local system.
