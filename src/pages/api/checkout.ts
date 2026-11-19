export const prerender = false;

import type { APIRoute } from 'astro';
import { randomBytes } from 'node:crypto';
import { catalogStatus, getProduct } from '../../lib/catalog';
import { getDeliveryAreas, getWhatsAppNumber } from '../../lib/fulfilment';
import { getServiceSupabase } from '../../lib/supabase';
import { effectivePriceBds } from '../../lib/types';
import { buildOrderMessage, waMeUrl, type OrderLine } from '../../lib/whatsapp';

interface InItem {
  productId: string;
  variationId?: string;
  qty: number;
  /** Sent by the browser only to detect changes — never used for totals. */
  unitPriceBds?: number;
}

interface CheckoutBody {
  clientRef?: string;
  customer?: { name?: string; phone?: string; notes?: string };
  fulfilment?: string;
  deliveryArea?: string;
  preferredDate?: string;
  preferredWindow?: string;
  items?: InItem[];
  /** Honeypot — must stay empty. */
  website?: string;
}

const json = (data: unknown, status = 200) =>
  new Response(JSON.stringify(data), {
    status,
    headers: { 'content-type': 'application/json' },
  });

function orderRef(): string {
  const d = new Date();
  const ymd =
    String(d.getFullYear()).slice(2) +
    String(d.getMonth() + 1).padStart(2, '0') +
    String(d.getDate()).padStart(2, '0');
  return `PL-${ymd}-${randomBytes(2).toString('hex').toUpperCase()}`;
}

function bad(message: string) {
  return json({ error: 'validation', message }, 400);
}

export const POST: APIRoute = async ({ request }) => {
  // --- parse + basic limits -------------------------------------------
  if ((request.headers.get('content-length') ?? '0') > '32768') {
    return json({ error: 'payload_too_large' }, 413);
  }
  let body: CheckoutBody;
  try {
    body = await request.json();
  } catch {
    return bad('Invalid request.');
  }
  if (body.website) return bad('Invalid request.'); // honeypot

  const name = body.customer?.name?.trim() ?? '';
  const phone = body.customer?.phone?.trim() ?? '';
  const notes = body.customer?.notes?.trim().slice(0, 500) ?? '';
  const fulfilment = body.fulfilment;
  const items = Array.isArray(body.items) ? body.items.slice(0, 50) : [];

  if (name.length < 2 || name.length > 80) return bad('Please enter your name.');
  if (!/^[+()\-\s0-9]{6,20}$/.test(phone)) return bad('Please enter a valid contact number.');
  if (fulfilment !== 'collection' && fulfilment !== 'delivery') {
    return bad('Please choose delivery or collection.');
  }
  if (items.length === 0) return bad('Your basket is empty.');

  // --- delivery area (server-side lookup — never trust the client) ----
  let deliveryFeeBds: number | null = null;
  let deliveryArea: string | null = null;
  if (fulfilment === 'delivery') {
    const areas = await getDeliveryAreas();
    const area = areas.find((a) => a.area === body.deliveryArea?.trim());
    if (!area) return bad('Please choose a valid delivery area.');
    deliveryArea = area.area;
    deliveryFeeBds = area.feeBds; // may be null = "To Be Confirmed"
  }

  // --- re-price every line from the catalogue --------------------------
  const lines: OrderLine[] = [];
  const changes: { productId: string; variationId: string | null; reason: string }[] = [];
  let subtotalBds = 0;

  for (const item of items) {
    const p = await getProduct(String(item.productId));
    const qty = Math.floor(Number(item.qty));
    if (!p || !Number.isFinite(qty) || qty < 1) {
      changes.push({
        productId: String(item.productId),
        variationId: item.variationId ?? null,
        reason: 'unavailable',
      });
      continue;
    }
    let unit = effectivePriceBds(p);
    let stock = p.stockQty;
    let variantLabel: string | null = null;
    if (item.variationId) {
      const v = p.variations.find((v) => v.id === item.variationId);
      if (!v) {
        changes.push({
          productId: String(item.productId),
          variationId: String(item.variationId),
          reason: 'unavailable',
        });
        continue;
      }
      unit += Number(v.priceDeltaBds ?? 0);
      stock = v.stockQty;
      variantLabel = Object.entries(v.attributes)
        .map(([k, val]) => `${k}: ${val}`)
        .join(' • ');
    }
    if (stock < 1) {
      changes.push({
        productId: String(item.productId),
        variationId: item.variationId ?? null,
        reason: 'out_of_stock',
      });
      continue;
    }
    const changedPrice =
      item.unitPriceBds != null && Math.abs(unit - Number(item.unitPriceBds)) > 0.005;
    const clamped = qty > stock;
    if (changedPrice || clamped) {
      changes.push({
        productId: String(item.productId),
        variationId: item.variationId ?? null,
        reason: changedPrice ? 'price_changed' : 'stock_reduced',
      });
      continue;
    }
    lines.push({ name: p.name, variantLabel, qty, unitPriceBds: unit });
    subtotalBds += qty * unit;
  }

  if (changes.length > 0) {
    return json({ error: 'basket_changed', changes }, 409);
  }

  const totalBds =
    fulfilment === 'delivery' && deliveryFeeBds == null
      ? null
      : subtotalBds + (deliveryFeeBds ?? 0);
  const preferred = [body.preferredDate, body.preferredWindow]
    .filter(Boolean)
    .join(' • ')
    .slice(0, 120);

  // --- persistence (service role, server-side only) --------------------
  const status = catalogStatus();
  const supabase = getServiceSupabase();
  let persisted = false;
  let ref: string;

  if (supabase) {
    // Idempotency: same browser clientRef returns the existing order.
    const { data: existing } = await supabase
      .from('orders')
      .select('id')
      .eq('client_ref', body.clientRef)
      .maybeSingle();
    if (existing) {
      ref = existing.id;
      persisted = true;
    } else {
      ref = orderRef();
      const { error } = await supabase.from('orders').insert({
        id: ref,
        client_ref: body.clientRef,
        status: 'awaiting_confirmation',
        customer_name: name,
        customer_phone: phone,
        fulfilment,
        delivery_area: deliveryArea,
        delivery_fee_bds: deliveryFeeBds,
        preferred_window: preferred || null,
        notes: notes || null,
        items: lines,
        subtotal_bds: subtotalBds,
        total_bds: totalBds,
        stock_deducted: false,
      });
      if (error) {
        return json({ error: 'order_not_saved', message: 'Could not save your order.' }, 503);
      }
      persisted = true;
    }
  } else {
    // No Supabase configured — development mode only. Still produce the
    // WhatsApp message, but honestly report that nothing was saved.
    if (status !== 'sample') {
      return json({ error: 'order_not_saved', message: 'Could not save your order.' }, 503);
    }
    ref = orderRef();
  }

  const details = {
    orderRef: ref,
    customerName: name,
    customerPhone: phone,
    notes: notes || undefined,
    fulfilment: fulfilment as 'collection' | 'delivery',
    deliveryArea,
    preferred: preferred || null,
    lines,
    subtotalBds,
    deliveryFeeBds: fulfilment === 'delivery' ? deliveryFeeBds : undefined,
    totalBds,
  };
  const message = buildOrderMessage(details);
  const whatsappNumber = await getWhatsAppNumber();

  return json({
    orderRef: ref,
    persisted,
    subtotalBds,
    deliveryFeeBds: fulfilment === 'delivery' ? deliveryFeeBds : undefined,
    totalBds,
    message,
    whatsappUrl: waMeUrl(whatsappNumber, message),
  });
};
