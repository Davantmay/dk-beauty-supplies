export const prerender = false;

import type { APIRoute } from 'astro';
import { requireAdminApi } from '../../../../lib/admin';

const json = (d: unknown, s = 200) =>
  new Response(JSON.stringify(d), { status: s, headers: { 'content-type': 'application/json' } });

const FIELDS = [
  'name',
  'brand',
  'description',
  'category_id',
  'price_bds',
  'sale_price_bds',
  'stock_qty',
  'featured',
  'hidden',
  'archived',
  'low_stock_threshold',
  'is_sample',
] as const;

export const PATCH: APIRoute = async (ctx) => {
  const session = await requireAdminApi(ctx);
  if (!session) return json({ error: 'unauthorized' }, 401);
  const body = await ctx.request.json().catch(() => null);
  if (!body) return json({ error: 'invalid body' }, 400);

  const patch: Record<string, unknown> = {};
  for (const f of FIELDS) if (f in body) patch[f] = body[f];
  if ('price_bds' in patch || 'sale_price_bds' in patch) {
    for (const k of ['price_bds', 'sale_price_bds'] as const) {
      if (patch[k] != null && !(Number.isFinite(Number(patch[k])) && Number(patch[k]) >= 0))
        return json({ error: `invalid ${k}` }, 400);
      patch[k] = patch[k] == null ? null : Number(patch[k]);
    }
  }
  for (const k of ['stock_qty', 'low_stock_threshold'] as const) {
    if (k in patch)
      patch[k] = patch[k] == null ? null : Math.max(0, Math.floor(Number(patch[k])));
  }

  // A sale price must stay below the regular price — check both directions
  // (sale set against the stored price, or price lowered below a stored sale).
  if ('sale_price_bds' in patch || 'price_bds' in patch) {
    const { data: cur } = await session.supabase
      .from('products')
      .select('price_bds,sale_price_bds')
      .eq('id', ctx.params.id!)
      .single();
    const price = 'price_bds' in patch ? (patch.price_bds as number) : Number(cur?.price_bds);
    const sale =
      'sale_price_bds' in patch ? (patch.sale_price_bds as number | null) : cur?.sale_price_bds;
    if (sale != null && Number.isFinite(price) && Number(sale) >= Number(price)) {
      return json({ error: 'sale price must be lower than the regular price' }, 400);
    }
  }

  const { error } = await session.supabase
    .from('products')
    .update(patch)
    .eq('id', ctx.params.id!);
  if (error) return json({ error: error.message }, 400);

  if ('cost_bds' in body) {
    const cost = body.cost_bds == null || body.cost_bds === '' ? null : Number(body.cost_bds);
    if (cost == null) {
      await session.supabase.from('product_costs').delete().eq('product_id', ctx.params.id!);
    } else if (Number.isFinite(cost) && cost >= 0) {
      await session.supabase
        .from('product_costs')
        .upsert({ product_id: ctx.params.id!, cost_bds: cost });
    }
  }
  return json({ ok: true });
};
