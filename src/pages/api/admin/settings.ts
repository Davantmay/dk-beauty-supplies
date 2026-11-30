export const prerender = false;

import type { APIRoute } from 'astro';
import { requireAdminApi } from '../../../lib/admin';
import { SETTINGS_KEYS, DEFAULT_SETTINGS } from '../../../lib/settings';

const json = (d: unknown, s = 200) =>
  new Response(JSON.stringify(d), { status: s, headers: { 'content-type': 'application/json' } });

export const GET: APIRoute = async (ctx) => {
  const session = await requireAdminApi(ctx);
  if (!session) return json({ error: 'unauthorized' }, 401);
  const { data, error } = await session.supabase
    .from('settings')
    .select('key,value')
    .in('key', SETTINGS_KEYS as unknown as string[]);
  if (error) return json({ error: error.message }, 500);
  const out: Record<string, string> = { ...DEFAULT_SETTINGS };
  for (const row of data ?? []) if (row.key in out) out[row.key] = row.value;
  return json(out);
};

export const PATCH: APIRoute = async (ctx) => {
  const session = await requireAdminApi(ctx);
  if (!session) return json({ error: 'unauthorized' }, 401);
  const body = await ctx.request.json().catch(() => null);
  if (!body || typeof body !== 'object') return json({ error: 'invalid body' }, 400);

  const rows: { key: string; value: string }[] = [];
  for (const key of SETTINGS_KEYS) {
    if (!(key in body)) continue;
    let v = String(body[key] ?? '').slice(0, 500).trim();
    if (key === 'whatsapp_number' && v) {
      const digits = v.replace(/\D/g, '');
      if (digits.length < 7 || digits.length > 15) {
        return json({ error: 'WhatsApp number must be a valid international number.' }, 400);
      }
      v = digits; // normalise — placeholders can never override a real number
    }
    if (key === 'delivery_enabled' && v !== 'true' && v !== 'false') {
      return json({ error: 'delivery_enabled must be true or false' }, 400);
    }
    if (key === 'store_mode' && v !== 'live' && v !== 'coming_soon') {
      return json({ error: 'store_mode must be live or coming_soon' }, 400);
    }
    rows.push({ key, value: v });
  }
  if (rows.length === 0) return json({ error: 'nothing to update' }, 400);

  const { error } = await session.supabase.from('settings').upsert(rows);
  if (error) return json({ error: error.message }, 400);
  return json({ ok: true });
};
