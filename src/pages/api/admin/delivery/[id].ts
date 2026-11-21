export const prerender = false;

import type { APIRoute } from 'astro';
import { requireAdminApi } from '../../../../lib/admin';

const json = (d: unknown, s = 200) =>
  new Response(JSON.stringify(d), { status: s, headers: { 'content-type': 'application/json' } });

/** PATCH {kind:'area'|'window', ...fields} — update a delivery area or window. */
export const PATCH: APIRoute = async (ctx) => {
  const session = await requireAdminApi(ctx);
  if (!session) return json({ error: 'unauthorized' }, 401);
  const body = await ctx.request.json().catch(() => null);
  if (!body) return json({ error: 'invalid body' }, 400);
  const id = Number(ctx.params.id);

  if (body.kind === 'area') {
    const patch: Record<string, unknown> = {};
    if ('area' in body) {
      const a = String(body.area).trim();
      if (!a) return json({ error: 'area cannot be empty' }, 400);
      patch.area = a.slice(0, 120);
    }
    if ('fee_bds' in body) {
      const fee = body.fee_bds == null || body.fee_bds === '' ? null : Number(body.fee_bds);
      if (fee != null && !(Number.isFinite(fee) && fee >= 0)) {
        return json({ error: 'invalid fee' }, 400);
      }
      patch.fee_bds = fee;
    }
    if ('enabled' in body) patch.enabled = Boolean(body.enabled);
    if ('sort_order' in body) patch.sort_order = Math.floor(Number(body.sort_order) || 0);
    const { error } = await session.supabase
      .from('delivery_areas')
      .update(patch)
      .eq('id', id);
    if (error) return json({ error: error.message }, 400);
    return json({ ok: true });
  }

  if (body.kind === 'window') {
    const patch: Record<string, unknown> = {};
    if ('day_of_week' in body) {
      const dow = Number(body.day_of_week);
      if (!Number.isInteger(dow) || dow < 0 || dow > 6)
        return json({ error: 'invalid day' }, 400);
      patch.day_of_week = dow;
    }
    for (const k of ['start_time', 'end_time'] as const) {
      if (k in body) {
        if (!/^\d{2}:\d{2}$/.test(String(body[k])))
          return json({ error: `invalid ${k}` }, 400);
        patch[k] = String(body[k]);
      }
    }
    if ('enabled' in body) patch.enabled = Boolean(body.enabled);
    const { error } = await session.supabase
      .from('collection_windows')
      .update(patch)
      .eq('id', id);
    if (error) return json({ error: error.message }, 400);
    return json({ ok: true });
  }

  return json({ error: 'unknown kind' }, 400);
};

export const DELETE: APIRoute = async (ctx) => {
  const session = await requireAdminApi(ctx);
  if (!session) return json({ error: 'unauthorized' }, 401);
  const kind = ctx.url.searchParams.get('kind');
  const table =
    kind === 'area' ? 'delivery_areas' : kind === 'window' ? 'collection_windows' : null;
  if (!table) return json({ error: 'kind required' }, 400);
  const { error } = await session.supabase
    .from(table)
    .delete()
    .eq('id', Number(ctx.params.id));
  if (error) return json({ error: error.message }, 400);
  return json({ ok: true });
};
