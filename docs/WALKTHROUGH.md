# Walkthrough in two minutes
The films are in [public/recordings](../public/recordings): `phone.mp4` (37 seconds) and `house.mp4` (76 seconds), with captions. They have no sound. This text can be read aloud over them.

| Film | Shows | Say |
|---|---|---|
| Phone | Choosing a time, details, booking | A guest books in under a minute. The table is reserved in the database, not only on the screen |
| Phone | Moving the booking | If the new time is taken, the old table stays safe |
| Phone | Pickup order, Dutch | The server checks every price. The language is one tap away |
| House | Starting a demo | Each visitor gets a private copy with invented data |
| House | Reservations, floor | Staff see the same booking at once |
| House | Till, kitchen | One order, one ticket, one bill |
| House | Payment, receipt | Simulated, with split bills and refunds |
| House | Stock | Cooking takes the ingredients of the recipe |
| House | Reports | Counted from the same rows |
| House | Kitchen role | The cook loses the reports, and the database agrees |

## Do it yourself
Start the site as the [runbook](RUNBOOK.md) describes and open a private demo.
1. **Booking:** book as a guest from the demo, find it under Reservations, then cancel it. The table is free again.
2. **Rights:** switch to Kitchen and open `/admin/analytics/`. Switch back to Owner.
3. **Dinner to report:** order at the till, cook, serve, pay, close. Compare Stock and Reports before and after.

## Questions people ask
- **How can two guests not get the same table?** Each booking stores its table and time, and a rule in the database refuses overlaps. The code also locks the restaurant for a moment, so the second guest gets a clear answer.
- **What stops a cook from reading guest data?** Tables have no direct access. Every function asks which role the person has at that restaurant.
- **How do you know the stock is right?** The balance must equal the sum of its movements, and the movements cannot be changed.
- **What if the database is lost?** `npm run test:restore` proves that a backup brings everything back.

## Film again
With the local backend freshly reset and the connected site built:

```bash
npm run test:e2e:backend
```

```bash
npm run db:reset
```

```bash
NEXT_PUBLIC_BASE_PATH=/Maison-Ember node scripts/record-walkthrough.mjs public/recordings house
```
