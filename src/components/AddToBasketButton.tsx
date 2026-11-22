import { useState } from 'react';
import { basket, useBasket } from '../lib/basket';

interface Props {
  productId: string;
  variationId?: string;
  name: string;
  variantLabel?: string;
  unitPriceBds: number;
  maxQty: number;
  image?: string;
  className?: string;
}

/**
 * Product-card basket control. Shows "Add to Basket" until the item is
 * in the basket, then becomes a − / qty / + stepper (mockup style).
 * Stock cap is revalidated server-side at checkout.
 */
export default function AddToBasketButton(props: Props) {
  const [added, setAdded] = useState(false);
  const items = useBasket();
  const key = `${props.productId}:${props.variationId ?? 'base'}`;
  const line = items.find((i) => i.key === key);
  const soldOut = props.maxQty <= 0;
  const max = Math.min(props.maxQty, line?.maxQty ?? props.maxQty);

  if (line) {
    return (
      <div className="mt-2 flex items-center justify-between rounded-full bg-charcoal-900 text-white overflow-hidden">
        <button
          type="button"
          aria-label={`Remove one ${props.name}`}
          onClick={() => basket.setQty(key, line.qty - 1)}
          className="w-10 h-9 flex items-center justify-center text-lg font-bold text-gold-400 hover:bg-charcoal-700 transition-colors"
        >
          −
        </button>
        <span className="text-sm font-bold tabular-nums" aria-label={`${line.qty} in basket`}>
          {line.qty}
        </span>
        <button
          type="button"
          aria-label={`Add one more ${props.name}`}
          disabled={line.qty >= max}
          onClick={() => basket.setQty(key, line.qty + 1)}
          className="w-10 h-9 flex items-center justify-center text-lg font-bold text-gold-400 hover:bg-charcoal-700 transition-colors disabled:opacity-30 disabled:cursor-not-allowed"
        >
          +
        </button>
      </div>
    );
  }

  return (
    <button
      type="button"
      disabled={soldOut}
      onClick={() => {
        if (soldOut) return;
        basket.add(
          {
            productId: props.productId,
            variationId: props.variationId,
            name: props.name,
            variantLabel: props.variantLabel,
            unitPriceBds: props.unitPriceBds,
            maxQty: props.maxQty,
            image: props.image,
          },
          1,
        );
        setAdded(true);
        setTimeout(() => setAdded(false), 1500);
      }}
      className={
        props.className ??
        'mt-2 w-full rounded-full bg-charcoal-900 text-white text-sm font-semibold py-2 hover:bg-charcoal-700 transition-colors disabled:opacity-40 disabled:cursor-not-allowed'
      }
    >
      {soldOut ? 'Sold Out' : added ? 'Added ✓' : 'Add to Basket'}
    </button>
  );
}
