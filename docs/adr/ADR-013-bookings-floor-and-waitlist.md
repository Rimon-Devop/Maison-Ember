# ADR-013: Bookings, floor and waitlist
Status: **accepted under the owner's standing approval, 25 Dec 2026**. Carries out [ADR-002](ADR-002-reservations-and-time.md).

## Decisions
1. **Two protections against double booking.** Every change to a restaurant's tables first locks that restaurant's row, so changes happen one after another. The overlap rule on `table_occupancy` stays the last word, even for code that forgets the lock.
2. **The database picks the table.** The smallest free table that fits wins, then an approved group. Only groups listed by a manager are ever joined. Guests never see or send a table.
3. **Guests need no account.** A booking returns a private link once. The database keeps only a hash of it. The link sits after `#`, so it is not sent to the web server, and the page removes it from the address bar.
4. **Sending twice books once.** Each review page has a key. Repeating a request with the same key returns the first booking.
5. **Online changes stop 24 hours before the booking.** The limit follows the new time after a move. Staff can still change it.
6. **Manual confirmation keeps the table.** A request holds its table for at most 24 hours, then frees it. Times are checked when read, so nothing depends on the clean-up job being on time.
7. **A waitlist offer keeps no table.** Accepting looks for a free table again, and may fail if someone booked first. The guest then stays on the list.
8. **An inquiry never books anything.** Staff agree the evening, then add the booking or block the tables themselves.
9. **Contact details are limited.** Managers and owners see them in full, hosts see them masked, other roles see none. They are erased 30 days after the visit, 7 days after a waitlist date, 180 days after an inquiry and 90 days after a message.
10. **Demo visitors book in their own copy only**, from the overview's guest link.

## Differences from ADR-002 and docs/05
- ADR-002 planned to lock single tables and retry other candidates. One lock per restaurant is simpler, cannot deadlock and is fast enough for one dining room.
- Notifications are stored as `queued`. Nothing sends them before Phase 11.
- `held` exists for deposits but nothing uses it before Phase 10.
