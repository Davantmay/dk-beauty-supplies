import { useMemo, useState } from 'react';
import type { Product } from '../lib/types';
import { effectivePriceBds, formatBds, productThreshold, stockStatus } from '../lib/types';
import { basket } from '../lib/basket';

interface Props {
  product: Product;
}

const STOCK_LABEL = { in: 'In Stock', low: 'Low Stock', out: 'Sold Out' } as const;
const STOCK_CLS = {
  in: 'bg-emerald-100 text-emerald-800',
  low: 'bg-amber-100 text-amber-800',
  out: 'bg-neutral-200 text-neutral-500',
} as const;

export default function VariationPicker({ product }: Props) {
  const attrKeys = useMemo(() => {
    const keys: string[] = [];
    for (const v of product.variations) {
      for (const k of Object.keys(v.attributes)) {
        if (!keys.includes(k)) keys.push(k);
      }
    }
    return keys;
  }, [product.variations]);

  const optionsFor = (key: string, selected: Record<string, string>) => {
    const opts = new Set<string>();
    for (const v of product.variations) {
      const matchesOthers = attrKeys.every(
        (k) => k === key || selected[k] === undefined || v.attributes[k] === selected[k],
      );
      if (matchesOthers && v.attributes[key] !== undefined) opts.add(v.attributes[key]);
    }
    return [...opts];
  };

  const [selected, setSelected] = useState<Record<string, string>>({});
  const [qty, setQty] = useState(1);
  const [added, setAdded] = useState(false);

  const chosenVariation =
    attrKeys.length > 0 && attrKeys.every((k) => selected[k] !== undefined)
      ? product.variations.find((v) => attrKeys.every((k) => v.attributes[k] === selected[k]))
      : undefined;

  const basePrice = effectivePriceBds(product);
  const price = basePrice + (chosenVariation?.priceDeltaBds ?? 0);
  const maxQty = attrKeys.length === 0 ? product.stockQty : (chosenVariation?.stockQty ?? 0);
  const status = stockStatus(maxQty, productThreshold(product));
  const fullySelected = attrKeys.length === 0 || chosenVariation !== undefined;
  const canAdd = fullySelected && maxQty > 0;

  const variantLabel = attrKeys.length
    ? attrKeys.map((k) => `${k}: ${selected[k]}`).join(' • ')
    : undefined;

  function addToBasket() {
    if (!canAdd) return;
    basket.add(
      {
        productId: product.id,
        variationId: chosenVariation?.id,
        name: product.name,
        variantLabel,
        unitPriceBds: price,
        maxQty,
        image: product.images[0],
      },
      qty,
    );
    setAdded(true);
    setTimeout(() => setAdded(false), 1500);
  }

  return (
    <div className="flex flex-col gap-4">
      {attrKeys.map((key) => (
        <div key={key}>
          <p className="text-sm font-semibold mb-2">
            {key}
            {selected[key] && (
              <span className="font-normal text-neutral-500"> — {selected[key]}</span>
            )}
          </p>
          <div className="flex flex-wrap gap-2">
            {optionsFor(key, selected).map((opt) => {
              const active = selected[key] === opt;
              return (
                <button
                  key={opt}
                  type="button"
                  onClick={() => setSelected((s) => ({ ...s, [key]: active ? undefined : opt }))}
                  className={`rounded-full border px-4 py-1.5 text-sm font-medium transition-colors ${
                    active
                      ? 'bg-charcoal-900 text-white border-charcoal-900'
                      : 'bg-white text-neutral-800 border-neutral-300 hover:border-gold-500'
                  }`}
                >
                  {opt}
                </button>
              );
            })}
          </div>
        </div>
      ))}

      <div className="flex items-center gap-3 flex-wrap">
        <p className="text-2xl font-bold">
          {formatBds(price)}
          {product.salePriceBds != null && (
            <span className="ml-2 text-base font-normal text-neutral-400 line-through">
              {formatBds(product.priceBds)}
            </span>
          )}
        </p>
        {fullySelected ? (
          <span className={`rounded-full px-2.5 py-1 text-xs font-semibold ${STOCK_CLS[status]}`}>
            {STOCK_LABEL[status]}
            {status === 'low' ? ` (${maxQty} left)` : ''}
          </span>
        ) : (
          <span className="text-sm text-neutral-500">Select options to see availability</span>
        )}
      </div>

      <div className="flex items-center gap-3">
        <div className="flex items-center rounded-full border border-neutral-300">
          <button
            type="button"
            aria-label="Decrease quantity"
            onClick={() => setQty((n) => Math.max(1, n - 1))}
            className="w-10 h-10 flex items-center justify-center text-lg font-bold text-neutral-600 disabled:opacity-30"
            disabled={qty <= 1}
          >
            −
          </button>
          <span className="w-8 text-center font-semibold" aria-live="polite">
            {qty}
          </span>
          <button
            type="button"
            aria-label="Increase quantity"
            onClick={() => setQty((n) => Math.min(maxQty, n + 1))}
            className="w-10 h-10 flex items-center justify-center text-lg font-bold text-neutral-600 disabled:opacity-30"
            disabled={qty >= maxQty}
          >
            +
          </button>
        </div>
        <button
          type="button"
          disabled={!canAdd}
          onClick={addToBasket}
          className="flex-1 rounded-full bg-charcoal-900 text-white font-semibold px-6 py-3 hover:bg-charcoal-700 transition-colors disabled:opacity-40 disabled:cursor-not-allowed"
        >
          {added ? 'Added to Basket ✓' : 'Add to Basket'}
        </button>
      </div>
      {fullySelected && maxQty > 0 && qty >= maxQty && (
        <p className="text-xs text-amber-700">Only {maxQty} available.</p>
      )}
    </div>
  );
}
