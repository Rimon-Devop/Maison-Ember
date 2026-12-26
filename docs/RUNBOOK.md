# Runbook
For the person who keeps the site running. Commands were run on 26 December 2026 in a Linux container. On Windows use WSL.

## Start from nothing
Needs Git, Node 22.13 or newer, and Docker.

```bash
npm ci
```

```bash
npm run db:start
```

Copy `.env.example` to `.env.local`, fill in the address and the publishable key that the command printed, then:

```bash
npm run dev
```

Open `http://localhost:3000/admin/access/` and start a private demo. 

### The first owner
Everyone else is invited in the staff area, but somebody has to be first. Register an account on the site, confirm the email, and run this once in the database with that address:

```sql
insert into app.memberships (org_id, user_id, display_name, is_owner)
select o.id, u.id, 'Owner', true from app.organizations o, auth.users u
where o.kind = 'portfolio' and u.email = 'owner@example.invalid';
```

The site then asks this person to set up the second sign-in step.

## Check everything
| What | Command | Warning |
|---|---|---|
| Code, build and browser tests | `npm run check` | - |
| Database rules | `npm run test:db` | Erases the local database |
| Connected site | `npm run test:e2e:backend` | Erases the local database |
| Restore | `npm run test:restore` | Uses a separate copy |
| Speed | `npm run test:speed` after a build | - |

## Change the database
1. Add a new file in `supabase/migrations`. Never edit one that was already used.
2. Run `npm run test:db`, then `npm run db:types`, and commit both.
3. On a hosted project: make a backup first, then `npx supabase db push`. A mistake is fixed with another migration, not by going back.

## Back up and restore
`npm run test:restore` copies the local database into an empty one, compares every table, rule and right, and removes the copy. It also proves that private links still work, because their secret is part of the backup. **Keep a backup as safe as the database itself.**

For a hosted project use `npx supabase db dump` for the structure and again with `--data-only` for the rows, and restore into a new project before you trust it. This has not been tried, because no hosted project exists.

## When something is wrong
| What people see | First check |
|---|---|
| "The restaurants cannot be reached right now" | Is the backend running? A free Supabase project pauses after a week without visitors. Resume it in the dashboard |
| "The demo is full" | 40 demos are active. They end by themselves after two hours |
| Nobody gets messages | None are sent, by design. Read them in the staff area under "Messages to guests" |
| A new page text is missing in search results | Run `node scripts/pull-content.mjs`, then build and publish again |
| Somebody lost the phone with their sign-in codes | Only a person with access to the backend can remove the second step (ADR-011) |
| Old site after publishing | Reload without cache. GitHub Pages keeps files for ten minutes |

## If a key leaks
Create a new one in the Supabase dashboard, remove the old one, build and publish again, and read the activity list for that time. The publishable key is public by design. The secret key is not used by this site at all.

## Go back to an earlier version
Run the publishing workflow for the last good version. Do not force-push.
