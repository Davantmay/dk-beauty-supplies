export const prerender = false;

import type { APIRoute } from 'astro';
import { requireAdminApi } from '../../../lib/admin';

const json = (d: unknown, s = 200) =>
  new Response(JSON.stringify(d), { status: s, headers: { 'content-type': 'application/json' } });

const BUCKET = 'product-images';
const ALLOWED = new Set(['image/jpeg', 'image/png', 'image/webp']);
const MAX_BYTES = 8 * 1024 * 1024;
const EXT: Record<string, string> = {
  'image/jpeg': 'jpg',
  'image/png': 'png',
  'image/webp': 'webp',
};

export const POST: APIRoute = async (ctx) => {
  const session = await requireAdminApi(ctx);
  if (!session) return json({ error: 'unauthorized' }, 401);

  const form = await ctx.request.formData().catch(() => null);
  const file = form?.get('file');
  const productId = String(form?.get('product_id') ?? '');
  if (!(file instanceof File) || !productId) {
    return json({ error: 'product_id and file required' }, 400);
  }
  if (!ALLOWED.has(file.type)) {
    return json({ error: 'Only JPEG, PNG or WebP images are allowed.' }, 400);
  }
  if (file.size > MAX_BYTES) return json({ error: 'Image must be under 8MB.' }, 400);

  const path = `${productId}/${crypto.randomUUID().slice(0, 8)}.${EXT[file.type]}`;
  const { error: upErr } = await session.supabase.storage
    .from(BUCKET)
    .upload(path, file, { contentType: file.type, upsert: false });
  if (upErr) return json({ error: upErr.message }, 400);

  const { data: pub } = session.supabase.storage.from(BUCKET).getPublicUrl(path);

  // New images go last.
  const { data: last } = await session.supabase
    .from('product_images')
    .select('sort_order')
    .eq('product_id', productId)
    .order('sort_order', { ascending: false })
    .limit(1)
    .maybeSingle();

  const { data, error } = await session.supabase
    .from('product_images')
    .insert({
      product_id: productId,
      url: pub.publicUrl,
      sort_order: (last?.sort_order ?? -1) + 1,
    })
    .select()
    .single();
  if (error) {
    await session.supabase.storage.from(BUCKET).remove([path]);
    return json({ error: error.message }, 400);
  }
  return json(data);
};
