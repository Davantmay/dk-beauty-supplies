-- M6: Product & Inventory management
-- Run AFTER db/schema.sql. Adds product archiving, per-product low-stock
-- thresholds, cost prices (admin-only), stock adjustment audit log and
-- the product-images Storage bucket with admin-only writes.

-- ------------------------------------------------------------------
-- Products: archive + low-stock threshold
-- ------------------------------------------------------------------
alter table products add column if not exists archived boolean not null default false;
alter table products add column if not exists low_stock_threshold int;

-- Archived products must not appear publicly: recreate the public-read
-- policies so archived behaves like hidden on the storefront.
drop policy if exists "public read products" on products;
create policy "public read products" on products
  for select to anon, authenticated using (not hidden and not archived);

drop policy if exists "public read product_images" on product_images;
create policy "public read product_images" on product_images
  for select to anon, authenticated
  using (exists (
    select 1 from products p
    where p.id = product_id and not p.hidden and not p.archived
  ));

drop policy if exists "public read product_variations" on product_variations;
create policy "public read product_variations" on product_variations
  for select to anon, authenticated
  using (exists (
    select 1 from products p
    where p.id = product_id and not p.hidden and not p.archived
  ));

-- ------------------------------------------------------------------
-- Cost prices — admin-only (kept out of the public products row)
-- ------------------------------------------------------------------
create table if not exists product_costs (
  product_id text primary key references products (id) on delete cascade,
  cost_bds numeric(10,2) not null check (cost_bds >= 0)
);

alter table product_costs enable row level security;

create policy "admin all product_costs" on product_costs
  for all to authenticated using (is_admin()) with check (is_admin());

-- ------------------------------------------------------------------
-- Stock adjustment audit log
-- ------------------------------------------------------------------
create table if not exists stock_adjustments (
  id bigint generated always as identity primary key,
  product_id text not null references products (id) on delete cascade,
  variation_id text,
  delta int not null,                 -- + restock / - correction / write-off
  reason text,
  created_by uuid references auth.users (id),
  created_at timestamptz not null default now()
);

create index if not exists stock_adjustments_product_idx
  on stock_adjustments (product_id, created_at desc);

alter table stock_adjustments enable row level security;

-- Admin read + insert only; adjustments are never edited or deleted.
create policy "admin read stock_adjustments" on stock_adjustments
  for select to authenticated using (is_admin());
create policy "admin insert stock_adjustments" on stock_adjustments
  for insert to authenticated with check (is_admin());

-- ------------------------------------------------------------------
-- Product images in Supabase Storage
-- ------------------------------------------------------------------
insert into storage.buckets (id, name, public)
values ('product-images', 'product-images', true)
on conflict (id) do nothing;

-- Anyone may read product images; only admins may write.
create policy "public read product images" on storage.objects
  for select to anon, authenticated
  using (bucket_id = 'product-images');

create policy "admin write product images" on storage.objects
  for all to authenticated
  using (bucket_id = 'product-images' and is_admin())
  with check (bucket_id = 'product-images' and is_admin());
