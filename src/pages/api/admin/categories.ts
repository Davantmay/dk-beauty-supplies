export const prerender = false;

import type { APIRoute } from 'astro';
import { requireAdminApi } from '../../../lib/admin';

const json = (d: unknown, s = 200) =>
  new Response(JSON.stringify(d), { status: s, headers: { 'content-type': 'application/json' } });

function slugify(name: string): string {
  return name
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-|-$/g, '');
}

export const GET: APIRoute = async (ctx) => {
  const session = await requireAdminApi(ctx);
  if (!session) return json({ error: 'unauthorized' }, 401);
  const { data, error } = await session.supabase
    .from('categories')
    .select('*')
    .order('sort_order');
  if (error) return json({ error: error.message }, 500);
  return json(data);
};

export const POST: APIRoute = async (ctx) => {
  const session = await requireAdminApi(ctx);
  if (!session) return json({ error: 'unauthorized' }, 401);
  const body = await ctx.request.json().catch(() => null);
  const name = String(body?.name ?? '').trim();
  if (!name) return json({ error: 'name required' }, 400);

  const slug = slugify(name);
  const id = `cat_${crypto.randomUUID().slice(0, 8)}`;
  const { data: max } = await session.supabase
    .from('categories')
    .select('sort_order')
    .order('sort_order', { ascending: false })
    .limit(1)
    .maybeSingle();
  const { error } = await session.supabase.from('categories').insert({
    id,
    name: name.slice(0, 120),
    slug,
    sort_order: (max?.sort_order ?? 0) + 1,
    hidden: false,
  });
  if (error) return json({ error: error.message }, 400);
  return json({ id, slug });
};
