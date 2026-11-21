export const prerender = false;

import type { APIRoute } from 'astro';
import { requireAdminApi } from '../../../lib/admin';

const json = (d: unknown, s = 200) =>
  new Response(JSON.stringify(d), { status: s, headers: { 'content-type': 'application/json' } });

// --- delivery areas ----------------------------------------------------

export const GET: APIRoute = async (ctx) => {
  const session = await requireAdminApi(ctx);
  if (!session) return json({ error: 'unauthorized' }, 401);
  const [{ data: areas, error: e1 }, { data: windows, error: e2 }] = await Promise.all([
    session.supabase.from('delivery_areas').select('*').order('sort_order'),
    session.supabase
      .from('collection_windows')
      .select('*')
      .order('day_of_week')
      .order('start_time'),
  ]);
  if (e1 || e2) return json({ error: e1?.message ?? e2?.message }, 500);
  return json({ areas: areas ?? [], windows: windows ?? [] });
};

export const POST: APIRoute = async (ctx) => {
  const session = await requireAdminApi(ctx);
  if (!session) return json({ error: 'unauthorized' }, 401);
  const body = await ctx.request.json().catch(() => null);
  if (!body) return json({ error: 'invalid body' }, 400);

  if (body.kind === 'area') {
    const area = String(body.area ?? '').trim();
    if (!area) return json({ error: 'area name required' }, 400);
    const fee = body.fee_bds == null || body.fee_bds === '' ? null : Number(body.fee_bds);
    if (fee != null && !(Number.isFinite(fee) && fee >= 0)) {
      return json({ error: 'invalid fee' }, 400);
    }
    const { data: max } = await session.supabase
      .from('delivery_areas')
      .select('sort_order')
      .order('sort_order', { ascending: false })
      .limit(1)
      .maybeSingle();
    const { error } = await session.supabase.from('delivery_areas').insert({
      area: area.slice(0, 120),
      fee_bds: fee,
      enabled: true,
      sort_order: (max?.sort_order ?? 0) + 1,
    });
    if (error) return json({ error: error.message }, 400);
    return json({ ok: true });
  }

  if (body.kind === 'window') {
    const dow = Number(body.day_of_week);
    const start = String(body.start_time ?? '');
    const end = String(body.end_time ?? '');
    if (
      !Number.isInteger(dow) || dow < 0 || dow > 6 ||
      !/^\d{2}:\d{2}$/.test(start) || !/^\d{2}:\d{2}$/.test(end) ||
      start >= end
    ) {
      return json({ error: 'valid day and start/end times required' }, 400);
    }
    const { error } = await session.supabase.from('collection_windows').insert({
      day_of_week: dow,
      start_time: start,
      end_time: end,
      enabled: true,
    });
    if (error) return json({ error: error.message }, 400);
    return json({ ok: true });
  }

  return json({ error: 'unknown kind' }, 400);
};
