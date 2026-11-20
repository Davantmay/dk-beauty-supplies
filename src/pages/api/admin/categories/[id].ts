export const prerender = false;

import type { APIRoute } from 'astro';
import { requireAdminApi } from '../../../../lib/admin';

const json = (d: unknown, s = 200) =>
  new Response(JSON.stringify(d), { status: s, headers: { 'content-type': 'application/json' } });

function slugify(name: string): string {
  return name
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-|-$/g, '');
}

export const PATCH: APIRoute = async (ctx) => {
  const session = await requireAdminApi(ctx);
  if (!session) return json({ error: 'unauthorized' }, 401);
  const body = await ctx.request.json().catch(() => null);
  if (!body) return json({ error: 'invalid body' }, 400);

  const patch: Record<string, unknown> = {};
  if ('name' in body) {
    const name = String(body.name).trim();
    if (!name) return json({ error: 'name cannot be empty' }, 400);
    patch.name = name.slice(0, 120);
    patch.slug = slugify(name);
  }
  if ('sort_order' in body) patch.sort_order = Math.floor(Number(body.sort_order) || 0);
  if ('hidden' in body) patch.hidden = Boolean(body.hidden);

  const { error } = await session.supabase
    .from('categories')
    .update(patch)
    .eq('id', ctx.params.id!);
  if (error) return json({ error: error.message }, 400);
  return json({ ok: true });
};

export const DELETE: APIRoute = async (ctx) => {
  const session = await requireAdminApi(ctx);
  if (!session) return json({ error: 'unauthorized' }, 401);
  // Refuse to delete a category that still has products.
  const { count } = await session.supabase
    .from('products')
    .select('id', { count: 'exact', head: true })
    .eq('category_id', ctx.params.id!);
  if (count && count > 0) {
    return json({ error: `Category still has ${count} product(s) — move them first.` }, 409);
  }
  const { error } = await session.supabase
    .from('categories')
    .delete()
    .eq('id', ctx.params.id!);
  if (error) return json({ error: error.message }, 400);
  return json({ ok: true });
};
