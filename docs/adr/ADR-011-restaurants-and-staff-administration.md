# ADR-011: Restaurants and staff administration
Status: **accepted by the owner, 25 Dec 2026** (standing approval for all phases).

## Decisions
1. **Who changes what.** Owners add, name, publish and archive restaurants. Owners and managers change guest information, booking rules, hours and staff at their own restaurants. Only owners appoint managers or allow refunds.
2. **Currency and time zone lock at the first publication.** Later bookings and prices would otherwise change meaning. The web address never changes.
3. **Archiving instead of deleting.** A published restaurant is taken off the site first. Archiving pauses its staff access and keeps its records. The last restaurant cannot be archived.
4. **No silent overwriting.** Each save names the version it started from. If someone else saved in between, the save is refused and the person loads the latest version.
5. **Invitations are links, not emails.** The secret is shown once, stored only as a hash, works once for 7 days, and only for a confirmed account with the invited address. It stops working if the inviter loses the right to invite. Owners cannot be invited.
6. **Second sign-in step.** Owners, managers and anyone who has set up an authenticator app need a code before the database gives them any staff rights. Demo visitors do not.
7. **New restaurants use `/location/?slug=`.** A static site has no page for a restaurant added after the build. The next build could add one. Until later phases give it a menu and bookings, the page says that they are not available.
8. **The public site keeps its built details if the backend fails** and says so. It never shows a restaurant as missing because of an outage.
9. **No TanStack Query.** Lists reload after every change and when the tab becomes visible again, and each belongs to one restaurant. Reconsider it for the live floor and kitchen screens.

## Differences from docs/05
- Slot length, table time and reset time belong to the restaurant, not to each service.
- A service ends by midnight. Overnight services are not supported.
- Closures and special dates come with bookings in Phase 6.

## Limits to know
- **Lost phone:** only someone with access to the hosted backend can remove the second step.
- **First set-up:** a stolen password is enough to set up the app on an owner account that never did so. Set it up at once when a real account is created.
- Up to 30 restaurants per group and 8 in a demo.
