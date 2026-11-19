import { useState } from 'react';
import { basket } from '../lib/basket';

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

/** Compact "Add to Basket" for product cards (no variations). */
export default function AddToBasketButton(props: Props) {
  const [added, setAdded] = useState(false);
  const soldOut = props.maxQty <= 0;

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
