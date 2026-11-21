-- M7: Order management, sales confirmation & store settings
-- Run AFTER db/migrations/002_m6.sql.
--
-- Extends the order lifecycle, records what was actually sold, adds an
-- order audit log, widens the public settings whitelist and provides
-- transactional RPCs for sale confirmation / correction / cancellation.
-- The RPCs lock the order row FOR UPDATE so double-clicks, retries and
-- concurrent requests can never deduct stock twice; every stock change
-- is recorded in stock_adjustments.

-- ------------------------------------------------------------------
-- Orders: lifecycle + sale record
-- ------------------------------------------------------------------
alter table orders drop constraint orders_status_check;
alter table orders add constraint orders_status_check check (
  status in (
    'awaiting_confirmation',
    'confirmed',
    'partially_confirmed',
    'ready_for_collection',
    'out_for_delivery',
    'completed',
    'cancelled',
    'not_collected'
  )
);

alter table orders add column if not exists sold_items jsonb;
alter table orders add column if not exists sold_total_bds numeric(10,2);
alter table orders add column if not exists confirmed_by uuid references auth.users (id);
alter table orders add column if not exists confirmed_at timestamptz;
alter table orders add column if not exists cancelled_by uuid references auth.users (id);
alter table orders add column if not exists cancelled_at timestamptz;
alter table orders add column if not exists cancel_reason text;

-- ------------------------------------------------------------------
-- Order audit log
-- ------------------------------------------------------------------
create table if not exists order_events (
  id bigint generated always as identity primary key,
  order_id text not null references orders (id) on delete cascade,
  event text not null,
  actor uuid references auth.users (id),
  details jsonb,
  created_at timestamptz not null default now()
);

create index if not exists order_events_order_idx
  on order_events (order_id, created_at);

alter table order_events enable row level security;

create policy "admin read order_events" on order_events
  for select to authenticated using (is_admin());
create policy "admin insert order_events" on order_events
  for insert to authenticated with check (is_admin());

-- ------------------------------------------------------------------
-- Public settings whitelist: storefront needs these keys
-- ------------------------------------------------------------------
drop policy if exists "public read public settings" on settings;
create policy "public read public settings" on settings
  for select to anon, authenticated
  using (key in (
    'whatsapp_number', 'announcement', 'business_name', 'contact_info',
    'collection_address', 'collection_instructions', 'opening_hours',
    'delivery_enabled', 'delivery_note'
  ));

-- ------------------------------------------------------------------
-- confirm_order_sale(order_id, sold_jsonb)
--   sold_jsonb: [{"idx": <line index>, "qty": <units actually sold>}, ...]
--   Lines absent from sold_jsonb count as 0 sold (unsold/declined).
--   Prices always come from the stored order snapshot — never the client.
-- ------------------------------------------------------------------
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
      -- Atomic conditional deduction: fails cleanly when stock is short.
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

  return jsonb_build_object(
    'ok', true,
    'status', case when partial then 'partially_confirmed' else 'confirmed' end,
    'sold_items', sold_lines,
    'sold_total_bds', sold_total
  );
end;
$func$;

-- ------------------------------------------------------------------
-- correct_order_sale(order_id, sold_jsonb)
--   Revises a confirmed sale: restores stock for reduced lines,
--   deducts for increased ones, recomputes revenue, keeps audit trail.
-- ------------------------------------------------------------------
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
        -- Restore stock.
        if vid is not null then
          update product_variations set stock_qty = stock_qty + (old_qty - new_qty)
            where id = vid;
        else
          update products set stock_qty = stock_qty + (old_qty - new_qty)
            where id = pid;
        end if;
      else
        -- Deduct additional units; fails cleanly when stock is short.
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
  );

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

-- ------------------------------------------------------------------
-- cancel_order(order_id, new_status, reason)
--   new_status: 'cancelled' | 'not_collected'.
--   Restores stock for a previously confirmed sale before cancelling.
-- ------------------------------------------------------------------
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
      -- Resolve product/variation from the original order line (sold lines
      -- carry idx back into items).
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

  return jsonb_build_object('ok', true, 'status', p_status);
end;
$func$;
