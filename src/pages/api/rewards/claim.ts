export const prerender = false;

import type { APIRoute } from 'astro';
import { getSupabase } from '../../../lib/supabase';

const json = (d: unknown, s = 200) =>
  new Response(JSON.stringify(d), { status: s, headers: { 'content-type': 'application/json' } });

export const GET: APIRoute = async (ctx) => {
  const token = ctx.url.searchParams.get('token') ?? '';
  const supabase = getSupabase();
  if (!supabase) return json({ error: 'unavailable' }, 503);
  const { data, error } = await supabase.rpc('rewards_claim_info', { p_token: token });
  if (error) return json({ error: 'unavailable' }, 503);
  return json(data ?? { error: 'invalid' });
};

export const POST: APIRoute = async (ctx) => {
  const supabase = getSupabase();
  if (!supabase) return json({ error: 'unavailable' }, 503);
  const body = await ctx.request.json().catch(() => null);
  if (!body || typeof body !== 'object') return json({ error: 'invalid' }, 400);
  const { data, error } = await supabase.rpc('rewards_claim', {
    p_token: String(body.token ?? ''),
    p_phone: String(body.phone ?? ''),
    p_consent_version: String(body.consentVersion ?? ''),
  });
  if (error) return json({ error: 'unavailable' }, 503);
  return json(data ?? { error: 'invalid' }, (data as { error?: string })?.error ? 400 : 200);
};
