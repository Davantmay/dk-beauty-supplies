export const prerender = false;

import type { APIRoute } from 'astro';
import { requireAdminApi } from '../../../lib/admin';

const json = (d: unknown, s = 200) =>
  new Response(JSON.stringify(d), { status: s, headers: { 'content-type': 'application/json' } });

const SELECT =
  '*,product_images(id,url,sort_order),product_variations(id,attributes,stock_qty,price_delta_bds),product_costs(cost_bds)';

export const GET: APIRoute = async (ctx) => {
  const session = await requireAdminApi(ctx);
  if (!session) return json({ error: 'unauthorized' }, 401);
  const { data, error } = await session.supabase
    .from('products')
    .select(SELECT)
    .order('created_at', { ascending: false });
  if (error) return json({ error: error.message }, 500);
  return json(data);
};

export const POST: APIRoute = async (ctx) => {
  const session = await requireAdminApi(ctx);
  if (!session) return json({ error: 'unauthorized' }, 401);
  const body = await ctx.request.json().catch(() => null);
  if (!body?.name || !body?.category_id) return json({ error: 'name and category required' }, 400);
  const price = Number(body.price_bds);
  if (!Number.isFinite(price) || price < 0) return json({ error: 'invalid price' }, 400);
  const sale =
    body.sale_price_bds == null || body.sale_price_bds === ''
      ? null
      : Number(body.sale_price_bds);
  if (sale != null && (!Number.isFinite(sale) || sale < 0))
    return json({ error: 'invalid sale price' }, 400);
  if (sale != null && sale >= price)
    return json({ error: 'sale price must be lower than the regular price' }, 400);

  const id = `p_${crypto.randomUUID().slice(0, 8)}`;
  const { error } = await session.supabase.from('products').insert({
    id,
    name: String(body.name).slice(0, 200),
    brand: body.brand ? String(body.brand).slice(0, 120) : null,
    description: body.description ? String(body.description).slice(0, 2000) : null,
    category_id: String(body.category_id),
    price_bds: price,
    sale_price_bds: sale,
    stock_qty: Math.max(0, Math.floor(Number(body.stock_qty) || 0)),
    featured: Boolean(body.featured),
    hidden: Boolean(body.hidden),
    is_sample: false,
    low_stock_threshold:
      body.low_stock_threshold == null || body.low_stock_threshold === ''
        ? null
        : Math.max(0, Math.floor(Number(body.low_stock_threshold))),
  });
  if (error) return json({ error: error.message }, 400);

  if (body.cost_bds != null && body.cost_bds !== '') {
    await session.supabase
      .from('product_costs')
      .upsert({ product_id: id, cost_bds: Math.max(0, Number(body.cost_bds)) });
  }
  return json({ id });
};
