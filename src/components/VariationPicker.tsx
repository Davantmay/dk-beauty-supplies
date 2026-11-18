import { useMemo, useState } from 'react';
import type { Product } from '../lib/types';
import { effectivePriceBds, formatBds, stockStatus } from '../lib/types';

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
  // Distinct attribute keys in their original order (e.g. Colour, Length)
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

  const chosenVariation =
    attrKeys.length > 0 && attrKeys.every((k) => selected[k] !== undefined)
      ? product.variations.find((v) => attrKeys.every((k) => v.attributes[k] === selected[k]))
      : undefined;

  const basePrice = effectivePriceBds(product);
  const price = basePrice + (chosenVariation?.priceDeltaBds ?? 0);
  const qty =
    attrKeys.length === 0
      ? product.stockQty
      : (chosenVariation?.stockQty ?? 0);
  const status = stockStatus(qty);
  const fullySelected = attrKeys.length === 0 || chosenVariation !== undefined;

  return (
    <div className="flex flex-col gap-4">
      {attrKeys.map((key) => (
        <div key={key}>
          <p className="text-sm font-semibold mb-2">
            {key}
            {selected[key] && <span className="font-normal text-neutral-500"> — {selected[key]}</span>}
          </p>
          <div className="flex flex-wrap gap-2">
            {optionsFor(key, selected).map((opt) => {
              const active = selected[key] === opt;
              return (
                <button
                  key={opt}
                  type="button"
                  onClick={() =>
                    setSelected((s) => ({ ...s, [key]: active ? undefined : opt }))
                  }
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
            {status === 'low' ? ` (${qty} left)` : ''}
          </span>
        ) : (
          <span className="text-sm text-neutral-500">Select options to see availability</span>
        )}
      </div>

      <div>
        <button
          type="button"
          disabled
          title="Basket checkout arrives in the next update (M3)"
          className="w-full sm:w-auto rounded-full bg-charcoal-900 text-white font-semibold px-8 py-3 disabled:opacity-40 disabled:cursor-not-allowed"
        >
          Add to Basket
        </button>
        <p className="text-xs text-neutral-500 mt-2">
          Online ordering is being set up — basket checkout will be enabled in the next update.
        </p>
      </div>
    </div>
  );
}
