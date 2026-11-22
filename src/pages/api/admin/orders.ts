export const prerender = false;

import type { APIRoute } from 'astro';
import { requireAdminApi } from '../../../lib/admin';

const json = (d: unknown, s = 200) =>
  new Response(JSON.stringify(d), { status: s, headers: { 'content-type': 'application/json' } });

export const GET: APIRoute = async (ctx) => {
  const session = await requireAdminApi(ctx);
  if (!session) return json({ error: 'unauthorized' }, 401);

  const u = ctx.url.searchParams;
  let q = session.supabase
    .from('orders')
    .select('*')
    .order('created_at', { ascending: false })
    .limit(200);

  const status = u.get('status');
  if (status) q = q.eq('status', status);
  if (u.get('archived') === '1') q = q.not('archived_at', 'is', null);
  else q = q.is('archived_at', null);
  const fulfilment = u.get('fulfilment');
  if (fulfilment === 'collection' || fulfilment === 'delivery') q = q.eq('fulfilment', fulfilment);
  const ref = u.get('q')?.trim();
  if (ref) q = q.ilike('id', `%${ref}%`);
  const from = u.get('from');
  if (from) q = q.gte('created_at', from);
  const to = u.get('to');
  if (to) q = q.lte('created_at', to);

  const { data, error } = await q;
  if (error) return json({ error: error.message }, 500);
  return json(data);
};
