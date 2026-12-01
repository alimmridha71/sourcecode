# Production migration runbook — migrations 0008 + 0009

**Status (2026-12-01):** not applied to production. Production has migrations 1–7. Staging has 1–9.

**Who:** the owner, at release time, after the go/no-go in `RELEASE_READINESS.md`. Nothing in this file has been run against production.

| Migration | Adds | Changes existing data? |
| --- | --- | --- |
| `20261130000008_security_hardening.sql` | `payment_reviews` table, safer payment/refund functions, locked review columns | No — new table + replaced functions/policies |
| `20261201000009_email_and_maintenance.sql` | `email_logs` dedupe/delivery columns (NULL for old rows), wider status check, `maintenance_runs`, `purge_rate_limits()` | No — new columns are NULL, new table is empty |

## Verified before release (no production access needed)

- `tests/db/upgrade-0008-0009.test.ts` (7 tests, real Postgres via PGlite) runs the **exact production path**:
  1. Build migrations 1–7 + seed, with existing customers, paid orders and email logs in every status.
  2. Apply 0008, then 0009.
  3. Every existing row is unchanged, and the new constraints, RLS and grants work.
  4. Existing customers keep their access, and new purchases work.
  5. Roll back 0009, then 0008: no rows are lost.
  6. Re-apply both.
- `tests/db/upgrade-0008.test.ts` covers the 0008 journeys in detail.
- Staging has run 1–9 since 2026-12-01, under the full regression and hourly maintenance.

## Order of operations (code and database together)

The new code needs both migrations, and the old code still works on the new schema, apart from customer review edits, which can fail between steps 4 and 5. So **migrate first, then deploy at once**. To roll back: **code first, then the database**.

1. **Preflight (read-only, safe to run any time):**
   ```bash
   # SUPABASE_DB_URL = production pooler URL (Supabase → Connect → Session pooler); keep it out of files
   node scripts/db-apply.mjs --dry-run
   ```
   Expect the following, and stop if the output differs:
   - `target: production (hummczdommcrusxbleog) — DRY RUN, read-only`
   - `applied (7/9)`
   - `pending: …0008…, …0009…`
   - `✓ preflight OK`

   Write down the row counts it prints.
2. **Backup:** Supabase → Database → Backups (or `supabase db dump`). Keep the file outside the repo.
3. **Upload the new code without making it live:** after a clean build, run `npx opennextjs-cloudflare upload` and note the version ID. The live version stays `d7defa3b` for now.
4. **Apply:**
   ```bash
   node scripts/db-apply.mjs --confirm-production=hummczdommcrusxbleog
   ```
   Expect `apply …0008…`, then `apply …0009…`. Each file runs in its own transaction: if a file fails, it rolls back completely and the script stops.
5. **Deploy immediately:** `npx wrangler versions deploy <id>@100% -y`. Then run `npm run deploy:cron`; this needs a free Cron Trigger slot (`RELEASE_READINESS.md` §4).
6. **Verify:**
   - `node scripts/db-apply.mjs --dry-run` shows `applied (9/9)`, and the row counts equal step 1's;
   - Admin → Payments shows the review queue, and Admin → Emails shows the setup check and the run log;
   - `maintenance_runs` gets rows at the next :17;
   - production e2e passes (`E2E_BASE_URL=https://sourcehub.flixbangla.workers.dev npm run test:e2e`).

## Guard rails in `scripts/db-apply.mjs`

- It prints the target environment and project ref before doing anything.
- Writing to production needs `--confirm-production=hummczdommcrusxbleog`. Without it (or with the wrong value), it exits with code 2 before connecting. This is tested.
- An unknown database is refused.
- `--dry-run` uses only SELECTs, inside a `READ ONLY` transaction (direct connection). It does not even create the tracking table.
- Preflight conflict checks:
  - a table that a pending migration creates already exists without being recorded;
  - `email_logs` statuses that 0009's new check would reject;
  - migrations applied out of order.

## Rollback

1. Code: `npx wrangler rollback d7defa3b-497f-4c9c-9941-82ac89128ff2`. **Never** roll back to `abc47ade` or `ded1fc23`, which carry the old, exposed secrets.
2. Database, newest first. Each script is a single transaction and keeps the data:
   ```sql
   -- supabase/rollback/20261201000009_email_and_maintenance.down.sql
   -- supabase/rollback/20261130000008_security_hardening.down.sql
   delete from public._sourcehub_migrations where name in ('20261201000009_email_and_maintenance.sql', '20261130000008_security_hardening.sql');
   notify pgrst, 'reload schema';
   ```
   Effects:
   - 0009's down script folds `delivered`/`bounced`/`complained` back to `sent` and drops the run history.
   - 0008's down script keeps `payment_reviews` rows as an audit trail.
3. If data was damaged, restore the backup from step 2.

## Credentials needed (owner)

- The production DB connection string (session pooler), set as `SUPABASE_DB_URL` **in the shell only**.
- Do **not** use the Supabase personal access token that was pasted in chat. It is compromised, and the owner is revoking it. `db-apply` works with the DB URL alone.
