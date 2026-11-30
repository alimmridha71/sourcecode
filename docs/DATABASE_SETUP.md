# Database setup (Supabase)

## 1. Create the project

1. Create a project at supabase.com (choose a region close to Bangladesh, e.g. Singapore).
2. In **Project Settings → API**, copy:
   - Project URL → `NEXT_PUBLIC_SUPABASE_URL`
   - `anon` public key → `NEXT_PUBLIC_SUPABASE_ANON_KEY`
   - `service_role` key → `SUPABASE_SERVICE_ROLE_KEY` (**server only**: never in a `NEXT_PUBLIC_*` variable)

## 2. Apply migrations

Apply the migrations in order, using either option:

**Option A — Supabase CLI**

```bash
npx supabase login
npx supabase link --project-ref <your-project-ref>
npx supabase db push            # applies supabase/migrations/*
```

**Option B — SQL editor:** run these files in order, then the seed:

1. `supabase/migrations/20261129000001_schema.sql` — tables, enums, indexes
2. `supabase/migrations/20261129000002_functions.sql` — business functions and triggers
3. `supabase/migrations/20261129000003_rls.sql` — Row Level Security policies
4. `supabase/migrations/20261129000004_grants.sql` — explicit table privileges for the API roles
5. `supabase/migrations/20261129000005_marketing.sql` — sale end dates, product view counter
6. `supabase/migrations/20261129000006_video_reviews.sql` — video reviews / tutorials
7. `supabase/migrations/20261129000007_checkout_leads.sql` — incomplete orders tracker (checkout leads, auto-convert trigger)
8. `supabase/migrations/20261130000008_security_hardening.sql` — review edit lockdown, payment review queue, payment/refund guards

In total: 8 migrations, 42 tables, 17 enums, RLS enabled on every table.

After applying migrations through the SQL editor, run `notify pgrst, 'reload schema';` so the REST API sees new tables at once (Option C does this automatically).

**Option C — this repo's script (no database password needed):**

```bash
# Uses a Supabase personal access token (Account → Access Tokens); not written to any file.
SUPABASE_ACCESS_TOKEN=sbp_... SUPABASE_PROJECT_REF=<ref> npm run db:seed
```

It applies any migrations not yet recorded in `public._sourcehub_migrations`, then runs the seed once. Setting `SUPABASE_DB_URL` (a Postgres connection string) instead also works.

## 3. Seed demo content

Run `supabase/seed.sql` in the SQL editor, or `npx supabase db reset` locally. It adds:

- the 17 categories (8 featured)
- 12 products, every one marked **DEMO**
- 3 membership plans
- 5 DEMO reviews that are not tied to real customers
- 5 FAQs, homepage sections, CMS pages and settings

It adds no customers, orders or payments; all sales counters start at 0. Before going live, delete or replace the DEMO products in **Admin → Products**.

## 4. Create the first super admin

Register through `/register` and verify your email. Then run this in the SQL editor:

```sql
update public.user_roles set role = 'super_admin'
where user_id = (select id from auth.users where email = 'you@yourdomain.com');
```

From then on, roles are managed in **Admin → Customers → (user) → Role**. Only a super admin can change roles, and nobody can change their own role.

## 5. Configure Supabase Auth

In **Authentication → URL Configuration**:

- **Site URL:** your production URL, e.g. `https://shop.example.com`
- **Redirect URLs:** `https://shop.example.com/auth/callback`, plus `http://localhost:3000/auth/callback` for development

In **Authentication → Providers → Email**:

- Keep **Confirm email** enabled.

In **Authentication → SMTP Settings**:

- Use Resend's SMTP (`smtp.resend.com`, port 465, user `resend`, password = your Resend API key) so that verification and password-reset emails come from your domain. The app sends all other transactional email through the Resend API.

Google login is optional. To enable it:

1. Enable the Google provider in Supabase.
2. Set `NEXT_PUBLIC_GOOGLE_AUTH_ENABLED=true`.

## 6. Type generation

`src/types/database.ts` is generated from the migrations (`npm run db:types`, which applies them to an in-memory Postgres). To generate from a live project instead:

```bash
npx supabase gen types typescript --project-id <ref> > src/types/database.ts
```

## Security model (summary)

- RLS is enabled on every table. Customers can read only their own orders, payments, entitlements, licenses, downloads, tickets and notifications.
- Tables that only the server writes (orders, payments, entitlements, licenses, download logs, audit logs, …) have INSERT/UPDATE/DELETE revoked for `anon` and `authenticated`.
- Profile updates are limited by column-level grants: customers can change their name, phone, billing details and preferences, but not `status` or `email`. Roles live in `user_roles` and only a super admin can change them.
- Payment, refund, membership and download functions are `SECURITY DEFINER` and executable only by `service_role`.
- `tests/db/rls.test.ts` checks all of this against the real migrations.
