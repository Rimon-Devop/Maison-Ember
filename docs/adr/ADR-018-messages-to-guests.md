# ADR-018: Messages to guests
Status: **accepted under the owner's standing approval, 26 Dec 2026**. Builds what [ADR-007](ADR-007-notifications-and-automation.md) planned.

## Decisions
1. **Messages are written and kept, never sent.** No part of the project can send an email or a text message. Staff read the messages on `/admin/notifications/`.
2. **The job runs inside the database, every minute.** It needs no web address, so nobody outside can start it. Two jobs at once skip each other's messages.
3. **A message is checked when it is due, not when it is planned.** A cancelled or moved booking gets no old reminder. If several messages about one booking wait, only the newest is written.
4. **After 24 hours a message is too old** and is not written.
5. **Four attempts,** about 1, 5 and 25 minutes apart with some chance in the wait. Then the message waits for a manager, who can try again. The check in decision 3 runs again first.
6. **Only a private demo can make the service fail.** The public restaurants always work.
7. **Texts hold as little as possible:** place, time, number of guests and reference. No name, note or private link. The guest already has the link, and a copy in a log would open the booking.
8. **The language of a message is the one the guest used on the site.** The browser names it in the standard `accept-language` header, and it is stored with the contact details.
9. **Managers get a summary at 08:00** on the clock of each restaurant, also when the clocks change. If the job was down, it still comes until noon.
10. **Kept for 90 days,** and erased with the contact details of the guest if those go first.
11. **n8n is a demonstration only.** ADR-007 had a setting to choose the sender. A second sender is not needed, so there is no setting to get wrong.
