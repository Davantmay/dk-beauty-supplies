# Admin Setup — Parish Land Hair & Beauty

Authentication uses **Supabase Auth** (email + password). Access is granted
through the `admin_users` allowlist — being able to sign in is NOT enough;
the user's `auth.uid()` must be listed there, and Row Level Security
enforces this on every table.

## 1. Create the Supabase project

1. Create a free project at https://supabase.com → Project → note the
   **Project URL** and **anon public key** (Settings → API).
2. Set environment variables (Netlify → Site settings → Environment, and
   `.env` locally — see `.env.example`):
   - `PUBLIC_SUPABASE_URL`
   - `PUBLIC_SUPABASE_ANON_KEY`
   - `SUPABASE_SERVICE_ROLE_KEY` — **server-side only**, used solely by the
     checkout function to save orders. Never expose it.
3. Run `db/schema.sql` in the Supabase SQL Editor (creates tables + RLS).
4. Optionally run `db/seed.sql` to load the sample catalogue.

## 2. Provision the first administrator

1. Supabase Dashboard → **Authentication → Users → Add user**:
   - Enter your email and a strong password.
   - Tick **Auto Confirm User** so no email confirmation is needed.
2. Copy the new user's **UUID**.
3. Run in the SQL Editor:

   ```sql
   insert into admin_users (user_id) values ('<the-user-uuid>');
   ```

4. Sign in at `/admin/login`.

There is intentionally **no public admin registration**. Additional admins:
repeat step 2–3 for each person.

## 3. Auth settings to check

- **Authentication → Providers → Email**: enabled (default).
- Set a strong password; no MFA requirement is enforced yet.
- Password recovery uses Supabase's secure email link flow at
  `/admin/forgot` → reset link lands on `/admin/reset`. Supabase's default
  email works for low volume; configure custom SMTP later for reliability.
- **Authentication → URL Configuration**: add your production URL
  (`https://<site>.netlify.app/admin/reset`) to Redirect URLs, or recovery
  links will point at localhost.

## 4. Free-tier operations (no keep-alive pings)

Supabase free projects **pause after ~7 days of inactivity**. When paused:

- Dashboard shows "Project paused" → click **Restore/Resume**; the store
  comes back automatically after the database wakes (takes ~1 minute).
- Free-tier backups: Supabase keeps daily backups on paid tiers only;
  free tier has none. Export your catalogue periodically
  (Table editor → Export, or `pg_dump`) before large inventory changes.

## 5. Data retention

Customer contact details live in `orders`. Periodically delete old
fulfilled orders (see comment in `db/schema.sql`).

## 6. Migrations

Schema changes after the initial `db/schema.sql` live in `db/migrations/`
as numbered files. Run each **once**, in order, in the SQL Editor:

- `002_m6.sql` — M6 product/inventory management: `archived`,
  `low_stock_threshold`, `product_costs`, `stock_adjustments`, and the
  public `product-images` Storage bucket (admin-only writes).

Product photos: uploaded from the admin UI to the `product-images`
bucket, compressed client-side to ≤1400px before upload.
