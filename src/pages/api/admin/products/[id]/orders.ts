export const prerender = false;

import type { APIRoute } from 'astro';
import { requireAdminApi } from '../../../../../lib/admin';

const json = (d: unknown, s = 200) =>
  new Response(JSON.stringify(d), { status: s, headers: { 'content-type': 'application/json' } });

/**
 * How many orders reference this product in their items snapshot.
 * Used to warn before converting a SAMPLE product that appears in
 * test order history (the snapshots themselves are preserved).
 */
export const GET: APIRoute = async (ctx) => {
  const session = await requireAdminApi(ctx);
  if (!session) return json({ error: 'unauthorized' }, 401);
  const { count, error } = await session.supabase
    .from('orders')
    .select('id', { count: 'exact', head: true })
    .contains('items', JSON.stringify([{ productId: ctx.params.id! }]));
  if (error) return json({ error: error.message }, 500);
  return json({ orders: count ?? 0 });
};
