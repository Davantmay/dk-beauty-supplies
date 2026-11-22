export const prerender = false;

import type { APIRoute } from 'astro';
import { requireAdminApi } from '../../../lib/admin';

const json = (d: unknown, s = 200) =>
  new Response(JSON.stringify(d), { status: s, headers: { 'content-type': 'application/json' } });

const RULE_KEYS = ['earn_per_bds', 'welcome_points', 'redeem_rate', 'referral'];

export const GET: APIRoute = async (ctx) => {
  const session = await requireAdminApi(ctx);
  if (!session) return json({ error: 'unauthorized' }, 401);
  const sb = session.supabase;

  const ledgerFor = ctx.url.searchParams.get('ledger');
  if (ledgerFor) {
    const { data, error } = await sb
      .from('rewards_ledger')
      .select('id,order_id,event_key,entry_type,points,note,created_at')
      .eq('customer_id', ledgerFor)
      .order('id', { ascending: false })
      .limit(200);
    if (error) return json({ error: error.message }, 500);
    return json({ ledger: data ?? [] });
  }

  const [custRes, ledgerRes, rulesRes, claimsRes] = await Promise.all([
    sb
      .from('rewards_customers')
      .select('id,claimed_phone,phone_e164,status,consent_at,verified_at,created_at')
      .order('created_at', { ascending: false })
      .limit(500),
    sb.from('rewards_ledger').select('customer_id,points'),
    sb.from('rewards_rules').select('key,value'),
    sb.from('rewards_claim_tokens').select('order_id,status,used_by_customer,created_at,expires_at'),
  ]);
  if (custRes.error) return json({ error: custRes.error.message }, 500);

  const balances: Record<string, number> = {};
  for (const row of ledgerRes.data ?? []) {
    balances[row.customer_id] = (balances[row.customer_id] ?? 0) + row.points;
  }
  const customers = (custRes.data ?? []).map((c) => ({ ...c, balance: balances[c.id] ?? 0 }));

  return json({
    customers,
    rules: rulesRes.data ?? [],
    claims: claimsRes.data ?? [],
  });
};

export const POST: APIRoute = async (ctx) => {
  const session = await requireAdminApi(ctx);
  if (!session) return json({ error: 'unauthorized' }, 401);
  const sb = session.supabase;
  const body = await ctx.request.json().catch(() => null);
  if (!body || typeof body !== 'object' || typeof body.action !== 'string') {
    return json({ error: 'invalid body' }, 400);
  }
  const origin = new URL(ctx.request.url).origin;

  const rpc = async (fn: string, args: Record<string, unknown>) => {
    const { data, error } = await sb.rpc(fn, args);
    if (error) return json({ error: error.message }, 500);
    const err = (data as { error?: string } | null)?.error;
    return json(data, err ? 400 : 200);
  };

  switch (body.action) {
    case 'claim_link': {
      const { data, error } = await sb.rpc('generate_claim_link', {
        p_order_id: String(body.orderId ?? ''),
      });
      if (error) return json({ error: error.message }, 500);
      if (!data?.ok) return json(data, 400);
      return json({ ok: true, url: `${origin}/rewards/claim/${data.token}`, ...data });
    }
    case 'verify':
      return rpc('verify_rewards_claim', {
        p_customer_id: String(body.customerId ?? ''),
        p_approve: Boolean(body.approve),
        p_phone: body.phone == null ? null : String(body.phone),
        p_existing_customer_id:
          body.existingCustomerId == null ? null : String(body.existingCustomerId),
      });
    case 'adjust':
      return rpc('adjust_rewards_points', {
        p_customer_id: String(body.customerId ?? ''),
        p_points: Number(body.points ?? 0),
        p_note: String(body.note ?? ''),
      });
    case 'view_link': {
      const { data, error } = await sb.rpc('create_view_link', {
        p_customer_id: String(body.customerId ?? ''),
      });
      if (error) return json({ error: error.message }, 500);
      if (!data?.ok) return json(data, 400);
      return json({ ok: true, url: `${origin}/rewards/balance/${data.token}` });
    }
    case 'link':
      return rpc('link_order_to_rewards', {
        p_order_id: String(body.orderId ?? ''),
        p_customer_id: String(body.customerId ?? ''),
      });
    case 'withdraw':
      return rpc('withdraw_rewards_customer', {
        p_customer_id: String(body.customerId ?? ''),
      });
    case 'update_rule': {
      const key = String(body.key ?? '');
      if (!RULE_KEYS.includes(key)) return json({ error: 'unknown rule' }, 400);
      const { error } = await sb
        .from('rewards_rules')
        .upsert({ key, value: body.value, updated_by: session.user.id }, { onConflict: 'key' });
      if (error) return json({ error: error.message }, 500);
      return json({ ok: true });
    }
    default:
      return json({ error: 'unknown action' }, 400);
  }
};
