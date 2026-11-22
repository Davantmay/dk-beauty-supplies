export const prerender = false;

import type { APIRoute } from 'astro';
import { getSupabase } from '../../../../lib/supabase';

const json = (d: unknown, s = 200) =>
  new Response(JSON.stringify(d), { status: s, headers: { 'content-type': 'application/json' } });

export const GET: APIRoute = async (ctx) => {
  const supabase = getSupabase();
  if (!supabase) return json({ error: 'unavailable' }, 503);
  const { data, error } = await supabase.rpc('rewards_balance', {
    p_token: String(ctx.params.token ?? ''),
  });
  if (error) return json({ error: 'unavailable' }, 503);
  return json(data ?? { error: 'invalid' });
};
