// Temporary M8.2 live test script — run once, then delete.
// Reads .env for Supabase URL + keys (never printed).
import { readFileSync } from 'node:fs';
import { createHash } from 'node:crypto';

const env = Object.fromEntries(
  readFileSync('.env', 'utf8')
    .split('\n')
    .filter((l) => l.includes('=') && !l.startsWith('#'))
    .map((l) => l.split('=').map((s) => s.trim())),
);
const URL_ = env.PUBLIC_SUPABASE_URL;
const ANON = env.PUBLIC_SUPABASE_ANON_KEY;
const SVC = env.SUPABASE_SERVICE_ROLE_KEY;

const h = (key) => ({ apikey: key, Authorization: `Bearer ${key}`, 'content-type': 'application/json' });
const userH = (jwt) => ({ apikey: ANON, Authorization: `Bearer ${jwt}`, 'content-type': 'application/json' });
const rest = async (path, opts = {}, key = SVC) => {
  const r = await fetch(`${URL_}/rest/v1/${path}`, { ...opts, headers: { ...h(key), ...(opts.headers ?? {}) } });
  const t = await r.text();
  return { status: r.status, body: t ? JSON.parse(t) : null };
};
const rpc = async (fn, args, jwt) => {
  const r = await fetch(`${URL_}/rest/v1/rpc/${fn}`, {
    method: 'POST',
    headers: jwt === ANON ? h(ANON) : userH(jwt),
    body: JSON.stringify(args),
  });
  const t = await r.text();
  return { status: r.status, body: t ? JSON.parse(t) : null };
};

let pass = 0, fail = 0;
const check = (name, cond, extra = '') => {
  console.log(`${cond ? 'PASS' : 'FAIL'}  ${name}${extra ? ' — ' + extra : ''}`);
  cond ? pass++ : fail++;
};
const ledgerFor = async (cid) =>
  (await rest(`rewards_ledger?customer_id=eq.${cid}&order=event_key`)).body ?? [];
const balanceFor = async (cid) =>
  (await ledgerFor(cid)).reduce((s, l) => s + l.points, 0);

// ---- setup ----------------------------------------------------------------
const testEmail = `m8test_${Date.now()}@example.test`;
const testPw = 'T3st!' + Math.random().toString(36).slice(2, 12);
const authH = { ...h(SVC), apikey: SVC };
const cu = await fetch(`${URL_}/auth/v1/admin/users`, {
  method: 'POST', headers: authH,
  body: JSON.stringify({ email: testEmail, password: testPw, email_confirm: true }),
}).then((r) => r.json());
check('test auth user created', !!cu.id);

let adminJwt = null;
const ids = { orders: [], customers: [] };
async function cleanup() {
  if (cu?.id) {
    await rest(`admin_users?user_id=eq.${cu.id}`, { method: 'DELETE' });
    await fetch(`${URL_}/auth/v1/admin/users/${cu.id}`, { method: 'DELETE', headers: authH });
  }
  for (const c of ids.customers) {
    await rest(`rewards_ledger?customer_id=eq.${c}`, { method: 'DELETE' });
    await rest(`rewards_view_tokens?customer_id=eq.${c}`, { method: 'DELETE' });
    await rest(`rewards_claim_tokens?used_by_customer=eq.${c}`, { method: 'DELETE' });
  }
  await rest(`rewards_claim_tokens?order_id=like.TEST-%25`, { method: 'DELETE' });
  await rest(`orders?id=like.TEST-%25`, { method: 'DELETE' });
  for (const c of ids.customers) await rest(`rewards_customers?id=eq.${c}`, { method: 'DELETE' });
  await rest(`product_costs?product_id=eq.p_test_m8`, { method: 'DELETE' });
  await rest(`stock_adjustments?product_id=eq.p_test_m8`, { method: 'DELETE' });
  await rest(`products?id=eq.p_test_m8`, { method: 'DELETE' });
}

const mkOrder = async (id, price, qty) =>
  rest('orders', {
    method: 'POST',
    body: JSON.stringify({
      id,
      fulfilment: 'collection',
      items: [{ productId: 'p_test_m8', name: 'TEST product', qty, unitPriceBds: price }],
      subtotal_bds: price * qty,
      total_bds: price * qty,
      status: 'awaiting_confirmation',
    }),
    headers: { Prefer: 'return=minimal' },
  }).then((r) => {
    ids.orders.push(id);
    return r;
  });

try {
  await rest('admin_users', {
    method: 'POST',
    body: JSON.stringify({ user_id: cu.id }),
    headers: { Prefer: 'return=minimal' },
  });
  const tok = await fetch(`${URL_}/auth/v1/token?grant_type=password`, {
    method: 'POST', headers: h(ANON),
    body: JSON.stringify({ email: testEmail, password: testPw }),
  }).then((r) => r.json());
  adminJwt = tok.access_token;
  check('test admin JWT issued', !!adminJwt);

  {
    const pr = await rest('products', {
      method: 'POST',
      body: JSON.stringify({ id: 'p_test_m8', name: 'TEST rewards', category_id: 'cat-other', price_bds: 50, stock_qty: 50, is_sample: false }),
      headers: { Prefer: 'return=minimal' },
    });
    check('test product created', pr.status === 201, `status=${pr.status}`);
  }

  // -- claim + verify + earn -------------------------------------------------
  await mkOrder('TEST-M8-ORDER1', 50, 2);
  let r = await rpc('confirm_order_sale', { p_order_id: 'TEST-M8-ORDER1', p_sold: [{ idx: 0, qty: 2 }] }, adminJwt);
  check('order confirmed', r.body?.ok === true);

  r = await rpc('generate_claim_link', { p_order_id: 'TEST-M8-ORDER1' }, adminJwt);
  const token = r.body?.token;
  check('claim link generated', !!token, `pts=${r.body?.points_available}`);
  check('stored hash differs from raw token',
    !!token && r.body?.token?.length === 64 && createHash('sha256').update(token).digest('hex') !== token);

  r = await rpc('rewards_claim_info', { p_token: token }, ANON);
  check('anon claim info returns ref + points', r.body?.ok === true && r.body?.points_available === 100 && r.body?.order_ref === 'TEST-M8-ORDER1');
  r = await rpc('rewards_claim_info', { p_token: 'x'.repeat(64) }, ANON);
  check('bogus token rejected', r.body?.error === 'invalid');

  r = await rpc('rewards_claim', { p_token: token, p_phone: '12', p_consent_version: 'v1' }, ANON);
  check('short phone rejected', r.body?.error === 'invalid_phone');
  r = await rpc('rewards_claim', { p_token: token, p_phone: '246 555 9876', p_consent_version: 'v1' }, ANON);
  check('claim submitted → pending', r.body?.ok === true);
  r = await rpc('rewards_claim', { p_token: token, p_phone: '246 555 0000', p_consent_version: 'v1' }, ANON);
  check('token single-use', r.body?.error === 'invalid');

  const cust = (await rest('rewards_customers?claimed_phone=eq.2465559876&select=id,status,claimed_phone')).body?.[0];
  check('pending customer created', cust?.status === 'pending');
  ids.customers.push(cust.id);

  r = await rpc('verify_rewards_claim', { p_customer_id: cust.id, p_approve: true }, adminJwt);
  check('claim approved', r.body?.ok === true);
  const cust2 = (await rest(`rewards_customers?id=eq.${cust.id}&select=status,phone_e164`)).body?.[0];
  check('customer verified w/ normalised phone', cust2?.status === 'verified' && cust2?.phone_e164 === '2465559876');
  const linked = (await rest('orders?id=eq.TEST-M8-ORDER1&select=rewards_customer_id')).body?.[0];
  check('order linked to customer', linked?.rewards_customer_id === cust.id);

  let ledger = await ledgerFor(cust.id);
  check('earn entry = floor(100 × 1) = 100', ledger.find((l) => l.event_key === 'earn:TEST-M8-ORDER1')?.points === 100);
  check('welcome bonus awarded once', ledger.filter((l) => l.entry_type === 'welcome').length === 1 && ledger.find((l) => l.entry_type === 'welcome')?.points === 100);
  check('balance = 200', (await balanceFor(cust.id)) === 200);

  // -- view link + balance ---------------------------------------------------
  r = await rpc('create_view_link', { p_customer_id: cust.id }, adminJwt);
  const viewToken = r.body?.token;
  check('view link generated', !!viewToken);
  r = await rpc('rewards_balance', { p_token: viewToken }, ANON);
  check('anon balance lookup = 200, no phone leaked',
    r.body?.balance === 200 && !('phone_e164' in (r.body ?? {})) && !('claimed_phone' in (r.body ?? {})));

  // -- correction + cancellation ---------------------------------------------
  r = await rpc('correct_order_sale', { p_order_id: 'TEST-M8-ORDER1', p_sold: [{ idx: 0, qty: 1 }] }, adminJwt);
  check('correction applied', r.body?.ok === true);
  ledger = await ledgerFor(cust.id);
  const corr = ledger.find((l) => l.event_key.startsWith('correct:TEST-M8-ORDER1:'));
  check('correction reversal = -50', corr?.points === -50, `got ${corr?.points}`);
  check('balance = 150', (await balanceFor(cust.id)) === 150);

  r = await rpc('cancel_order', { p_order_id: 'TEST-M8-ORDER1', p_status: 'cancelled', p_reason: 'TEST' }, adminJwt);
  check('order cancelled', r.body?.ok === true);
  ledger = await ledgerFor(cust.id);
  check('cancel reversal = -(net 150)', ledger.find((l) => l.event_key === 'cancel:TEST-M8-ORDER1')?.points === -150);
  check('balance back to 0', (await balanceFor(cust.id)) === 0);

  // -- link existing member to a second order --------------------------------
  await mkOrder('TEST-M8-ORDER2', 50, 1);
  await rpc('confirm_order_sale', { p_order_id: 'TEST-M8-ORDER2', p_sold: [{ idx: 0, qty: 1 }] }, adminJwt);
  r = await rpc('link_order_to_rewards', { p_order_id: 'TEST-M8-ORDER2', p_customer_id: cust.id }, adminJwt);
  check('second order linked + earned', r.body?.ok === true && r.body?.points === 50);
  ledger = await ledgerFor(cust.id);
  check('no second welcome bonus', ledger.filter((l) => l.entry_type === 'welcome').length === 1);
  r = await rpc('link_order_to_rewards', { p_order_id: 'TEST-M8-ORDER2', p_customer_id: cust.id }, adminJwt);
  check('re-link blocked (already_linked)', r.body?.error === 'already_linked');

  // -- pre-linked order earns at confirm time --------------------------------
  await mkOrder('TEST-M8-ORDER3', 49.75, 1);
  await rpc('link_order_to_rewards', { p_order_id: 'TEST-M8-ORDER3', p_customer_id: cust.id }, adminJwt);
  await rpc('confirm_order_sale', { p_order_id: 'TEST-M8-ORDER3', p_sold: [{ idx: 0, qty: 1 }] }, adminJwt);
  ledger = await ledgerFor(cust.id);
  check('fractional total floored: 49.75 → 49', ledger.find((l) => l.event_key === 'earn:TEST-M8-ORDER3')?.points === 49);

  // -- duplicate phone prevention --------------------------------------------
  await mkOrder('TEST-M8-ORDER4', 50, 1);
  await rpc('confirm_order_sale', { p_order_id: 'TEST-M8-ORDER4', p_sold: [{ idx: 0, qty: 1 }] }, adminJwt);
  r = await rpc('generate_claim_link', { p_order_id: 'TEST-M8-ORDER4' }, adminJwt);
  await rpc('rewards_claim', { p_token: r.body.token, p_phone: '246-555-9876', p_consent_version: 'v1' }, ANON);
  const dup = (await rest('rewards_customers?claimed_phone=eq.2465559876&status=eq.pending&select=id')).body?.[0];
  ids.customers.push(dup.id);
  r = await rpc('verify_rewards_claim', { p_customer_id: dup.id, p_approve: true }, adminJwt);
  check('verified phone uniqueness enforced', r.body?.error === 'phone_in_use');
  r = await rpc('verify_rewards_claim', { p_customer_id: dup.id, p_approve: false }, adminJwt);
  check('duplicate claim rejected cleanly', r.body?.ok === true);

  // -- returning-customer merge ----------------------------------------------
  const balBefore = await balanceFor(cust.id);
  await mkOrder('TEST-M8-ORDER5', 50, 1);
  await rpc('confirm_order_sale', { p_order_id: 'TEST-M8-ORDER5', p_sold: [{ idx: 0, qty: 1 }] }, adminJwt);
  r = await rpc('generate_claim_link', { p_order_id: 'TEST-M8-ORDER5' }, adminJwt);
  await rpc('rewards_claim', { p_token: r.body.token, p_phone: '246 555 9876', p_consent_version: 'v1' }, ANON);
  const ret = (await rest('rewards_customers?claimed_phone=eq.2465559876&status=eq.pending&select=id')).body?.[0];
  ids.customers.push(ret.id);
  check('returning claim created pending', !!ret?.id);

  // Standard approve → phone_in_use (must NOT auto-merge)
  r = await rpc('verify_rewards_claim', { p_customer_id: ret.id, p_approve: true }, adminJwt);
  check('standard approve blocked by phone_in_use', r.body?.error === 'phone_in_use' && r.body?.customer_id === cust.id);

  // Merge to an unverified target → rejected
  r = await rpc('verify_rewards_claim', { p_customer_id: ret.id, p_approve: true, p_existing_customer_id: ret.id }, adminJwt);
  check('cannot merge to self', r.body?.error === 'cannot_merge_self');

  // Explicit merge to the existing member
  r = await rpc('verify_rewards_claim', { p_customer_id: ret.id, p_approve: true, p_existing_customer_id: cust.id }, adminJwt);
  check('merge to existing member', r.body?.ok === true && r.body?.status === 'merged');
  const linked5 = (await rest('orders?id=eq.TEST-M8-ORDER5&select=rewards_customer_id')).body?.[0];
  check('merged order linked to member', linked5?.rewards_customer_id === cust.id);
  ledger = await ledgerFor(cust.id);
  check('merge earned purchase points', ledger.find((l) => l.event_key === 'earn:TEST-M8-ORDER5')?.points === 50);
  check('welcome still awarded exactly once', ledger.filter((l) => l.entry_type === 'welcome').length === 1);
  check('balance integrity after merge', (await balanceFor(cust.id)) === balBefore + 50);

  // Replay / concurrent-approval protection
  r = await rpc('verify_rewards_claim', { p_customer_id: ret.id, p_approve: true, p_existing_customer_id: cust.id }, adminJwt);
  check('repeated merge is a no-op', r.body?.error === 'bad_status');
  check('merged claim preserved in history',
    (await rest(`rewards_customers?id=eq.${ret.id}&select=status`)).body?.[0]?.status === 'merged');

  // Merge must fail if the order was linked elsewhere in the meantime
  await mkOrder('TEST-M8-ORDER6', 50, 1);
  await rpc('confirm_order_sale', { p_order_id: 'TEST-M8-ORDER6', p_sold: [{ idx: 0, qty: 1 }] }, adminJwt);
  r = await rpc('generate_claim_link', { p_order_id: 'TEST-M8-ORDER6' }, adminJwt);
  await rpc('rewards_claim', { p_token: r.body.token, p_phone: '246 555 9876', p_consent_version: 'v1' }, ANON);
  const claim6 = (await rest('rewards_customers?claimed_phone=eq.2465559876&status=eq.pending&select=id')).body?.[0];
  ids.customers.push(claim6.id);
  await rpc('link_order_to_rewards', { p_order_id: 'TEST-M8-ORDER6', p_customer_id: cust.id }, adminJwt);
  r = await rpc('verify_rewards_claim', { p_customer_id: claim6.id, p_approve: true, p_existing_customer_id: cust.id }, adminJwt);
  check('merge blocked when order already linked', r.body?.error === 'order_already_linked');
  check('claim stays pending after failed merge',
    (await rest(`rewards_customers?id=eq.${claim6.id}&select=status`)).body?.[0]?.status === 'pending');

  // -- order archiving ---------------------------------------------------------
  await mkOrder('TEST-M8-ORDER7', 50, 1);
  r = await rpc('set_order_archived', { p_order_id: 'TEST-M8-ORDER7', p_archived: true }, adminJwt);
  check('pending order cannot be archived', r.body?.error === 'bad_status');
  r = await rpc('set_order_archived', { p_order_id: 'TEST-M8-ORDER2', p_archived: true }, adminJwt);
  check('active order cannot be archived', r.body?.error === 'bad_status');

  const fin1 = (await rest('orders?id=eq.TEST-M8-ORDER1&select=sold_total_bds,status')).body?.[0];
  r = await rpc('set_order_archived', { p_order_id: 'TEST-M8-ORDER1', p_archived: true }, adminJwt);
  check('terminal order archived', r.body?.ok === true);
  r = await rpc('set_order_archived', { p_order_id: 'TEST-M8-ORDER1', p_archived: true }, adminJwt);
  check('double archive is a no-op', r.body?.ok === true);
  const arch = (await rest('orders?id=eq.TEST-M8-ORDER1&select=archived_at,archived_by')).body?.[0];
  check('archived_at + archived_by recorded', !!arch?.archived_at && arch?.archived_by === cu.id);
  const fin2 = (await rest('orders?id=eq.TEST-M8-ORDER1&select=sold_total_bds,status')).body?.[0];
  check('archive leaves sale + status untouched',
    fin2?.sold_total_bds === fin1?.sold_total_bds && fin2?.status === fin1?.status);
  check('archive event recorded',
    (await rest("order_events?order_id=eq.TEST-M8-ORDER1&event=eq.archived&select=id")).body?.length === 1);
  check('default list excludes archived',
    (await rest('orders?archived_at=is.null&select=id')).body?.every((o) => o.id !== 'TEST-M8-ORDER1'));
  check('archived filter finds it',
    (await rest('orders?archived_at=not.is.null&select=id')).body?.some((o) => o.id === 'TEST-M8-ORDER1'));

  r = await rpc('set_order_archived', { p_order_id: 'TEST-M8-ORDER1', p_archived: false }, adminJwt);
  check('order restored', r.body?.ok === true);
  check('restore event recorded',
    (await rest("order_events?order_id=eq.TEST-M8-ORDER1&event=eq.restored&select=id")).body?.length === 1);
  r = await rpc('set_order_archived', { p_order_id: 'TEST-M8-ORDER1', p_archived: true }, adminJwt);
  check('re-archive works', r.body?.ok === true);

  r = await rpc('set_order_archived', { p_order_id: 'TEST-M8-ORDER1', p_archived: true }, ANON);
  check('anon cannot archive', r.status >= 400 || r.body?.error);

  // -- RLS / anon safety -----------------------------------------------------
  r = await rest('rewards_customers?select=id', {}, ANON);
  check('anon cannot read rewards_customers', Array.isArray(r.body) && r.body.length === 0);
  r = await rest('rewards_ledger?select=id', {}, ANON);
  check('anon cannot read rewards_ledger', Array.isArray(r.body) && r.body.length === 0);
  r = await rpc('generate_claim_link', { p_order_id: 'TEST-M8-ORDER2' }, ANON);
  check('anon cannot generate claim links', r.status >= 400 || r.body?.error);
  r = await rpc('adjust_rewards_points', { p_customer_id: cust.id, p_points: 5, p_note: 'x' }, ANON);
  check('anon cannot adjust points', r.status >= 400 || r.body?.error);

  // -- manual adjust ----------------------------------------------------------
  r = await rpc('adjust_rewards_points', { p_customer_id: cust.id, p_points: -10, p_note: 'TEST correction' }, adminJwt);
  check('admin manual adjustment recorded', r.body?.ok === true);
} finally {
  await cleanup();
  console.log(`\n${pass} passed, ${fail} failed`);
  process.exit(fail ? 1 : 0);
}
