export const prerender = false;

import type { APIRoute } from 'astro';
import { requireAdminApi } from '../../../../lib/admin';

const json = (d: unknown, s = 200) =>
  new Response(JSON.stringify(d), { status: s, headers: { 'content-type': 'application/json' } });

const BUCKET = 'product-images';

export const PATCH: APIRoute = async (ctx) => {
  const session = await requireAdminApi(ctx);
  if (!session) return json({ error: 'unauthorized' }, 401);
  const body = await ctx.request.json().catch(() => null);
  if (!body) return json({ error: 'invalid body' }, 400);

  const patch: Record<string, unknown> = {};
  if ('sort_order' in body) patch.sort_order = Math.floor(Number(body.sort_order) || 0);

  const { error } = await session.supabase
    .from('product_images')
    .update(patch)
    .eq('id', ctx.params.id!);
  if (error) return json({ error: error.message }, 400);
  return json({ ok: true });
};

export const DELETE: APIRoute = async (ctx) => {
  const session = await requireAdminApi(ctx);
  if (!session) return json({ error: 'unauthorized' }, 401);

  const { data: row } = await session.supabase
    .from('product_images')
    .select('id,url')
    .eq('id', ctx.params.id!)
    .single();
  if (!row) return json({ error: 'not found' }, 404);

  const { error } = await session.supabase
    .from('product_images')
    .delete()
    .eq('id', ctx.params.id!);
  if (error) return json({ error: error.message }, 400);

  // Best-effort: remove the storage object if the URL points at our bucket.
  const marker = `/${BUCKET}/`;
  const idx = row.url.indexOf(marker);
  if (idx !== -1) {
    await session.supabase.storage
      .from(BUCKET)
      .remove([row.url.slice(idx + marker.length)]);
  }
  return json({ ok: true });
};
