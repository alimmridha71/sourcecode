# Emergency security release — exposed secrets removed from the production Worker

> **Status summary (2026-11-30):** The production emergency release was completed on 2026-11-30: the production Worker runs clean build version `d7defa3b`, the exposed legacy Supabase keys are revoked (legacy keys disabled), and the test passwords have been rotated. Migration 8 is **not applied** to production, and the latest marketplace security patch is **not deployed**. Staging remains separately deployed (`sourcehub-staging`, migrations 1–8). Still open: payment gateway sandbox testing (incomplete); Resend and custom domain (not configured); owner-only GitHub/Supabase/Cloudflare/R2 credential revocations (pending); daily maintenance scheduler (not configured); CI deploy token `CLOUDFLARE_API_TOKEN` (missing).

**Status: COMPLETED on 2026-11-30 with the owner's approval.** This file records what was done, and keeps the procedure for reuse.

No secret or credential values appear in this document. Only names do.

## Result

| Step | Result |
| --- | --- |
| 0. Rollback point recorded | `abc47ade-8c43-464b-906f-523a06119af5` (the exposed version — see "Rollback": do **not** return to it) |
| 1. Clean build of commit `715bd15` (the production app version, unchanged) | ✅ no bundled variables; two independent secret scans clean |
| 2. Upload (not live) | version `ded1fc23-508a-42bd-9800-b3f7a16c225e`. This intermediate version still carries the **old** Worker secrets; it was never deployed. |
| 3. New secrets attached | version `d7defa3b-497f-4c9c-9941-82ac89128ff2` with `NEXT_PUBLIC_SUPABASE_URL`, `NEXT_PUBLIC_SUPABASE_ANON_KEY`, `SUPABASE_SERVICE_ROLE_KEY`, `FILE_URL_SECRET`, `CRON_SECRET` |
| 4. Deployed at 100% | ✅ `d7defa3b` is live (re-confirmed on 2026-11-30 with `wrangler deployments status`) |
| 5. Verified | ✅ `/`, `/products`, `/membership`, `/reviews`, `/login`, `/cart` and a product page return 200. The catalogue and assistant read the database. **The live Worker code was downloaded and scanned: no secrets.** |
| 6. Legacy Supabase keys disabled | ✅ The old service-role key is rejected (401) as `apikey` and as `Bearer` (after ~80 s); 18/18 later attempts with old keys were rejected; the site still returns 200. Re-confirmed: production `legacy API keys enabled = false`. |
| 7. Clean-up | ✅ `.env.local` switched to the new values; `.env.production.pending` deleted; release worktree removed |

After the release, the owner logged in to `/admin` on the live site with the rotated test-admin password. Production Supabase Auth logs show normal password logins, and the dashboard and settings pages work.

### What it did and did not change

| Did | Did not |
| --- | --- |
| Redeployed the **same application version** (commit `715bd15`) built **without** `.env` files | Deploy the newer marketplace code (security patch, migration 8, staging work) |
| Switched to newly created Supabase keys (publishable `rotated_2026_11_30_pub`, secret `rotated_2026_11_30_srv`) and new `FILE_URL_SECRET` / `CRON_SECRET` | Change the database schema or apply migrations |
| Disabled the legacy Supabase keys (revoking the exposed service-role key) | Change customer-facing features, prices or settings |

Why: the previous live version `abc47ade` was built with `.env.local`. Scanning its downloaded code found `SUPABASE_SERVICE_ROLE_KEY`, `CRON_SECRET`, `FILE_URL_SECRET`, `E2E_ADMIN_PASSWORD` and `E2E_CUSTOMER_PASSWORD`. The two test passwords had already been rotated earlier the same day.

## Rollback — read before rolling back

**Safe rollback target: `d7defa3b-497f-4c9c-9941-82ac89128ff2`** (the current clean version). If a future production deploy breaks, roll back to it:

```bash
npx wrangler rollback d7defa3b-497f-4c9c-9941-82ac89128ff2
```

**Do not roll back to `abc47ade-…` or `ded1fc23-…`.** It would not just "undo" the release:

1. **It would not work by itself.** `abc47ade` has the old legacy anon key compiled into its code, and its Worker secrets are the old legacy service-role key. With legacy keys disabled, it cannot reach Supabase: catalogue, login and admin would all fail.
2. **Making it work means re-enabling the legacy Supabase keys.** In Supabase this is one switch (Settings → API Keys, or `PUT /v1/projects/hummczdommcrusxbleog/api-keys/legacy?enabled=true`), and it re-enables **both** legacy keys:
   - the **exposed service-role key becomes valid again**. Anyone holding it (it was in the old Worker code, in chat and in local files) gets **full database access that bypasses RLS**: read and change every order, customer, payment and entitlement, give themselves downloads, read private file records;
   - the legacy anon key becomes valid again (low risk: it is public by design);
   - the new keys keep working, and user sessions are not affected.
3. **The old version also brings back the old `FILE_URL_SECRET` and `CRON_SECRET`.** They are compiled into its code and bound as its secrets. With the old `FILE_URL_SECRET`, someone who saw that code could **forge signed download links for any paid file**. With the old `CRON_SECRET`, they could trigger the maintenance job.
4. `ded1fc23` has the clean code but the **old** Worker secrets, so the same problems apply.

If the old version were ever unavoidable: re-enable legacy keys only for the shortest possible time, fix forward, then disable them again and verify the old service-role key returns 401 as `apikey` and as `Bearer`. The safer alternative is always to roll back to `d7defa3b` or fix forward.

Expected side effects of this release (already happened): download links issued just before the switch stopped working (new `FILE_URL_SECRET`); customers simply click Download again. No sessions were logged out.

## Procedure used (for reuse in a future secret rotation)

Run from the folder that contains `sourcehub/`. Keep new values only in a git-ignored file (e.g. `.env.production.pending`); never print them.

1. **Record the rollback point:** `npx wrangler deployments status`.
2. **Create new credentials** alongside the old ones: Supabase publishable + secret key (Settings → API Keys, or the Management API), new `FILE_URL_SECRET` and `CRON_SECRET` (`node -e "console.log(require('crypto').randomBytes(32).toString('base64url'))"`). Verify the new keys read-only.
3. **Clean build** of the version to ship, with the new public key:
   `node scripts/cf-build-clean.mjs --env production --from .env.production.pending`. It must end with `Clean production build OK … secret scan: clean.` Then run `node scripts/scan-secrets.mjs .open-next` (must print `no secrets found`).
4. **Upload** (not live): `node node_modules/@opennextjs/cloudflare/dist/cli/index.js upload` and note the version ID.
5. **Attach secrets** as a new version (not live). Write a temporary `secrets.json` with the five names above, then `npx wrangler versions secret bulk secrets.json --message "rotated secrets"`, then **delete `secrets.json`**. Check with `npx wrangler versions view <id>`.
6. **Deploy:** `npx wrangler versions deploy <id>@100% -y`.
7. **Verify:** public pages return 200, the admin pages work, and the live code is scanned (see "Scanning the deployed Worker" in `DEPLOYMENT.md`).
8. **Revoke the old credentials.** For Supabase legacy keys: Settings → API Keys → disable legacy keys. Wait ~3 min and confirm the old service-role key gets 401 as `apikey` and as `Bearer`.
9. **Clean up:** update `.env.local`, delete the pending file.

The same procedure was rehearsed on staging first (2026-11-30): staging also has legacy keys disabled and was fully retested afterwards.

## Still open after this release (owner actions — see `SECURITY_CHECKLIST.md`)

Revoke the credentials that were pasted in chat (GitHub token, Supabase personal access token, Cloudflare API tokens, R2 access keys), change the Supabase account password and enable 2FA, and delete or secure `credential.md`.
