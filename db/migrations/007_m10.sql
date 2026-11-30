-- ============================================================================
-- M10 — Coming Soon mode
-- Adds a public-readable `store_mode` setting ('live' | 'coming_soon').
-- The value itself is not sensitive — it only controls whether the public
-- storefront renders or a holding page is shown. Admin endpoints are
-- unaffected.
-- ============================================================================

insert into settings (key, value)
values ('store_mode', 'live')
on conflict (key) do nothing;

-- Extend the public settings allowlist so the anon client (and the edge
-- middleware gate) can read store_mode. Identical policy otherwise.
drop policy if exists "public read public settings" on settings;
create policy "public read public settings" on settings
  for select to anon, authenticated
  using (key in (
    'whatsapp_number','announcement','business_name','contact_info',
    'collection_address','collection_instructions','opening_hours',
    'delivery_enabled','delivery_note','store_mode'
  ));
