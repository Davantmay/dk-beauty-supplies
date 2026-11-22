create extension if not exists pgcrypto;

-- ============================================================================
-- M8.2: Loyalty rewards foundation
-- Safe to run once on an existing database. Adds rewards tables, immutable
-- points ledger, claim/view token surfaces and integrates points awarding /
-- reversal into the M7 sale RPCs.
-- ============================================================================

-- ---------------------------------------------------------------------------
-- Tables
-- ---------------------------------------------------------------------------

create table if not exists rewards_customers (
  id uuid primary key default gen_random_uuid(),
  claimed_phone text,                  -- number the customer typed at claim time
  phone_e164 text,                     -- verified number; set only by an admin
  status text not null default 'pending'
    check (status in ('pending','verified','rejected','withdrawn')),
  consent_at timestamptz not null default now(),
  consent_version text,
  verified_by uuid references auth.users(id),
  verified_at timestamptz,
  withdrawn_at timestamptz,
  created_at timestamptz not null default now()
);

-- Verified phone numbers are unique; pending/rejected rows may share numbers.
create unique index if not exists rewards_customers_verified_phone_key
  on rewards_customers (phone_e164)
  where status = 'verified' and phone_e164 is not null;

create table if not exists rewards_ledger (
  id bigint generated always as identity primary key,
  customer_id uuid not null references rewards_customers(id),
  order_id text references orders(id),
  event_key text not null unique,      -- idempotency anchor per sale/correction event
  entry_type text not null
    check (entry_type in ('earn','welcome','reversal','adjust','redeem','referral')),
  points int not null,                 -- signed
  rule_snapshot jsonb,                 -- the rate/rule applied, frozen at award time
  note text,
  created_by uuid references auth.users(id),
  created_at timestamptz not null default now()
);

create index if not exists rewards_ledger_customer_idx on rewards_ledger (customer_id);
create index if not exists rewards_ledger_order_idx on rewards_ledger (order_id);

create table if not exists rewards_rules (
  key text primary key,
  value jsonb not null,
  updated_by uuid references auth.users(id),
  updated_at timestamptz not null default now()
);

insert into rewards_rules (key, value) values
  ('earn_per_bds', '1'::jsonb),
  ('welcome_points', '100'::jsonb),
  ('redeem_rate', '{"points":500,"bds":5}'::jsonb),
  ('referral', '{"referrer_points":200,"new_customer_points":100,"min_first_purchase_bds":30}'::jsonb)
on conflict (key) do nothing;

create table if not exists rewards_claim_tokens (
  token_hash text primary key,         -- sha256 hex of the raw token
  order_id text not null references orders(id),
  status text not null default 'active' check (status in ('active','used','revoked')),
  expires_at timestamptz not null,
  used_at timestamptz,
  used_by_customer uuid references rewards_customers(id),
  created_by uuid references auth.users(id),
  created_at timestamptz not null default now()
);

-- At most one active claim token per order.
create unique index if not exists rewards_claim_tokens_active_order_key
  on rewards_claim_tokens (order_id)
  where status = 'active';

create table if not exists rewards_view_tokens (
  token_hash text primary key,         -- sha256 hex of the raw token
  customer_id uuid not null references rewards_customers(id),
  revoked_at timestamptz,
  expires_at timestamptz,
  created_at timestamptz not null default now()
);

create index if not exists rewards_view_tokens_customer_idx on rewards_view_tokens (customer_id);

alter table orders add column if not exists rewards_customer_id uuid
  references rewards_customers(id);

-- ---------------------------------------------------------------------------
-- RLS: rewards tables are admin-only. Customers reach them only through the
-- security-definer functions below.
-- ---------------------------------------------------------------------------
alter table rewards_customers enable row level security;
alter table rewards_ledger enable row level security;
alter table rewards_rules enable row level security;
alter table rewards_claim_tokens enable row level security;
alter table rewards_view_tokens enable row level security;

drop policy if exists rewards_customers_admin on rewards_customers;
create policy rewards_customers_admin on rewards_customers
  for all to authenticated using (is_admin()) with check (is_admin());

drop policy if exists rewards_ledger_admin on rewards_ledger;
create policy rewards_ledger_admin on rewards_ledger
  for select to authenticated using (is_admin());
create policy rewards_ledger_admin_insert on rewards_ledger
  for insert to authenticated with check (is_admin());
-- No update/delete policies: the ledger is immutable.

drop policy if exists rewards_rules_admin on rewards_rules;
create policy rewards_rules_admin on rewards_rules
  for all to authenticated using (is_admin()) with check (is_admin());

drop policy if exists rewards_claim_tokens_admin on rewards_claim_tokens;
create policy rewards_claim_tokens_admin on rewards_claim_tokens
  for all to authenticated using (is_admin()) with check (is_admin());

drop policy if exists rewards_view_tokens_admin on rewards_view_tokens;
create policy rewards_view_tokens_admin on rewards_view_tokens
  for all to authenticated using (is_admin()) with check (is_admin());

-- ---------------------------------------------------------------------------
-- Helpers
-- ---------------------------------------------------------------------------

-- Normalise a phone input to digits only.
create or replace function normalize_phone(p text) returns text
language sql immutable set search_path = public
as $$ select nullif(regexp_replace(coalesce(p, ''), '\D', '', 'g'), '') $$;

-- Current numeric rule value.
create or replace function rewards_rule_num(p_key text) returns numeric
language sql stable set search_path = public
as $$
  select coalesce((select value #>> '{}' from rewards_rules where key = p_key)::numeric, 0)
$$;

-- Points for a sale total: floor over the TOTAL eligible product value.
create or replace function rewards_points_for(p_total numeric) returns int
language sql stable set search_path = public
as $$
  select greatest(0, floor(coalesce(p_total, 0) * rewards_rule_num('earn_per_bds')))::int
$$;

-- Award earn + welcome points for a confirmed order linked to a verified
-- customer. Idempotent via unique event_key; safe to call repeatedly.
create or replace function award_order_points(p_order_id text, p_customer_id uuid)
returns jsonb
language plpgsql set search_path = public
as $func$
declare
  o orders%rowtype;
  c rewards_customers%rowtype;
  pts int;
begin
  select * into o from orders where id = p_order_id;
  if not found or o.sold_items is null or o.sold_total_bds is null then
    return jsonb_build_object('ok', false, 'reason', 'order_not_confirmed');
  end if;
  select * into c from rewards_customers where id = p_customer_id;
  if not found or c.status <> 'verified' then
    return jsonb_build_object('ok', false, 'reason', 'customer_not_verified');
  end if;
  if o.rewards_customer_id is null then
    update orders set rewards_customer_id = p_customer_id where id = o.id;
  elsif o.rewards_customer_id <> p_customer_id then
    return jsonb_build_object('ok', false, 'reason', 'order_linked_to_other_customer');
  end if;

  pts := rewards_points_for(o.sold_total_bds);
  insert into rewards_ledger
    (customer_id, order_id, event_key, entry_type, points, rule_snapshot, note, created_by)
  values (
    c.id, o.id, 'earn:' || o.id, 'earn', pts,
    jsonb_build_object('earn_per_bds', rewards_rule_num('earn_per_bds'),
                       'sold_total_bds', o.sold_total_bds),
    'Order ' || o.id, auth.uid())
  on conflict (event_key) do nothing;

  -- Welcome bonus on the customer's first points-earning order. The unique
  -- event_key guarantees exactly one welcome entry per customer, ever.
  insert into rewards_ledger
    (customer_id, order_id, event_key, entry_type, points, rule_snapshot, note, created_by)
  values (
    c.id, o.id, 'welcome:' || c.id, 'welcome',
    rewards_rule_num('welcome_points')::int,
    jsonb_build_object('welcome_points', rewards_rule_num('welcome_points')),
    'Welcome bonus', auth.uid())
  on conflict (event_key) do nothing;

  return jsonb_build_object('ok', true, 'points', pts);
end;
$func$;

-- ---------------------------------------------------------------------------
-- Admin RPCs (security invoker; is_admin() + RLS apply)
-- ---------------------------------------------------------------------------

-- Issue (or re-issue) a claim link for a confirmed order. Returns the RAW
-- token once; only its sha256 hash is stored.
create or replace function generate_claim_link(p_order_id text)
returns jsonb
language plpgsql set search_path = public
as $func$
declare
  o orders%rowtype;
  raw text;
begin
  if not is_admin() then raise exception 'forbidden'; end if;
  select * into o from orders where id = p_order_id for update;
  if not found then return jsonb_build_object('error', 'not_found'); end if;
  if o.sold_items is null then
    return jsonb_build_object('error', 'not_confirmed');
  end if;
  if o.status in ('cancelled','not_collected') then
    return jsonb_build_object('error', 'bad_status', 'status', o.status);
  end if;
  if o.rewards_customer_id is not null then
    return jsonb_build_object('error', 'already_linked');
  end if;
  update rewards_claim_tokens set status = 'revoked'
    where order_id = o.id and status = 'active';
  raw := replace(gen_random_uuid()::text || gen_random_uuid()::text, '-', '');
  insert into rewards_claim_tokens (token_hash, order_id, expires_at, created_by)
  values (encode(extensions.digest(raw, 'sha256'), 'hex'), o.id, now() + interval '14 days', auth.uid());
  return jsonb_build_object(
    'ok', true, 'token', raw,
    'points_available', rewards_points_for(o.sold_total_bds));
end;
$func$;

-- Approve or reject a pending claim. On approve: normalises the phone,
-- enforces verified-number uniqueness, links the order and awards points —
-- all atomically.
create or replace function verify_rewards_claim(
  p_customer_id uuid, p_approve boolean, p_phone text default null
) returns jsonb
language plpgsql set search_path = public
as $func$
declare
  c rewards_customers%rowtype;
  tok rewards_claim_tokens%rowtype;
  phone text;
  conflict_id uuid;
begin
  if not is_admin() then raise exception 'forbidden'; end if;
  select * into c from rewards_customers where id = p_customer_id for update;
  if not found then return jsonb_build_object('error', 'not_found'); end if;
  if c.status <> 'pending' then
    return jsonb_build_object('error', 'bad_status', 'status', c.status);
  end if;

  if not p_approve then
    update rewards_customers set status = 'rejected' where id = c.id;
    return jsonb_build_object('ok', true, 'status', 'rejected');
  end if;

  phone := normalize_phone(coalesce(p_phone, c.claimed_phone));
  if phone is null or length(phone) < 7 then
    return jsonb_build_object('error', 'invalid_phone');
  end if;
  select id into conflict_id from rewards_customers
    where status = 'verified' and phone_e164 = phone and id <> c.id;
  if conflict_id is not null then
    return jsonb_build_object('error', 'phone_in_use', 'customer_id', conflict_id);
  end if;

  update rewards_customers set
    status = 'verified', phone_e164 = phone,
    verified_by = auth.uid(), verified_at = now()
  where id = c.id;

  -- Link the claiming order (single-use token records who claimed what).
  select * into tok from rewards_claim_tokens
    where used_by_customer = c.id and status = 'used'
    order by used_at desc limit 1;
  if tok.order_id is not null then
    update orders set rewards_customer_id = c.id
      where id = tok.order_id and rewards_customer_id is null;
  end if;

  perform award_order_points(tok.order_id, c.id);
  return jsonb_build_object('ok', true, 'status', 'verified');
end;
$func$;

-- Link an eligible order to an existing verified member and award points.
create or replace function link_order_to_rewards(p_order_id text, p_customer_id uuid)
returns jsonb
language plpgsql set search_path = public
as $func$
declare
  c rewards_customers%rowtype;
  o orders%rowtype;
begin
  if not is_admin() then raise exception 'forbidden'; end if;
  select * into c from rewards_customers where id = p_customer_id for update;
  if not found or c.status <> 'verified' then
    return jsonb_build_object('error', 'customer_not_verified');
  end if;
  select * into o from orders where id = p_order_id for update;
  if not found then return jsonb_build_object('error', 'not_found'); end if;
  if o.rewards_customer_id is not null then
    return jsonb_build_object('error', 'already_linked');
  end if;
  if o.status in ('cancelled','not_collected') then
    return jsonb_build_object('error', 'bad_status', 'status', o.status);
  end if;
  update orders set rewards_customer_id = c.id where id = o.id;
  return award_order_points(o.id, c.id);
end;
$func$;

-- Manual points adjustment with an auditable note.
create or replace function adjust_rewards_points(
  p_customer_id uuid, p_points int, p_note text
) returns jsonb
language plpgsql set search_path = public
as $func$
begin
  if not is_admin() then raise exception 'forbidden'; end if;
  if p_points = 0 then return jsonb_build_object('error', 'zero_points'); end if;
  if not exists (select 1 from rewards_customers where id = p_customer_id) then
    return jsonb_build_object('error', 'not_found');
  end if;
  insert into rewards_ledger
    (customer_id, event_key, entry_type, points, note, created_by)
  values (
    p_customer_id, 'adjust:' || gen_random_uuid(), 'adjust',
    p_points, coalesce(p_note, 'Manual adjustment'), auth.uid());
  return jsonb_build_object('ok', true);
end;
$func$;

-- Issue (or re-issue) a balance-view link for a member. Returns raw token once.
create or replace function create_view_link(p_customer_id uuid)
returns jsonb
language plpgsql set search_path = public
as $func$
declare
  raw text;
begin
  if not is_admin() then raise exception 'forbidden'; end if;
  if not exists (select 1 from rewards_customers where id = p_customer_id and status = 'verified') then
    return jsonb_build_object('error', 'customer_not_verified');
  end if;
  update rewards_view_tokens set revoked_at = now()
    where customer_id = p_customer_id and revoked_at is null;
  raw := replace(gen_random_uuid()::text || gen_random_uuid()::text, '-', '');
  insert into rewards_view_tokens (token_hash, customer_id)
  values (encode(extensions.digest(raw, 'sha256'), 'hex'), p_customer_id);
  return jsonb_build_object('ok', true, 'token', raw);
end;
$func$;

-- Withdraw a member: stops future awards; ledger is preserved for audit.
create or replace function withdraw_rewards_customer(p_customer_id uuid)
returns jsonb
language plpgsql set search_path = public
as $func$
begin
  if not is_admin() then raise exception 'forbidden'; end if;
  update rewards_customers set status = 'withdrawn', withdrawn_at = now()
    where id = p_customer_id and status = 'verified';
  if not found then return jsonb_build_object('error', 'not_found'); end if;
  update rewards_view_tokens set revoked_at = now()
    where customer_id = p_customer_id and revoked_at is null;
  return jsonb_build_object('ok', true);
end;
$func$;

-- ---------------------------------------------------------------------------
-- Public security-definer surface (no table access; minimal returned data)
-- ---------------------------------------------------------------------------

-- Info shown on the claim page. Returns only what's needed.
create or replace function rewards_claim_info(p_token text)
returns jsonb
language plpgsql security definer set search_path = public
as $func$
declare
  h text;
  t rewards_claim_tokens%rowtype;
  o orders%rowtype;
begin
  if p_token is null or length(p_token) < 32 or length(p_token) > 128 then
    return jsonb_build_object('error', 'invalid');
  end if;
  h := encode(extensions.digest(p_token, 'sha256'), 'hex');
  select * into t from rewards_claim_tokens where token_hash = h;
  if not found or t.status <> 'active' or t.expires_at <= now() then
    return jsonb_build_object('error', 'invalid');
  end if;
  select * into o from orders where id = t.order_id;
  return jsonb_build_object(
    'ok', true,
    'order_ref', o.id,
    'points_available', rewards_points_for(o.sold_total_bds),
    'expires_at', t.expires_at);
end;
$func$;

-- Submit a claim: validate token, create pending customer, consume token.
-- Returns only a pending/ok marker — no data about other customers.
create or replace function rewards_claim(
  p_token text, p_phone text, p_consent_version text
) returns jsonb
language plpgsql security definer set search_path = public
as $func$
declare
  h text;
  t rewards_claim_tokens%rowtype;
  o orders%rowtype;
  phone text;
  cid uuid;
begin
  if p_token is null or length(p_token) < 32 or length(p_token) > 128 then
    return jsonb_build_object('error', 'invalid');
  end if;
  phone := normalize_phone(p_phone);
  if phone is null or length(phone) < 7 or length(phone) > 15 then
    return jsonb_build_object('error', 'invalid_phone');
  end if;
  if p_consent_version is null or p_consent_version = '' then
    return jsonb_build_object('error', 'consent_required');
  end if;

  h := encode(extensions.digest(p_token, 'sha256'), 'hex');
  select * into t from rewards_claim_tokens where token_hash = h for update;
  if not found or t.status <> 'active' or t.expires_at <= now() then
    return jsonb_build_object('error', 'invalid');
  end if;
  select * into o from orders where id = t.order_id;
  if o.rewards_customer_id is not null then
    update rewards_claim_tokens set status = 'revoked' where token_hash = h;
    return jsonb_build_object('error', 'already_claimed');
  end if;
  if o.sold_items is null then
    return jsonb_build_object('error', 'order_not_ready');
  end if;

  insert into rewards_customers (claimed_phone, consent_at, consent_version)
  values (phone, now(), p_consent_version)
  returning id into cid;

  update rewards_claim_tokens
    set status = 'used', used_at = now(), used_by_customer = cid
  where token_hash = h;

  return jsonb_build_object('ok', true, 'status', 'pending');
end;
$func$;

-- Balance lookup via revocable view link. Minimal data, no phone, no orders.
create or replace function rewards_balance(p_token text)
returns jsonb
language plpgsql security definer set search_path = public
as $func$
declare
  h text;
  t rewards_view_tokens%rowtype;
  c rewards_customers%rowtype;
  bal int;
begin
  if p_token is null or length(p_token) < 32 or length(p_token) > 128 then
    return jsonb_build_object('error', 'invalid');
  end if;
  h := encode(extensions.digest(p_token, 'sha256'), 'hex');
  select * into t from rewards_view_tokens where token_hash = h;
  if not found or t.revoked_at is not null
     or (t.expires_at is not null and t.expires_at <= now()) then
    return jsonb_build_object('error', 'invalid');
  end if;
  select * into c from rewards_customers where id = t.customer_id;
  if not found or c.status <> 'verified' then
    return jsonb_build_object('error', 'invalid');
  end if;
  select coalesce(sum(points), 0) into bal
    from rewards_ledger where customer_id = c.id;
  return jsonb_build_object(
    'ok', true,
    'balance', bal,
    'member_since', c.verified_at);
end;
$func$;

-- Lock down execution: public/anon only get the three definer functions.
revoke all on function rewards_claim_info(text) from public;
revoke all on function rewards_claim(text, text, text) from public;
revoke all on function rewards_balance(text) from public;
grant execute on function rewards_claim_info(text) to anon, authenticated;
grant execute on function rewards_claim(text, text, text) to anon, authenticated;
grant execute on function rewards_balance(text) to anon, authenticated;

-- ---------------------------------------------------------------------------
-- Integrate points with the M7 sale RPCs (replaces the 003 versions).
-- ---------------------------------------------------------------------------

create or replace function confirm_order_sale(p_order_id text, p_sold jsonb)
returns jsonb
language plpgsql
set search_path = public
as $func$
declare
  o orders%rowtype;
  line_count int;
  i int;
  oqty int;
  sqty int;
  pid text;
  vid text;
  partial boolean := false;
  sold_lines jsonb := '[]'::jsonb;
  sold_total numeric := 0;
begin
  if not is_admin() then
    raise exception 'forbidden';
  end if;

  select * into o from orders where id = p_order_id for update;
  if not found then
    return jsonb_build_object('error', 'not_found');
  end if;
  -- Idempotent: an already-confirmed order returns its existing sale.
  if o.sold_items is not null then
    return jsonb_build_object(
      'error', 'already_confirmed',
      'sold_items', o.sold_items, 'sold_total_bds', o.sold_total_bds);
  end if;
  if o.status in ('cancelled', 'not_collected', 'completed') then
    return jsonb_build_object('error', 'bad_status', 'status', o.status);
  end if;

  line_count := jsonb_array_length(o.items);
  for i in 0 .. line_count - 1 loop
    oqty := (o.items -> i ->> 'qty')::int;
    select coalesce((x ->> 'qty')::int, 0) into sqty
      from jsonb_array_elements(p_sold) as x
      where (x ->> 'idx')::int = i
      limit 1;
    sqty := coalesce(sqty, 0);
    if sqty < 0 or sqty > oqty then
      raise exception 'invalid sold quantity for line %', i + 1;
    end if;
    if sqty < oqty then partial := true; end if;

    if sqty > 0 then
      pid := o.items -> i ->> 'productId';
      vid := nullif(o.items -> i ->> 'variationId', '');
      if vid is not null then
        update product_variations set stock_qty = stock_qty - sqty
          where id = vid and stock_qty >= sqty;
      else
        update products set stock_qty = stock_qty - sqty
          where id = pid and stock_qty >= sqty;
      end if;
      if not found then
        raise exception 'insufficient stock for %', o.items -> i ->> 'name';
      end if;

      insert into stock_adjustments (product_id, variation_id, delta, reason, created_by)
      values (pid, vid, -sqty, 'Sale ' || o.id, auth.uid());

      sold_lines := sold_lines || jsonb_build_object(
        'idx', i,
        'name', o.items -> i ->> 'name',
        'variantLabel', o.items -> i ->> 'variantLabel',
        'qty', sqty,
        'unitPriceBds', (o.items -> i ->> 'unitPriceBds')::numeric
      );
      sold_total := sold_total + sqty * (o.items -> i ->> 'unitPriceBds')::numeric;
    end if;
  end loop;

  if jsonb_array_length(sold_lines) = 0 then
    raise exception 'nothing sold — cancel the order instead';
  end if;

  update orders set
    sold_items = sold_lines,
    sold_total_bds = sold_total,
    stock_deducted = true,
    status = case when partial then 'partially_confirmed' else 'confirmed' end,
    confirmed_by = auth.uid(),
    confirmed_at = now()
  where id = o.id;

  insert into order_events (order_id, event, actor, details)
  values (
    o.id,
    case when partial then 'partially_confirmed' else 'confirmed' end,
    auth.uid(),
    jsonb_build_object('sold', sold_lines, 'sold_total_bds', sold_total)
  );

  -- Award points when the order was pre-linked to a verified member.
  if o.rewards_customer_id is not null then
    perform award_order_points(o.id, o.rewards_customer_id);
  end if;

  return jsonb_build_object(
    'ok', true,
    'status', case when partial then 'partially_confirmed' else 'confirmed' end,
    'sold_items', sold_lines,
    'sold_total_bds', sold_total
  );
end;
$func$;

create or replace function correct_order_sale(p_order_id text, p_sold jsonb)
returns jsonb
language plpgsql
set search_path = public
as $func$
declare
  o orders%rowtype;
  old_line jsonb;
  line_count int;
  i int;
  oqty int;
  old_qty int;
  new_qty int;
  pid text;
  vid text;
  partial boolean := false;
  sold_lines jsonb := '[]'::jsonb;
  sold_total numeric := 0;
  ev_id bigint;
  pts_delta int;
begin
  if not is_admin() then
    raise exception 'forbidden';
  end if;

  select * into o from orders where id = p_order_id for update;
  if not found then
    return jsonb_build_object('error', 'not_found');
  end if;
  if o.sold_items is null then
    return jsonb_build_object('error', 'not_confirmed');
  end if;
  if o.status in ('cancelled', 'not_collected', 'completed') then
    return jsonb_build_object('error', 'bad_status', 'status', o.status);
  end if;

  line_count := jsonb_array_length(o.items);
  for i in 0 .. line_count - 1 loop
    oqty := (o.items -> i ->> 'qty')::int;
    select coalesce((x ->> 'qty')::int, 0) into new_qty
      from jsonb_array_elements(p_sold) as x
      where (x ->> 'idx')::int = i
      limit 1;
    new_qty := coalesce(new_qty, 0);
    select coalesce((x ->> 'qty')::int, 0) into old_qty
      from jsonb_array_elements(o.sold_items) as x
      where (x ->> 'idx')::int = i
      limit 1;
    old_qty := coalesce(old_qty, 0);

    if new_qty < 0 or new_qty > oqty then
      raise exception 'invalid sold quantity for line %', i + 1;
    end if;
    if new_qty < oqty then partial := true; end if;
    if new_qty = old_qty then
      -- unchanged
    else
      pid := o.items -> i ->> 'productId';
      vid := nullif(o.items -> i ->> 'variationId', '');
      if new_qty < old_qty then
        if vid is not null then
          update product_variations set stock_qty = stock_qty + (old_qty - new_qty)
            where id = vid;
        else
          update products set stock_qty = stock_qty + (old_qty - new_qty)
            where id = pid;
        end if;
      else
        if vid is not null then
          update product_variations set stock_qty = stock_qty - (new_qty - old_qty)
            where id = vid and stock_qty >= (new_qty - old_qty);
        else
          update products set stock_qty = stock_qty - (new_qty - old_qty)
            where id = pid and stock_qty >= (new_qty - old_qty);
        end if;
        if not found then
          raise exception 'insufficient stock for %', o.items -> i ->> 'name';
        end if;
      end if;
      insert into stock_adjustments (product_id, variation_id, delta, reason, created_by)
      values (pid, vid, new_qty - old_qty, 'Correction ' || o.id, auth.uid());
    end if;

    if new_qty > 0 then
      sold_lines := sold_lines || jsonb_build_object(
        'idx', i,
        'name', o.items -> i ->> 'name',
        'variantLabel', o.items -> i ->> 'variantLabel',
        'qty', new_qty,
        'unitPriceBds', (o.items -> i ->> 'unitPriceBds')::numeric
      );
      sold_total := sold_total + new_qty * (o.items -> i ->> 'unitPriceBds')::numeric;
    end if;
  end loop;

  update orders set
    sold_items = sold_lines,
    sold_total_bds = case when sold_total > 0 then sold_total else null end,
    stock_deducted = sold_total > 0,
    status = case
      when sold_total = 0 then 'awaiting_confirmation'
      when partial then 'partially_confirmed'
      else 'confirmed'
    end,
    confirmed_by = case when sold_total = 0 then null else auth.uid() end,
    confirmed_at = case when sold_total = 0 then null else now() end
  where id = o.id;

  insert into order_events (order_id, event, actor, details)
  values (
    o.id,
    'corrected',
    auth.uid(),
    jsonb_build_object(
      'previous', o.sold_items,
      'previous_total_bds', o.sold_total_bds,
      'sold', sold_lines,
      'sold_total_bds', sold_total
    )
  )
  returning id into ev_id;

  -- Points delta keyed to this correction event: re-run is a no-op.
  if o.rewards_customer_id is not null then
    pts_delta := rewards_points_for(sold_total) - rewards_points_for(o.sold_total_bds);
    if pts_delta <> 0 then
      insert into rewards_ledger
        (customer_id, order_id, event_key, entry_type, points, rule_snapshot, note, created_by)
      values (
        o.rewards_customer_id, o.id, 'correct:' || o.id || ':' || ev_id, 'reversal',
        
        pts_delta,
        jsonb_build_object('earn_per_bds', rewards_rule_num('earn_per_bds'),
                           'previous_total_bds', o.sold_total_bds,
                           'sold_total_bds', sold_total),
        'Correction ' || o.id, auth.uid())
      on conflict (event_key) do nothing;
    end if;
  end if;

  return jsonb_build_object(
    'ok', true,
    'status', case
      when sold_total = 0 then 'awaiting_confirmation'
      when partial then 'partially_confirmed'
      else 'confirmed'
    end,
    'sold_items', sold_lines,
    'sold_total_bds', sold_total
  );
end;
$func$;

create or replace function cancel_order(
  p_order_id text,
  p_status text,
  p_reason text default null
)
returns jsonb
language plpgsql
set search_path = public
as $func$
declare
  o orders%rowtype;
  line jsonb;
  pid text;
  vid text;
  qty int;
  net_pts int;
begin
  if not is_admin() then
    raise exception 'forbidden';
  end if;
  if p_status not in ('cancelled', 'not_collected') then
    raise exception 'invalid status %', p_status;
  end if;

  select * into o from orders where id = p_order_id for update;
  if not found then
    return jsonb_build_object('error', 'not_found');
  end if;
  if o.status = 'completed' then
    return jsonb_build_object('error', 'bad_status', 'status', o.status);
  end if;
  if o.status = p_status then
    return jsonb_build_object('ok', true, 'status', o.status); -- idempotent
  end if;

  -- Restore stock for anything already sold.
  if o.sold_items is not null then
    for line in select * from jsonb_array_elements(o.sold_items) loop
      qty := (line ->> 'qty')::int;
      pid := null;
      vid := null;
      select items -> (line ->> 'idx')::int ->> 'productId',
             nullif(items -> (line ->> 'idx')::int ->> 'variationId', '')
        into pid, vid
        from orders where id = o.id;
      if vid is not null then
        update product_variations set stock_qty = stock_qty + qty where id = vid;
      else
        update products set stock_qty = stock_qty + qty where id = pid;
      end if;
      insert into stock_adjustments (product_id, variation_id, delta, reason, created_by)
      values (pid, vid, qty, initcap(replace(p_status, '_', ' ')) || ' ' || o.id, auth.uid());
    end loop;
  end if;

  update orders set
    status = p_status,
    stock_deducted = false,
    cancelled_by = auth.uid(),
    cancelled_at = now(),
    cancel_reason = p_reason
  where id = o.id;

  insert into order_events (order_id, event, actor, details)
  values (
    o.id, p_status, auth.uid(),
    jsonb_build_object('reason', p_reason, 'stock_restored', o.sold_items is not null)
  );

  -- Reverse the net points awarded for this order (earn + welcome + any
  -- correction deltas), exactly once.
  if o.rewards_customer_id is not null then
    select coalesce(sum(points), 0) into net_pts
      from rewards_ledger where order_id = o.id;
    if net_pts <> 0 then
      insert into rewards_ledger
        (customer_id, order_id, event_key, entry_type, points, note, created_by)
      values (
        o.rewards_customer_id, o.id, 'cancel:' || o.id, 'reversal', -net_pts,
        initcap(replace(p_status, '_', ' ')) || ' ' || o.id, auth.uid())
      on conflict (event_key) do nothing;
    end if;
  end if;

  return jsonb_build_object('ok', true, 'status', p_status);
end;
$func$;

-- Internal helpers and admin RPCs: no anonymous execution.
revoke execute on function normalize_phone(text) from anon;
revoke execute on function rewards_rule_num(text) from anon;
revoke execute on function rewards_points_for(numeric) from anon;
revoke execute on function award_order_points(text, uuid) from anon;
revoke execute on function generate_claim_link(text) from anon;
revoke execute on function verify_rewards_claim(uuid, boolean, text) from anon;
revoke execute on function link_order_to_rewards(text, uuid) from anon;
revoke execute on function adjust_rewards_points(uuid, int, text) from anon;
revoke execute on function create_view_link(uuid) from anon;
revoke execute on function withdraw_rewards_customer(uuid) from anon;
