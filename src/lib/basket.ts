import { useSyncExternalStore } from 'react';

/**
 * Client-side shopping basket persisted in localStorage.
 *
 * Line items snapshot the product name, variation and price at the time
 * they are added. Stock availability is revalidated server-side before
 * checkout (M4) — prices/availability may change between visits.
 */

export interface BasketItem {
  /** Unique line key: `${productId}:${variationId ?? 'base'}` */
  key: string;
  productId: string;
  variationId?: string;
  name: string;
  /** e.g. "Colour: 1B • Length: 24\"" */
  variantLabel?: string;
  unitPriceBds: number;
  qty: number;
  /** Stock known at add time — hard cap for qty. */
  maxQty: number;
  image?: string;
}

const STORAGE_KEY = 'plbasket_v1';
const EVENT = 'plbasket:change';

function readItems(): BasketItem[] {
  if (typeof localStorage === 'undefined') return [];
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed?.items) ? parsed.items : [];
  } catch {
    return [];
  }
}

function writeItems(items: BasketItem[]) {
  localStorage.setItem(STORAGE_KEY, JSON.stringify({ version: 1, items }));
  window.dispatchEvent(new Event(EVENT));
}

export const basket = {
  getItems: readItems,

  add(item: Omit<BasketItem, 'key' | 'qty'>, qty = 1) {
    const key = `${item.productId}:${item.variationId ?? 'base'}`;
    const items = readItems();
    const existing = items.find((i) => i.key === key);
    if (existing) {
      existing.qty = Math.min(existing.qty + qty, existing.maxQty);
    } else {
      items.push({ ...item, key, qty: Math.min(qty, item.maxQty) });
    }
    writeItems(items);
  },

  setQty(key: string, qty: number) {
    const items = readItems();
    const item = items.find((i) => i.key === key);
    if (!item) return;
    if (qty <= 0) {
      writeItems(items.filter((i) => i.key !== key));
      return;
    }
    item.qty = Math.min(qty, item.maxQty);
    writeItems(items);
  },

  /** Overwrite a line with current catalogue data (price, stock, image). */
  update(key: string, patch: Partial<Omit<BasketItem, 'key'>>) {
    const items = readItems();
    const item = items.find((i) => i.key === key);
    if (!item) return;
    Object.assign(item, patch);
    item.qty = Math.min(item.qty, item.maxQty);
    writeItems(items);
  },

  remove(key: string) {
    writeItems(readItems().filter((i) => i.key !== key));
  },

  clear() {
    writeItems([]);
  },
};

export function basketCount(items: BasketItem[]): number {
  return items.reduce((n, i) => n + i.qty, 0);
}

export function basketSubtotalBds(items: BasketItem[]): number {
  return items.reduce((n, i) => n + i.qty * i.unitPriceBds, 0);
}

// --- React binding -------------------------------------------------

const EMPTY: BasketItem[] = [];
let cached: BasketItem[] | null = null;

function subscribe(cb: () => void) {
  const handler = () => {
    cached = null; // invalidate so React reads fresh items
    cb();
  };
  window.addEventListener(EVENT, handler);
  window.addEventListener('storage', handler); // cross-tab updates
  return () => {
    window.removeEventListener(EVENT, handler);
    window.removeEventListener('storage', handler);
  };
}

function getSnapshot(): BasketItem[] {
  if (cached === null) cached = readItems();
  return cached;
}

export function useBasket(): BasketItem[] {
  return useSyncExternalStore(subscribe, getSnapshot, () => EMPTY);
}
