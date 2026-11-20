export const prerender = false;

import type { APIRoute } from 'astro';
import { requireAdminApi } from '../../../../lib/admin';

const json = (d: unknown, s = 200) =>
  new Response(JSON.stringify(d), { status: s, headers: { 'content-type': 'application/json' } });

export const GET: APIRoute = async (ctx) => {
  const session = await requireAdminApi(ctx);
  if (!session) return json({ error: 'unauthorized' }, 401);

  const productId = ctx.url.searchParams.get('product_id');
  let q = session.supabase
    .from('stock_adjustments')
    .select('*')
    .order('created_at', { ascending: false })
    .limit(200);
  if (productId) q = q.eq('product_id', productId);
  const { data, error } = await q;
  if (error) return json({ error: error.message }, 500);
  return json(data);
};
