-- Parish Land Hair & Beauty — Supabase schema
-- Run in the Supabase SQL editor. All storefront reads use the anon key
-- with Row Level Security; admin writes require a Supabase Auth user
-- listed in admin_users. Order writes go through the Netlify function
-- using the service-role key (server-side only).

create extension if not exists pgcrypto;

-- ------------------------------------------------------------------
-- Admin users (managed in Supabase Auth; list their auth.uid() here)
-- ------------------------------------------------------------------
create table if not exists admin_users (
  user_id uuid primary key references auth.users (id) on delete cascade
);

create or replace function is_admin() returns boolean
language sql stable security definer set search_path = public
as $$ select exists (select 1 from admin_users where user_id = auth.uid()) $$;

-- ------------------------------------------------------------------
-- Categories
-- ------------------------------------------------------------------
create table if not exists categories (
  id text primary key,
  name text not null,
  slug text not null unique,
  sort_order int not null default 0,
  hidden boolean not null default false
);

-- ------------------------------------------------------------------
-- Products, images and variations
-- ------------------------------------------------------------------
create table if not exists products (
  id text primary key,
  name text not null,
  brand text,
  description text,
  category_id text not null references categories (id) on update cascade,
  price_bds numeric(10,2) not null check (price_bds >= 0),
  sale_price_bds numeric(10,2) check (sale_price_bds is null or sale_price_bds >= 0),
  stock_qty int not null default 0 check (stock_qty >= 0),
  featured boolean not null default false,
  hidden boolean not null default false,
  is_sample boolean not null default false,
  created_at timestamptz not null default now()
);

create table if not exists product_images (
  id bigint generated always as identity primary key,
  product_id text not null references products (id) on delete cascade,
  url text not null,
  sort_order int not null default 0
);

create table if not exists product_variations (
  id text primary key,
  product_id text not null references products (id) on delete cascade,
  -- e.g. {"Colour": "1B", "Length": "24\""}
  attributes jsonb not null default '{}',
  stock_qty int not null default 0 check (stock_qty >= 0),
  price_delta_bds numeric(10,2) not null default 0
);

create index if not exists product_images_product_idx on product_images (product_id);
create index if not exists product_variations_product_idx on product_variations (product_id);
create index if not exists products_category_idx on products (category_id);
create index if not exists products_featured_idx on products (featured) where featured;

-- ------------------------------------------------------------------
-- Fulfilment configuration
-- ------------------------------------------------------------------
create table if not exists delivery_areas (
  id bigint generated always as identity primary key,
  area text not null,           -- parish / district name
  fee_bds numeric(10,2),        -- null = "To Be Confirmed"
  enabled boolean not null default true,
  sort_order int not null default 0
);

create table if not exists collection_windows (
  id bigint generated always as identity primary key,
  day_of_week int not null check (day_of_week between 0 and 6), -- 0 = Sunday
  start_time time not null,
  end_time time not null,
  enabled boolean not null default true
);

-- ------------------------------------------------------------------
-- Orders (written by the server function only; read by admins)
-- ------------------------------------------------------------------
create table if not exists orders (
  id text primary key,                    -- order reference, e.g. PL-2026-000123
  status text not null default 'awaiting_confirmation'
    check (status in ('awaiting_confirmation','confirmed','completed','cancelled')),
  customer_name text not null,
  customer_phone text not null,
  fulfilment text not null check (fulfilment in ('collection','delivery')),
  delivery_area text,
  delivery_fee_bds numeric(10,2),         -- null when "To Be Confirmed"
  preferred_window text,
  notes text,
  items jsonb not null,                   -- snapshot of basket lines at order time
  subtotal_bds numeric(10,2) not null,
  total_bds numeric(10,2),                -- null until delivery fee confirmed
  stock_deducted boolean not null default false, -- set true only when admin accepts
  created_at timestamptz not null default now()
);

create index if not exists orders_status_idx on orders (status);
create index if not exists orders_created_idx on orders (created_at desc);

-- ------------------------------------------------------------------
-- Store settings (whatsapp number, announcement banner, etc.)
-- ------------------------------------------------------------------
create table if not exists settings (
  key text primary key,
  value text not null
);

-- ------------------------------------------------------------------
-- Row Level Security
-- ------------------------------------------------------------------
alter table categories enable row level security;
alter table products enable row level security;
alter table product_images enable row level security;
alter table product_variations enable row level security;
alter table delivery_areas enable row level security;
alter table collection_windows enable row level security;
alter table orders enable row level security;
alter table settings enable row level security;
alter table admin_users enable row level security;

-- Public (anon) read: visible catalogue + fulfilment + non-sensitive settings
create policy "public read categories" on categories
  for select to anon, authenticated using (not hidden);
create policy "public read products" on products
  for select to anon, authenticated using (not hidden);
create policy "public read product_images" on product_images
  for select to anon, authenticated
  using (exists (select 1 from products p where p.id = product_id and not p.hidden));
create policy "public read product_variations" on product_variations
  for select to anon, authenticated
  using (exists (select 1 from products p where p.id = product_id and not p.hidden));
create policy "public read delivery_areas" on delivery_areas
  for select to anon, authenticated using (enabled);
create policy "public read collection_windows" on collection_windows
  for select to anon, authenticated using (enabled);
create policy "public read public settings" on settings
  for select to anon, authenticated
  using (key in ('whatsapp_number','announcement'));

-- Admin write access
create policy "admin all categories" on categories
  for all to authenticated using (is_admin()) with check (is_admin());
create policy "admin all products" on products
  for all to authenticated using (is_admin()) with check (is_admin());
create policy "admin all product_images" on product_images
  for all to authenticated using (is_admin()) with check (is_admin());
create policy "admin all product_variations" on product_variations
  for all to authenticated using (is_admin()) with check (is_admin());
create policy "admin all delivery_areas" on delivery_areas
  for all to authenticated using (is_admin()) with check (is_admin());
create policy "admin all collection_windows" on collection_windows
  for all to authenticated using (is_admin()) with check (is_admin());
create policy "admin all settings" on settings
  for all to authenticated using (is_admin()) with check (is_admin());
create policy "admin read orders" on orders
  for select to authenticated using (is_admin());
create policy "admin update orders" on orders
  for update to authenticated using (is_admin()) with check (is_admin());
create policy "admin read own admin row" on admin_users
  for select to authenticated using (user_id = auth.uid());

-- Orders are inserted by the service-role key (bypasses RLS) inside the
-- Netlify checkout function — never from the browser.
