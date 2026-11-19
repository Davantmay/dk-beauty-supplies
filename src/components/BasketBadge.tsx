import { basketCount, useBasket } from '../lib/basket';

export default function BasketBadge() {
  const items = useBasket();
  const count = basketCount(items);
  return (
    <a
      href="/basket"
      className="ml-auto w-10 h-10 rounded-full bg-charcoal-700 hover:bg-charcoal-600 flex items-center justify-center relative"
      aria-label={`Shopping basket, ${count} item${count === 1 ? '' : 's'}`}
    >
      <svg className="w-5 h-5" fill="none" stroke="currentColor" strokeWidth={2} viewBox="0 0 24 24">
        <path
          strokeLinecap="round"
          strokeLinejoin="round"
          d="M3 3h2l.4 2M7 13h10l4-8H5.4M7 13L5.4 5M7 13l-2.3 4.6a1 1 0 00.9 1.4H19M9 22a1 1 0 100-2 1 1 0 000 2zm8 0a1 1 0 100-2 1 1 0 000 2z"
        />
      </svg>
      {count > 0 && (
        <span className="absolute -top-1 -right-1 min-w-5 h-5 px-1 rounded-full bg-gold-400 text-charcoal-900 text-xs font-bold flex items-center justify-center">
          {count}
        </span>
      )}
    </a>
  );
}
