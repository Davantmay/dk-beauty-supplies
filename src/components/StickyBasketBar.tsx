import { basketCount, basketSubtotalBds, useBasket } from '../lib/basket';
import { formatBds } from '../lib/types';

/** Fixed bottom bar on mobile — item count + subtotal + link to review. */
export default function StickyBasketBar() {
  const items = useBasket();
  const count = basketCount(items);
  // Hidden on the basket page itself — the bar only exists to reach it.
  if (count === 0 || window.location.pathname === '/basket') return null;
  const subtotal = basketSubtotalBds(items);

  return (
    <a
      href="/basket"
      className="md:hidden fixed bottom-3 inset-x-3 z-50 rounded-2xl bg-charcoal-900 text-white flex items-center justify-between gap-3 pl-4 pr-2 py-2 border border-charcoal-700 shadow-[0_8px_24px_rgba(0,0,0,0.45)]"
      aria-label={`Review your basket — ${count} item${count === 1 ? '' : 's'}, ${formatBds(subtotal)}`}
    >
      <span className="flex items-center gap-2.5 min-w-0">
        <span className="relative shrink-0">
          <svg className="w-6 h-6 text-gold-400" fill="none" stroke="currentColor" strokeWidth={2} viewBox="0 0 24 24">
            <path
              strokeLinecap="round"
              strokeLinejoin="round"
              d="M3 3h2l.4 2M7 13h10l4-8H5.4M7 13L5.4 5M7 13l-2.3 4.6a1 1 0 00.9 1.4H19M9 22a1 1 0 100-2 1 1 0 000 2zm8 0a1 1 0 100-2 1 1 0 000 2z"
            />
          </svg>
          <span className="absolute -top-1.5 -right-1.5 min-w-4 h-4 px-0.5 rounded-full bg-gold-400 text-charcoal-900 text-[10px] font-bold flex items-center justify-center">
            {count}
          </span>
        </span>
        <span className="leading-tight">
          <span className="block text-[11px] text-neutral-400">Your basket</span>
          <span className="block text-sm font-bold">{formatBds(subtotal)}</span>
        </span>
      </span>
      <span className="shrink-0 rounded-full bg-whatsapp-500 text-charcoal-950 text-sm font-bold px-4 py-2.5 flex items-center gap-1.5">
        Review Order
        <svg className="w-4 h-4" fill="none" stroke="currentColor" strokeWidth={2.5} viewBox="0 0 24 24">
          <path strokeLinecap="round" strokeLinejoin="round" d="M9 5l7 7-7 7" />
        </svg>
      </span>
    </a>
  );
}
