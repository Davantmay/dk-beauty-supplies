export const prerender = false;

import type { APIRoute } from 'astro';
import { requireAdminApi } from '../../../../lib/admin';

const json = (d: unknown, s = 200) =>
  new Response(JSON.stringify(d), { status: s, headers: { 'content-type': 'application/json' } });

const FULFILMENT_STATES = new Set([
  'ready_for_collection',
  'out_for_delivery',
  'completed',
]);
const CANCEL_STATES = new Set(['cancelled', 'not_collected']);

/** Sale must be recorded before fulfilment progresses. */
const FULFILMENT_ALLOWED_FROM = new Set([
  'confirmed',
  'partially_confirmed',
  'ready_for_collection',
  'out_for_delivery',
]);

export const GET: APIRoute = async (ctx) => {
  const session = await requireAdminApi(ctx);
  if (!session) return json({ error: 'unauthorized' }, 401);
  const [{ data: order, error }, { data: events }] = await Promise.all([
    session.supabase.from('orders').select('*').eq('id', ctx.params.id!).single(),
    session.supabase
      .from('order_events')
      .select('*')
      .eq('order_id', ctx.params.id!)
      .order('created_at'),
  ]);
  if (error || !order) return json({ error: 'not found' }, 404);
  return json({ order, events: events ?? [] });
};

/** POST body: {action:'confirm'|'correct'|'status', sold?, status?, reason?} */
export const POST: APIRoute = async (ctx) => {
  const session = await requireAdminApi(ctx);
  if (!session) return json({ error: 'unauthorized' }, 401);
  const body = await ctx.request.json().catch(() => null);
  const orderId = ctx.params.id!;

  if (body?.action === 'confirm' || body?.action === 'correct') {
    const sold = Array.isArray(body.sold) ? body.sold : null;
    if (!sold) return json({ error: 'sold array required' }, 400);
    for (const s of sold) {
      if (!Number.isInteger(s.idx) || s.idx < 0 || !Number.isInteger(s.qty) || s.qty < 0) {
        return json({ error: 'invalid sold entry' }, 400);
      }
    }
    const fn = body.action === 'confirm' ? 'confirm_order_sale' : 'correct_order_sale';
    const { data, error } = await session.supabase.rpc(fn, {
      p_order_id: orderId,
      p_sold: sold,
    });
    if (error) {
      // Insufficient stock and invalid qty surface as raised exceptions.
      const msg = error.message ?? '';
      return json(
        {
          error: msg.includes('insufficient stock')
            ? 'insufficient_stock'
            : msg.includes('invalid sold quantity')
              ? 'invalid_quantity'
              : 'failed',
          message: msg,
        },
        409,
      );
    }
    if (data?.error === 'already_confirmed') {
      return json({ error: 'already_confirmed', ...data }, 409);
    }
    if (data?.error) return json(data, data.error === 'not_found' ? 404 : 409);
    return json(data);
  }

  if (body?.action === 'archive' || body?.action === 'restore') {
    const { data, error } = await session.supabase.rpc('set_order_archived', {
      p_order_id: orderId,
      p_archived: body.action === 'archive',
    });
    if (error) return json({ error: 'failed', message: error.message }, 409);
    if (data?.error) return json(data, data.error === 'not_found' ? 404 : 409);
    return json(data);
  }

  if (body?.action === 'status') {
    const next = String(body.status ?? '');
    if (CANCEL_STATES.has(next)) {
      const { data, error } = await session.supabase.rpc('cancel_order', {
        p_order_id: orderId,
        p_status: next,
        p_reason: body.reason ? String(body.reason).slice(0, 200) : null,
      });
      if (error) return json({ error: 'failed', message: error.message }, 409);
      if (data?.error) return json(data, data.error === 'not_found' ? 404 : 409);
      return json(data);
    }
    if (!FULFILMENT_STATES.has(next)) return json({ error: 'invalid status' }, 400);

    // Fulfilment transitions: only after a sale is confirmed.
    const { data: order } = await session.supabase
      .from('orders')
      .select('status,sold_items')
      .eq('id', orderId)
      .single();
    if (!order) return json({ error: 'not found' }, 404);
    if (order.sold_items == null && next !== 'completed') {
      return json({ error: 'confirm the sale before updating fulfilment' }, 409);
    }
    if (!FULFILMENT_ALLOWED_FROM.has(order.status)) {
      return json({ error: `cannot move from ${order.status} to ${next}` }, 409);
    }
    if (next === 'completed' && order.sold_items == null) {
      return json({ error: 'confirm the sale before completing' }, 409);
    }
    const { error } = await session.supabase
      .from('orders')
      .update({ status: next })
      .eq('id', orderId);
    if (error) return json({ error: error.message }, 400);
    await session.supabase.from('order_events').insert({
      order_id: orderId,
      event: next,
      actor: session.user.id,
      details: { from: order.status },
    });
    return json({ ok: true, status: next });
  }

  return json({ error: 'unknown action' }, 400);
};
