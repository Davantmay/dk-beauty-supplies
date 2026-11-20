export const prerender = false;

import type { APIRoute } from 'astro';
import { requireAdminApi } from '../../../../lib/admin';

const json = (d: unknown, s = 200) =>
  new Response(JSON.stringify(d), { status: s, headers: { 'content-type': 'application/json' } });

export const PATCH: APIRoute = async (ctx) => {
  const session = await requireAdminApi(ctx);
  if (!session) return json({ error: 'unauthorized' }, 401);
  const body = await ctx.request.json().catch(() => null);
  if (!body) return json({ error: 'invalid body' }, 400);

  const patch: Record<string, unknown> = {};
  if ('stock_qty' in body)
    patch.stock_qty = Math.max(0, Math.floor(Number(body.stock_qty) || 0));
  if ('price_delta_bds' in body) patch.price_delta_bds = Number(body.price_delta_bds) || 0;
  if ('attributes' in body && typeof body.attributes === 'object' && body.attributes) {
    const attrs: Record<string, string> = {};
    for (const [k, v] of Object.entries(body.attributes)) {
      attrs[String(k).slice(0, 50)] = String(v).slice(0, 80);
    }
    patch.attributes = attrs;
  }
  const { error } = await session.supabase
    .from('product_variations')
    .update(patch)
    .eq('id', ctx.params.id!);
  if (error) return json({ error: error.message }, 400);
  return json({ ok: true });
};

export const DELETE: APIRoute = async (ctx) => {
  const session = await requireAdminApi(ctx);
  if (!session) return json({ error: 'unauthorized' }, 401);
  const { error } = await session.supabase
    .from('product_variations')
    .delete()
    .eq('id', ctx.params.id!);
  if (error) return json({ error: error.message }, 400);
  return json({ ok: true });
};
