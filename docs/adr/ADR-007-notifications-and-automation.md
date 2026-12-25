# ADR-007: Notifications, scheduler, n8n and payment adapter
Status: **accepted by the owner, 25 Dec 2026**.

- Business changes write an outbox row in the same transaction. The dedup key is unique, for example `reservation:{id}:reminder:{version}:{time}`.
- A worker started by Supabase Cron claims small batches with `FOR UPDATE SKIP LOCKED` and an expiring lease. It checks current status, version and consent before capture, so cancelled or moved bookings do not trigger old reminders.
- Three retries with increasing delay, then "failed" for a manager to review. Replaying keeps the same dedup key.
- **Capture only.** Messages appear in the in-app log. No email or SMS adapter exists in the demo build, and unknown modes stop the worker.
- Reminders run 24 hours before arrival. Bookings made later than that get no backdated reminder. The daily summary is due at 08:00 branch time and is unique per branch and date.
- Events recorded from Phase 6 remain queued until the worker arrives in Phase 11, and the interface labels them "queued".
- **n8n:** optional local workflow using synthetic data. A database setting selects either n8n or the native worker, never both. If it is not run, it is documented as untested.
- **Payments:** the adapter interface has one implementation, the simulator. A real provider's test mode requires separate approval, signature checks on raw bytes, replay protection, and matching of amount and currency.
