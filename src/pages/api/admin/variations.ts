export const prerender = false;

import type { APIRoute } from 'astro';
import { requireAdminApi } from '../../../lib/admin';

const json = (d: unknown, s = 200) =>
  new Response(JSON.stringify(d), { status: s, headers: { 'content-type': 'application/json' } });

export const POST: APIRoute = async (ctx) => {
  const session = await requireAdminApi(ctx);
  if (!session) return json({ error: 'unauthorized' }, 401);
  const body = await ctx.request.json().catch(() => null);
  if (!body?.product_id || typeof body.attributes !== 'object' || !body.attributes) {
    return json({ error: 'product_id and attributes required' }, 400);
  }
  const attrs: Record<string, string> = {};
  for (const [k, v] of Object.entries(body.attributes)) {
    attrs[String(k).slice(0, 50)] = String(v).slice(0, 80);
  }
  if (Object.keys(attrs).length === 0) return json({ error: 'attributes required' }, 400);

  const id = `v_${crypto.randomUUID().slice(0, 8)}`;
  const { error } = await session.supabase.from('product_variations').insert({
    id,
    product_id: String(body.product_id),
    attributes: attrs,
    stock_qty: Math.max(0, Math.floor(Number(body.stock_qty) || 0)),
    price_delta_bds: Number(body.price_delta_bds) || 0,
  });
  if (error) return json({ error: error.message }, 400);
  return json({ id });
};
