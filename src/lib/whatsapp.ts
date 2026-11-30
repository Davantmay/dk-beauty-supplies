import { formatBds } from './types';
import { BUSINESS_NAME } from './brand';

export { BUSINESS_NAME };

export interface OrderLine {
  productId: string;
  variationId?: string | null;
  name: string;
  variantLabel?: string | null;
  qty: number;
  unitPriceBds: number;
}

export interface OrderDetails {
  orderRef: string;
  /** Overrides BUSINESS_NAME in the message header/footer. */
  businessName?: string;
  customerName?: string;
  customerPhone?: string;
  notes?: string;
  fulfilment: 'collection' | 'delivery';
  deliveryArea?: string | null;
  preferred?: string | null;
  lines: OrderLine[];
  subtotalBds: number;
  /** null when delivery fee is "To Be Confirmed"; undefined for collection */
  deliveryFeeBds?: number | null;
  totalBds: number | null;
}

/** Deterministic WhatsApp order message — same inputs, same text. */
export function buildOrderMessage(o: OrderDetails): string {
  const biz = o.businessName?.trim() || BUSINESS_NAME;
  const lines: string[] = [
    `NEW ORDER — ${biz}`,
    `Order Ref: ${o.orderRef}`,
    `Status: Awaiting confirmation`,
    '',
  ];
  if (o.customerName) lines.push(`Customer: ${o.customerName}`);
  if (o.customerPhone) lines.push(`Phone: ${o.customerPhone}`);
  lines.push(
    `Fulfilment: ${
      o.fulfilment === 'delivery'
        ? `Local Delivery — ${o.deliveryArea ?? 'Area TBC'}`
        : 'Shop Collection'
    }`,
  );
  if (o.preferred) lines.push(`Preferred: ${o.preferred}`);
  if (o.notes) lines.push(`Notes: ${o.notes}`);

  lines.push('', 'ITEMS');
  o.lines.forEach((l, i) => {
    const variant = l.variantLabel ? ` (${l.variantLabel})` : '';
    lines.push(
      `${i + 1}. ${l.name}${variant} x${l.qty} @ ${formatBds(l.unitPriceBds)} — ${formatBds(l.qty * l.unitPriceBds)}`,
    );
  });

  lines.push('', `Subtotal: ${formatBds(o.subtotalBds)}`);
  if (o.fulfilment === 'delivery') {
    lines.push(
      `Delivery Fee: ${o.deliveryFeeBds == null ? 'To Be Confirmed' : formatBds(o.deliveryFeeBds)}`,
    );
  }
  lines.push(`Total: ${o.totalBds == null ? 'To Be Confirmed' : formatBds(o.totalBds)}`);
  lines.push('', `— This order is not confirmed until ${biz} replies on WhatsApp.`);
  return lines.join('\n');
}

/** Official wa.me click-to-chat URL. `number` = digits only, intl format. */
export function waMeUrl(number: string, message: string): string {
  return `https://wa.me/${number.replace(/\D/g, '')}?text=${encodeURIComponent(message)}`;
}
