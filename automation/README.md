# Message workflow for n8n: a demonstration
`n8n-messages-demo.json` shows how confirmations and reminders are checked before they are written. It uses invented bookings inside the file. It has no credentials, does not read the site's database and sends nothing.

**The site does not use it.** The job in the database is the only one that handles real events, so a message can never be written twice. See [ADR-018](../docs/adr/ADR-018-messages-to-guests.md).

Tested on 26 December 2026 with n8n 1.123.112 from npm: imported and run on the command line. Of six sample events, three were written and three were not: a cancelled booking, a changed booking and a repeated event.

```bash
npx n8n@1 import:workflow --input=automation/n8n-messages-demo.json
```

```bash
npx n8n@1 execute --id=maisonEmberDemo1
```
