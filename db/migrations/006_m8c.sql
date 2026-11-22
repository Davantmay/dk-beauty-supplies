-- ============================================================================
-- M8.2c: Order archiving (soft archive, never deletion)
-- Adds archived_at/archived_by to orders and a guarded archive/restore RPC.
-- No changes to sale, inventory or rewards logic.
-- ============================================================================

alter table orders
  add column if not exists archived_at timestamptz,
  add column if not exists archived_by uuid references auth.users(id);

-- set_order_archived(order_id, archived)
--   Only terminal orders (completed / cancelled / not_collected) may be
--   archived. Idempotent — repeating the same state returns ok.
create or replace function set_order_archived(p_order_id text, p_archived boolean)
returns jsonb
language plpgsql set search_path = public
as $func$
declare
  o orders%rowtype;
begin
  if not is_admin() then raise exception 'forbidden'; end if;
  select * into o from orders where id = p_order_id for update;
  if not found then return jsonb_build_object('error', 'not_found'); end if;

  if p_archived then
    if o.status not in ('completed', 'cancelled', 'not_collected') then
      return jsonb_build_object('error', 'bad_status', 'status', o.status);
    end if;
    if o.archived_at is not null then
      return jsonb_build_object('ok', true, 'archived', true); -- already archived
    end if;
    update orders set archived_at = now(), archived_by = auth.uid() where id = o.id;
    insert into order_events (order_id, event, actor, details)
      values (o.id, 'archived', auth.uid(), jsonb_build_object('status', o.status));
  else
    if o.archived_at is null then
      return jsonb_build_object('ok', true, 'archived', false); -- already restored
    end if;
    update orders set archived_at = null, archived_by = null where id = o.id;
    insert into order_events (order_id, event, actor, details)
      values (o.id, 'restored', auth.uid(), jsonb_build_object('status', o.status));
  end if;

  return jsonb_build_object('ok', true, 'archived', p_archived);
end;
$func$;

revoke execute on function set_order_archived(text, boolean) from anon;
