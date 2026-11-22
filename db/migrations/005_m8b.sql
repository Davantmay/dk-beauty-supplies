-- ============================================================================
-- M8.2b: Returning-customer claim merge
-- Adds 'merged' claim status and lets an admin explicitly link a pending
-- claim to an existing verified member (same WhatsApp customer, new claim).
-- ============================================================================

alter table rewards_customers
  drop constraint if exists rewards_customers_status_check;
alter table rewards_customers
  add constraint rewards_customers_status_check
  check (status in ('pending','verified','rejected','merged','withdrawn'));

-- verify_rewards_claim(customer_id, approve, phone, existing_customer_id)
--   approve + existing_customer_id = merge path: the pending claim belongs
--   to an already-verified member (admin confirmed via WhatsApp thread).
--   Everything happens in one transaction; replay returns bad_status.
drop function if exists verify_rewards_claim(uuid, boolean, text);

create or replace function verify_rewards_claim(
  p_customer_id uuid,
  p_approve boolean,
  p_phone text default null,
  p_existing_customer_id uuid default null
) returns jsonb
language plpgsql set search_path = public
as $func$
declare
  c rewards_customers%rowtype;
  m rewards_customers%rowtype;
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

  -- ---- merge path: pending claim belongs to an existing verified member ----
  if p_existing_customer_id is not null then
    if p_existing_customer_id = c.id then
      return jsonb_build_object('error', 'cannot_merge_self');
    end if;
    select * into m from rewards_customers
      where id = p_existing_customer_id for update;
    if not found or m.status <> 'verified' then
      return jsonb_build_object('error', 'target_not_verified');
    end if;

    -- Locate the order this claim was submitted for.
    select * into tok from rewards_claim_tokens
      where used_by_customer = c.id and status = 'used'
      order by used_at desc limit 1;

    -- Link the order atomically; fails if already linked to anyone.
    if tok.order_id is not null then
      update orders set rewards_customer_id = m.id
        where id = tok.order_id and rewards_customer_id is null;
      if not found then
        return jsonb_build_object('error', 'order_already_linked');
      end if;
    end if;

    update rewards_customers set status = 'merged' where id = c.id;
    if tok.order_id is not null then
      perform award_order_points(tok.order_id, m.id);
    end if;
    return jsonb_build_object('ok', true, 'status', 'merged');
  end if;

  -- ---- standard path: verify as a brand-new member ----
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

revoke execute on function verify_rewards_claim(uuid, boolean, text, uuid) from anon;
