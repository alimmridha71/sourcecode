# Emergency security release — remove exposed secrets from the production Worker

**Status: EXECUTED 2026-11-30 with the owner's approval — completed successfully.**

| Step | Result |
| --- | --- |
| 0. Rollback point | `abc47ade-8c43-464b-906f-523a06119af5` |
| 1. Clean build of `715bd15` with the new public key | ✅ no bundled variables; two independent secret scans clean |
| 2. Upload (not live) | version `ded1fc23-508a-42bd-9800-b3f7a16c225e` |
| 3. New secrets attached | version `d7defa3b-497f-4c9c-9941-82ac89128ff2` (NEXT_PUBLIC_SUPABASE_URL, NEXT_PUBLIC_SUPABASE_ANON_KEY, SUPABASE_SERVICE_ROLE_KEY, FILE_URL_SECRET, CRON_SECRET) |
| 4. Deployed at 100% | ✅ `d7defa3b…` live |
| 5. Verified | ✅ `/`, `/products`, `/membership`, `/reviews`, `/login`, `/cart`, a product page → 200; catalogue and assistant read the database; **live Worker code downloaded and scanned: no secrets** |
| 6. Legacy keys disabled | ✅ old service-role key rejected (401) as `apikey` and as `Bearer` after ~80 s; 18/18 later attempts with old keys rejected; site still 200 |
| 7. Clean-up | ✅ `.env.local` switched to the new values; `.env.production.pending` (both copies) deleted; release worktree removed |

Admin login was verified on the same build locally before the release (test credentials are not entered on the production site by automation).

---


## What this release does — and does not do

| Does | Does not |
| --- | --- |
| Redeploys the **current production application version** (commit `715bd15`, unchanged) built **without** `.env` files | Deploy the newer marketplace code (security patch, staging work) |
| Switches the Worker to **newly created** Supabase keys and new `FILE_URL_SECRET` / `CRON_SECRET` | Apply migrations or change the database schema |
| Revokes the exposed Supabase service-role key (disables legacy API keys) | Change any customer-facing feature, price or setting |

## Why

The live Worker (version `abc47ade-8c43-464b-906f-523a06119af5`, deployed 2026-11-29) was built with `.env.local`, so its code contains — verified by downloading and scanning it (values never printed):
`SUPABASE_SERVICE_ROLE_KEY`, `CRON_SECRET`, `FILE_URL_SECRET`, `E2E_ADMIN_PASSWORD`, `E2E_CUSTOMER_PASSWORD`.
The two test-account passwords are **already rotated** (2026-11-30). The rest needs this release.

## Prepared and verified (2026-11-30)

- New production Supabase keys created alongside the old ones: publishable `rotated_2026_11_30_pub`, secret `rotated_2026_11_30_srv`. Verified read-only: both work; the secret key reads private tables.
- New `FILE_URL_SECRET` and `CRON_SECRET` generated.
- All of the above are only in the git-ignored `sourcehub/.env.production.pending` (never printed, never committed).
- Release artifact: worktree `../sourcehub-hotfix-715bd15` (commit `715bd15` + the clean-build and scan scripts only). Clean build OK; scanned against every known old and new secret → **none found**; the new publishable key is inlined and the old legacy anon key appears nowhere.
- Smoke-tested **locally** (wrangler dev on localhost, production database, read-only): `/`, `/products`, `/membership`, `/reviews`, `/login`, a product page → 200; catalogue loads; assistant answers; production test admin logs in and `/admin`, `/admin/products`, `/admin/orders`, `/admin/settings` load.
- **Full rehearsal on staging** (same steps, same key types): new keys + new secrets → versioned deploy → legacy keys disabled → old service-role key rejected (also as a Bearer JWT) after ~2–3 min → staging still fully working (payments 8/8, e2e 68/68, UI journeys 13/13).

## Steps (run from `D:\Vibe codeing 01\Source code sales website`)

Expected duration ~15 minutes. Have the Supabase dashboard and Cloudflare dashboard open.

**0. Record the rollback point**

```bash
cd sourcehub-hotfix-715bd15
npx wrangler deployments status          # expect (100%) abc47ade-8c43-464b-906f-523a06119af5
```

**1. Fresh clean build of the current production code with the NEW public key**

```bash
cp ../sourcehub/.env.production.pending .
node scripts/cf-build-clean.mjs --env production --from .env.production.pending
# must end with: "Clean production build OK. Bundled variables: (none); secret scan: clean."
cd ../sourcehub && node scripts/scan-secrets.mjs ../sourcehub-hotfix-715bd15/.open-next && cd ../sourcehub-hotfix-715bd15
# must print: "no secrets found"
```

**2. Upload as a new version (not live yet)**

```bash
node node_modules/@opennextjs/cloudflare/dist/cli/index.js upload
# note "Worker Version ID: <VERSION_A>"
```

**3. Attach the new secrets → new version (still not live)**

```bash
node -e "const fs=require('fs');const e=Object.fromEntries(fs.readFileSync('.env.production.pending','utf8').split(/\r?\n/).filter(l=>l.includes('=')&&!l.startsWith('#')).map(l=>[l.slice(0,l.indexOf('=')),l.slice(l.indexOf('=')+1)]));fs.writeFileSync('secrets.json',JSON.stringify({NEXT_PUBLIC_SUPABASE_URL:e.NEXT_PUBLIC_SUPABASE_URL,NEXT_PUBLIC_SUPABASE_ANON_KEY:e.NEXT_PUBLIC_SUPABASE_ANON_KEY,SUPABASE_SERVICE_ROLE_KEY:e.SUPABASE_SERVICE_ROLE_KEY,FILE_URL_SECRET:e.FILE_URL_SECRET,CRON_SECRET:e.CRON_SECRET}))"
npx wrangler versions secret bulk secrets.json --message "emergency: rotated secrets"
rm secrets.json
# note the new version id <VERSION_B>; check: npx wrangler versions view <VERSION_B>  (Message = emergency: rotated secrets)
```

**4. Deploy**

```bash
npx wrangler versions deploy <VERSION_B>@100% -y --message "emergency secret release"
```

**5. Verify production (within 5 minutes)**

```bash
for p in / /products /membership /reviews /login; do curl -s -o /dev/null -w "%{http_code} $p\n" https://sourcehub.flixbangla.workers.dev$p; done   # all 200
```
- Log in as the admin, open `/admin`, `/admin/orders`, `/admin/settings` (Integrations: supabase configured).
- Download and scan the live bundle (see "Scanning the deployed Worker" in DEPLOYMENT.md) → `no secrets found`.

**6. Revoke the exposed key (point of no easy return)**

Supabase dashboard → Project `sourcecode` → Settings → API Keys → *Disable legacy API keys* (or `PUT /v1/projects/hummczdommcrusxbleog/api-keys/legacy?enabled=false`). Wait ~3 minutes, then:
- old service-role key → **401** (as `apikey` and as `Bearer`),
- the site and admin still work (repeat step 5).

**7. Clean up**

- Replace the `NEXT_PUBLIC_SUPABASE_ANON_KEY`, `SUPABASE_SERVICE_ROLE_KEY`, `FILE_URL_SECRET`, `CRON_SECRET` lines in `sourcehub/.env.local` with the pending values, then delete `.env.production.pending` (both copies) and `.dev.vars` in the worktree.
- Remove the worktree when done: `git -C sourcehub worktree remove ../sourcehub-hotfix-715bd15`.

## Rollback

| When | How | Note |
| --- | --- | --- |
| Before step 4 | Nothing to roll back (uploaded versions are not live) | — |
| After step 4, **before** step 6 | `npx wrangler rollback abc47ade-8c43-464b-906f-523a06119af5` | Old version uses the legacy keys, which still work. It re-exposes nothing new but keeps the bundled secrets live, so fix forward as soon as possible. |
| After step 6 | Prefer **fix forward**. If the old version must come back: re-enable legacy keys (Settings → API Keys, or `…/api-keys/legacy?enabled=true`), then `wrangler rollback abc47ade-…` | Re-enabling legacy keys revives the exposed service-role key. Only as a last resort. |

Side effects to expect: download links issued in the last few minutes stop working (new `FILE_URL_SECRET`) — customers just click Download again. No sessions are logged out (session signing keys are unchanged).

## Not part of this release (owner actions — dashboards only)

See the rotation checklist in `docs/SECURITY_CHECKLIST.md`: GitHub token, Supabase personal access token, Cloudflare API tokens, R2 access keys, Supabase account password, `credential.md`.
