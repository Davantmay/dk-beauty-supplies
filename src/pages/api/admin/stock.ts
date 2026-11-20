export const prerender = false;

import type { APIRoute } from 'astro';
import { requireAdminApi } from '../../../lib/admin';

const json = (d: unknown, s = 200) =>
  new Response(JSON.stringify(d), { status: s, headers: { 'content-type': 'application/json' } });

export const POST: APIRoute = async (ctx) => {
  const session = await requireAdminApi(ctx);
  if (!session) return json({ error: 'unauthorized' }, 401);
  const body = await ctx.request.json().catch(() => null);
  const productId = String(body?.product_id ?? '');
  const variationId = body?.variation_id ? String(body.variation_id) : null;
  const delta = Math.floor(Number(body?.delta));
  const reason = String(body?.reason ?? '').slice(0, 200) || null;
  if (!productId || !Number.isFinite(delta) || delta === 0) {
    return json({ error: 'product_id and a non-zero delta required' }, 400);
  }

  const table = variationId ? 'product_variations' : 'products';
  const { data: row } = await session.supabase
    .from(table)
    .select('id,stock_qty')
    .eq('id', variationId ?? productId)
    .single();
  if (!row) return json({ error: 'not found' }, 404);

  const next = Math.max(0, (row.stock_qty as number) + delta);
  const { error: upErr } = await session.supabase
    .from(table)
    .update({ stock_qty: next })
    .eq('id', row.id);
  if (upErr) return json({ error: upErr.message }, 400);

  const { error: logErr } = await session.supabase.from('stock_adjustments').insert({
    product_id: productId,
    variation_id: variationId,
    delta,
    reason,
    created_by: session.user.id,
  });
  if (logErr) return json({ error: logErr.message, stock_qty: next }, 400);
  return json({ ok: true, stock_qty: next });
};
