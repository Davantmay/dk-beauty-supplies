// Temporary M7 live test script — run once, then delete.
// Reads .env for Supabase URL + keys (never printed).
import { readFileSync } from 'node:fs';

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

// ---- setup: throwaway admin user -----------------------------------------
const testEmail = `m7test_${Date.now()}@example.test`;
const testPw = 'T3st!' + Math.random().toString(36).slice(2, 12);
const authH = { ...h(SVC), apikey: SVC };

const cu = await fetch(`${URL_}/auth/v1/admin/users`, {
  method: 'POST',
  headers: authH,
  body: JSON.stringify({ email: testEmail, password: testPw, email_confirm: true }),
}).then((r) => r.json());
check('test auth user created', !!cu.id);

let adminJwt = null;
let cleanupDone = false;
async function cleanup() {
  if (cleanupDone) return;
  cleanupDone = true;
  if (cu?.id) {
    await rest(`admin_users?user_id=eq.${cu.id}`, { method: 'DELETE' });
    await fetch(`${URL_}/auth/v1/admin/users/${cu.id}`, { method: 'DELETE', headers: authH });
  }
  await rest(`orders?id=like.TEST-%25`, { method: 'DELETE' });
  await rest(`product_variations?product_id=eq.p_test_m7`, { method: 'DELETE' });
  await rest(`product_images?product_id=eq.p_test_m7`, { method: 'DELETE' });
  await rest(`product_costs?product_id=eq.p_test_m7`, { method: 'DELETE' });
  await rest(`stock_adjustments?product_id=eq.p_test_m7`, { method: 'DELETE' });
  await rest(`products?id=eq.p_test_m7`, { method: 'DELETE' });
}

try {
  await rest('admin_users', {
    method: 'POST',
    body: JSON.stringify({ user_id: cu.id }),
    headers: { Prefer: 'return=minimal' },
  });

  const tok = await fetch(`${URL_}/auth/v1/token?grant_type=password`, {
    method: 'POST',
    headers: h(ANON),
    body: JSON.stringify({ email: testEmail, password: testPw }),
  }).then((r) => r.json());
  adminJwt = tok.access_token;
  check('test admin JWT issued', !!adminJwt);

  // ---- test product + order ---------------------------------------------
  await rest('products', {
    method: 'POST',
    body: JSON.stringify({
      id: 'p_test_m7', name: 'M7 TEST Wig', category_id: 'cat-wigs',
      price_bds: 160, stock_qty: 10, hidden: false,
    }),
    headers: { Prefer: 'return=minimal' },
  });
  await rest('product_variations', {
    method: 'POST',
    body: JSON.stringify({
      id: 'pv_test_m7', product_id: 'p_test_m7',
      attributes: { Colour: 'Natural' }, stock_qty: 5, price_delta_bds: 0,
    }),
    headers: { Prefer: 'return=minimal' },
  });

  const mkOrder = async (ref, items) =>
    rest('orders', {
      method: 'POST',
      body: JSON.stringify({
        id: ref, status: 'awaiting_confirmation', fulfilment: 'collection',
        items, subtotal_bds: items.reduce((s, i) => s + i.qty * i.unitPriceBds, 0),
        total_bds: items.reduce((s, i) => s + i.qty * i.unitPriceBds, 0),
      }),
      headers: { Prefer: 'return=minimal' },
    });

  // ORDER 1: full confirm — 2 base-stock units
  await mkOrder('TEST-M7-001', [
    { productId: 'p_test_m7', name: 'M7 TEST Wig', qty: 2, unitPriceBds: 160 },
  ]);
  const c1 = await rpc('confirm_order_sale', {
    p_order_id: 'TEST-M7-001',
    p_sold: [{ idx: 0, qty: 2 }],
  }, adminJwt);
  check('full confirm ok', c1.body?.ok === true, JSON.stringify(c1.body?.status));
  const s1 = await rest('products?id=eq.p_test_m7&select=stock_qty');
  check('stock deducted 10→8', s1.body?.[0]?.stock_qty === 8, `now ${s1.body?.[0]?.stock_qty}`);

  // double confirm must not deduct again
  const c1b = await rpc('confirm_order_sale', {
    p_order_id: 'TEST-M7-001',
    p_sold: [{ idx: 0, qty: 2 }],
  }, adminJwt);
  check('double confirm rejected', c1b.body?.error === 'already_confirmed');
  const s1b = await rest('products?id=eq.p_test_m7&select=stock_qty');
  check('no double deduction', s1b.body?.[0]?.stock_qty === 8);

  // ORDER 2: insufficient stock — qty 20 > 8
  await mkOrder('TEST-M7-002', [
    { productId: 'p_test_m7', name: 'M7 TEST Wig', qty: 20, unitPriceBds: 160 },
  ]);
  const c2 = await rpc('confirm_order_sale', {
    p_order_id: 'TEST-M7-002',
    p_sold: [{ idx: 0, qty: 20 }],
  }, adminJwt);
  check('insufficient stock rejected', (c2.status === 400 || c2.body?.code === 'P0001'), c2.body?.message?.slice(0, 60));
  const s2 = await rest('products?id=eq.p_test_m7&select=stock_qty');
  check('stock unchanged after failed confirm', s2.body?.[0]?.stock_qty === 8);
  const o2 = await rest('orders?id=eq.TEST-M7-002&select=status,sold_items');
  check('order rolled back', o2.body?.[0]?.status === 'awaiting_confirmation' && o2.body?.[0]?.sold_items === null);

  // ORDER 3: partial — 2-item order, sell only item A fully, 1 of 3 of item B
  await mkOrder('TEST-M7-003', [
    { productId: 'p_test_m7', name: 'M7 TEST Wig', qty: 2, unitPriceBds: 160 },
    { productId: 'p_test_m7', variationId: 'pv_test_m7', name: 'M7 TEST Wig', variantLabel: 'Colour: Natural', qty: 3, unitPriceBds: 160 },
  ]);
  const c3 = await rpc('confirm_order_sale', {
    p_order_id: 'TEST-M7-003',
    p_sold: [{ idx: 0, qty: 2 }, { idx: 1, qty: 1 }],
  }, adminJwt);
  check('partial confirm ok', c3.body?.ok === true && c3.body?.status === 'partially_confirmed');
  const s3a = await rest('products?id=eq.p_test_m7&select=stock_qty');
  const s3b = await rest('product_variations?id=eq.pv_test_m7&select=stock_qty');
  check('base stock 8→6', s3a.body?.[0]?.stock_qty === 6);
  check('variation stock 5→4', s3b.body?.[0]?.stock_qty === 4);
  const o3 = await rest('orders?id=eq.TEST-M7-003&select=sold_total_bds,sold_items');
  check('partial revenue = 480', Number(o3.body?.[0]?.sold_total_bds) === 480, `${o3.body?.[0]?.sold_total_bds}`);

  // correction: base 2→1 (restore 1), variation 1→0 (restore 1) → revenue 160
  const c4 = await rpc('correct_order_sale', {
    p_order_id: 'TEST-M7-003',
    p_sold: [{ idx: 0, qty: 1 }, { idx: 1, qty: 0 }],
  }, adminJwt);
  check('correction ok', c4.body?.ok === true && c4.body?.status === 'partially_confirmed', JSON.stringify(c4.body).slice(0, 120));
  const s4a = await rest('products?id=eq.p_test_m7&select=stock_qty');
  const s4b = await rest('product_variations?id=eq.pv_test_m7&select=stock_qty');
  check('base 6→7 after correction', s4a.body?.[0]?.stock_qty === 7, `now ${s4a.body?.[0]?.stock_qty}`);
  check('variation 4→5 restored', s4b.body?.[0]?.stock_qty === 5);
  const o4 = await rest('orders?id=eq.TEST-M7-003&select=sold_total_bds');
  check('corrected revenue = 160', Number(o4.body?.[0]?.sold_total_bds) === 160, `${o4.body?.[0]?.sold_total_bds}`);

  // ORDER 4: confirm then cancel → stock restored
  await mkOrder('TEST-M7-004', [
    { productId: 'p_test_m7', name: 'M7 TEST Wig', qty: 1, unitPriceBds: 160 },
  ]);
  await rpc('confirm_order_sale', {
    p_order_id: 'TEST-M7-004', p_sold: [{ idx: 0, qty: 1 }],
  }, adminJwt);
  const s5a = await rest('products?id=eq.p_test_m7&select=stock_qty');
  check('base 7→6 after confirm', s5a.body?.[0]?.stock_qty === 6, `now ${s5a.body?.[0]?.stock_qty}`);
  const c6 = await rpc('cancel_order', {
    p_order_id: 'TEST-M7-004', p_status: 'cancelled', p_reason: 'test cancel',
  }, adminJwt);
  check('cancel ok', c6.body?.ok === true);
  const s5b = await rest('products?id=eq.p_test_m7&select=stock_qty');
  check('stock restored on cancel 6→7', s5b.body?.[0]?.stock_qty === 7);
  const o6 = await rest('orders?id=eq.TEST-M7-004&select=status,cancel_reason');
  check('order cancelled w/ reason', o6.body?.[0]?.status === 'cancelled' && o6.body?.[0]?.cancel_reason === 'test cancel');

  // audit trail checks
  const ev = await rest('order_events?order_id=eq.TEST-M7-003&select=event', { headers: h(SVC) });
  const evTypes = (ev.body ?? []).map((e) => e.event).sort().join(',');
  check('order_events logged', evTypes.includes('corrected') && evTypes.includes('partially_confirmed'), evTypes);
  const adj = await rest('stock_adjustments?product_id=eq.p_test_m7&select=delta,reason&order=created_at');
  check('stock_adjustments recorded', (adj.body ?? []).length >= 5, `${(adj.body ?? []).length} rows`);

  // anon cannot see orders
  const anon = await rest('orders?select=id&limit=1', {}, ANON);
  check('anon cannot read orders', Array.isArray(anon.body) && anon.body.length === 0);
  // anon cannot call the rpc
  const anonRpc = await rpc('confirm_order_sale', { p_order_id: 'TEST-M7-001', p_sold: [] }, ANON);
  check('anon rpc blocked', anonRpc.status === 400 || anonRpc.body?.error !== undefined || anonRpc.body?.ok !== true);

  // non-admin authenticated user blocked
  const u2 = await fetch(`${URL_}/auth/v1/admin/users`, {
    method: 'POST', headers: authH,
    body: JSON.stringify({ email: `m7non_${Date.now()}@example.test`, password: testPw, email_confirm: true }),
  }).then((r) => r.json());
  const tok2 = await fetch(`${URL_}/auth/v1/token?grant_type=password`, {
    method: 'POST', headers: h(ANON),
    body: JSON.stringify({ email: u2.email, password: testPw }),
  }).then((r) => r.json());
  const nonRpc = await rpc('confirm_order_sale', { p_order_id: 'TEST-M7-001', p_sold: [{ idx: 0, qty: 1 }] }, tok2.access_token);
  check('non-admin rpc blocked', nonRpc.body?.message?.includes('forbidden') || nonRpc.body?.error !== undefined);
  await fetch(`${URL_}/auth/v1/admin/users/${u2.id}`, { method: 'DELETE', headers: authH });
} finally {
  await cleanup();
}
console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
