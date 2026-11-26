import { useEffect, useState } from 'react';
import { basket, basketSubtotalBds, useBasket, type BasketItem } from '../lib/basket';
import { formatBds } from '../lib/types';
import type { DeliveryArea } from '../lib/fulfilment';
import type { StoreSettings } from '../lib/settings';
import CheckoutSection from './CheckoutSection';

interface Props {
  deliveryAreas: DeliveryArea[];
  settings: StoreSettings;
}

interface RevalidatedLine {
  productId: string;
  variationId: string | null;
  ok: boolean;
  name?: string;
  variantLabel?: string | null;
  unitPriceBds?: number;
  maxQty?: number;
  image?: string | null;
}

/** Re-check prices/stock against the live catalogue; correct and warn. */
async function revalidateBasket(): Promise<string[]> {
  const current = basket.getItems();
  if (current.length === 0) return [];
  const res = await fetch('/api/revalidate', {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({
      items: current.map((i) => ({ productId: i.productId, variationId: i.variationId })),
    }),
  });
  if (!res.ok) throw new Error(`revalidate ${res.status}`);
  const data = (await res.json()) as { catalogue: string; lines: RevalidatedLine[] };
  if (data.catalogue === 'error' || data.catalogue === 'unconfigured') {
    throw new Error('catalogue unavailable');
  }

  const warnings: string[] = [];
  for (const line of data.lines) {
    const key = `${line.productId}:${line.variationId ?? 'base'}`;
    const item = basket.getItems().find((i) => i.key === key);
    if (!item) continue;
    if (!line.ok) {
      basket.remove(key);
      warnings.push(`“${item.name}” was removed — it is no longer available.`);
      continue;
    }
    const patch: Partial<BasketItem> = {
      name: line.name ?? item.name,
      variantLabel: line.variantLabel ?? item.variantLabel,
      image: line.image ?? item.image,
    };
    if (line.unitPriceBds != null && line.unitPriceBds !== item.unitPriceBds) {
      warnings.push(
        `Price of “${item.name}” changed from ${formatBds(item.unitPriceBds)} to ${formatBds(line.unitPriceBds)}.`,
      );
      patch.unitPriceBds = line.unitPriceBds;
    }
    if (line.maxQty != null) {
      if (line.maxQty === 0) {
        basket.remove(key);
        warnings.push(`“${item.name}” sold out and was removed from your basket.`);
        continue;
      }
      if (item.qty > line.maxQty) {
        warnings.push(`“${item.name}” quantity reduced to ${line.maxQty} — that's all we have in stock.`);
      }
      patch.maxQty = line.maxQty;
    }
    basket.update(key, patch);
  }
  return warnings;
}

export default function BasketApp({ deliveryAreas, settings }: Props) {
  const items = useBasket();
  const [warnings, setWarnings] = useState<string[]>([]);
  const [checkFailed, setCheckFailed] = useState(false);

  useEffect(() => {
    revalidateBasket()
      .then(setWarnings)
      .catch(() => setCheckFailed(true));
  }, []);

  if (items.length === 0) {
    return (
      <div className="text-center py-16 px-4">
        <div className="w-16 h-16 mx-auto rounded-full bg-charcoal-900 text-gold-400 flex items-center justify-center">
          <svg className="w-8 h-8" fill="none" stroke="currentColor" strokeWidth={2} viewBox="0 0 24 24">
            <path
              strokeLinecap="round"
              strokeLinejoin="round"
              d="M3 3h2l.4 2M7 13h10l4-8H5.4M7 13L5.4 5M7 13l-2.3 4.6a1 1 0 00.9 1.4H19M9 22a1 1 0 100-2 1 1 0 000 2zm8 0a1 1 0 100-2 1 1 0 000 2z"
            />
          </svg>
        </div>
        <h1 className="text-2xl font-bold mt-5">Your basket is empty</h1>
        <p className="text-neutral-600 mt-2">Browse the shop and add items to get started.</p>
        <a
          href="/shop"
          className="inline-block mt-6 rounded-full bg-charcoal-900 text-white font-semibold px-8 py-3 hover:bg-charcoal-700"
        >
          Browse Products
        </a>
      </div>
    );
  }

  const subtotal = basketSubtotalBds(items);

  return (
    <div className="max-w-3xl mx-auto px-4 py-6">
      <h1 className="text-2xl font-bold mb-1">Review Your Order</h1>
      <p className="text-sm text-neutral-500 mb-5">
        Check your items below. Prices and availability are confirmed when we reply on WhatsApp.
      </p>

      {checkFailed && (
        <div className="rounded-xl bg-amber-50 border border-amber-200 text-amber-800 text-sm px-4 py-3 mb-4">
          We couldn't verify the latest prices and stock just now — your basket is unchanged.
          Please review everything before sending your order.
        </div>
      )}
      {warnings.length > 0 && (
        <div className="rounded-xl bg-amber-50 border border-amber-200 text-amber-800 text-sm px-4 py-3 mb-4">
          <p className="font-semibold mb-1">Your basket was updated:</p>
          <ul className="list-disc pl-5 flex flex-col gap-0.5">
            {warnings.map((w, i) => (
              <li key={i}>{w}</li>
            ))}
          </ul>
        </div>
      )}

      <ul className="flex flex-col gap-3">
        {items.map((item) => (
          <li
            key={item.key}
            className="bg-white rounded-2xl shadow-sm p-3 flex gap-3 items-start"
          >
            {item.image ? (
              <img
                src={item.image}
                alt=""
                className="w-20 h-20 rounded-xl object-cover bg-charcoal-800 shrink-0"
              />
            ) : (
              <div className="w-20 h-20 rounded-xl bg-charcoal-800 shrink-0" />
            )}
            <div className="flex-1 min-w-0">
              <a href={`/product/${item.productId}`} className="font-semibold text-sm leading-snug hover:underline">
                {item.name}
              </a>
              {item.variantLabel && (
                <p className="text-xs text-neutral-500 mt-0.5">{item.variantLabel}</p>
              )}
              <p className="text-sm font-bold mt-1">{formatBds(item.unitPriceBds)}</p>

              <div className="flex items-center justify-between mt-2 flex-wrap gap-2">
                <div className="flex items-center rounded-full bg-charcoal-900 text-white overflow-hidden">
                  <button
                    type="button"
                    aria-label="Decrease quantity"
                    onClick={() => basket.setQty(item.key, item.qty - 1)}
                    className="w-10 h-9 flex items-center justify-center text-lg font-bold text-gold-400 hover:bg-charcoal-700 transition-colors"
                  >
                    −
                  </button>
                  <span className="w-7 text-center font-bold text-sm tabular-nums">{item.qty}</span>
                  <button
                    type="button"
                    aria-label="Increase quantity"
                    onClick={() => basket.setQty(item.key, item.qty + 1)}
                    disabled={item.qty >= item.maxQty}
                    className="w-10 h-9 flex items-center justify-center text-lg font-bold text-gold-400 hover:bg-charcoal-700 transition-colors disabled:opacity-30 disabled:cursor-not-allowed"
                  >
                    +
                  </button>
                </div>
                <div className="flex items-center gap-3">
                  <p className="font-bold text-sm">{formatBds(item.qty * item.unitPriceBds)}</p>
                  <button
                    type="button"
                    onClick={() => basket.remove(item.key)}
                    className="text-neutral-400 hover:text-red-600 p-1"
                    aria-label={`Remove ${item.name}`}
                  >
                    <svg className="w-5 h-5" fill="none" stroke="currentColor" strokeWidth={2} viewBox="0 0 24 24">
                      <path strokeLinecap="round" d="M19 7l-.9 12.1A2 2 0 0116.1 21H7.9a2 2 0 01-2-1.9L5 7m5 4v6m4-6v6M9 7V4a1 1 0 011-1h4a1 1 0 011 1v3M4 7h16" />
                    </svg>
                  </button>
                </div>
              </div>
              {item.qty >= item.maxQty && (
                <p className="text-xs text-amber-700 mt-1">Only {item.maxQty} available.</p>
              )}
            </div>
          </li>
        ))}
      </ul>

      <div className="bg-white rounded-2xl shadow-sm p-4 mt-5">
        <div className="flex justify-between font-bold text-lg">
          <span>Subtotal</span>
          <span>{formatBds(subtotal)}</span>
        </div>
        <p className="text-xs text-neutral-500 mt-1">
          Delivery fee (if applicable) is added at checkout.
        </p>
      </div>

      <CheckoutSection deliveryAreas={deliveryAreas} settings={settings} />

      <p className="text-center mt-4">
        <a href="/shop" className="text-sm font-semibold text-charcoal-900 hover:text-gold-600 underline underline-offset-4">
          ← Continue Shopping
        </a>
      </p>
    </div>
  );
}
