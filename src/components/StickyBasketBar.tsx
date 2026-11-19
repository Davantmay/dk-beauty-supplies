import { basketCount, basketSubtotalBds, useBasket } from '../lib/basket';
import { formatBds } from '../lib/types';

/** Fixed bottom bar on mobile — item count + subtotal + link to review. */
export default function StickyBasketBar() {
  const items = useBasket();
  const count = basketCount(items);
  if (count === 0) return null;
  const subtotal = basketSubtotalBds(items);

  return (
    <a
      href="/basket"
      className="md:hidden fixed bottom-0 inset-x-0 z-50 bg-charcoal-900 text-white flex items-center justify-between px-5 py-3.5 shadow-[0_-4px_16px_rgba(0,0,0,0.3)]"
      style={{ paddingBottom: 'max(0.875rem, env(safe-area-inset-bottom))' }}
    >
      <span className="flex items-center gap-2 font-semibold">
        <svg className="w-5 h-5 text-gold-400" fill="none" stroke="currentColor" strokeWidth={2} viewBox="0 0 24 24">
          <path
            strokeLinecap="round"
            strokeLinejoin="round"
            d="M3 3h2l.4 2M7 13h10l4-8H5.4M7 13L5.4 5M7 13l-2.3 4.6a1 1 0 00.9 1.4H19M9 22a1 1 0 100-2 1 1 0 000 2zm8 0a1 1 0 100-2 1 1 0 000 2z"
          />
        </svg>
        {count} item{count === 1 ? '' : 's'} · {formatBds(subtotal)}
      </span>
      <span className="rounded-full bg-gold-400 text-charcoal-900 text-sm font-bold px-5 py-2">
        Review Order
      </span>
    </a>
  );
}
