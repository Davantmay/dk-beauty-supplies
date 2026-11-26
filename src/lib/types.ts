export interface Category {
  id: string;
  name: string;
  slug: string;
  sortOrder: number;
  hidden: boolean;
}

export interface ProductVariation {
  id: string;
  /** e.g. { "Colour": "1B", "Length": "24\"" } */
  attributes: Record<string, string>;
  stockQty: number;
  /** Added to the product base price when this variation is selected. */
  priceDeltaBds: number;
}

export interface Product {
  id: string;
  name: string;
  brand: string | null;
  description: string | null;
  categoryId: string;
  priceBds: number;
  salePriceBds: number | null;
  /** Base stock when the product has no variations. */
  stockQty: number;
  featured: boolean;
  hidden: boolean;
  /** Retired products — kept for order history, hidden everywhere public. */
  archived: boolean;
  /** Sample catalogue data used before real inventory is loaded. */
  isSample: boolean;
  /** Per-product low-stock threshold; null = store default. */
  lowStockThreshold: number | null;
  /** Admin-only cost price — never exposed publicly. */
  costBds?: number | null;
  createdAt: string;
  images: string[];
  variations: ProductVariation[];
}

export type StockStatus = 'in' | 'low' | 'out';

export const LOW_STOCK_THRESHOLD = 3;

export function stockStatus(qty: number, threshold = LOW_STOCK_THRESHOLD): StockStatus {
  if (qty <= 0) return 'out';
  if (qty <= threshold) return 'low';
  return 'in';
}

export function productThreshold(p: { lowStockThreshold: number | null }): number {
  return p.lowStockThreshold ?? LOW_STOCK_THRESHOLD;
}

export function effectivePriceBds(p: { priceBds: number; salePriceBds: number | null }): number {
  return p.salePriceBds ?? p.priceBds;
}

export function productStockQty(p: Product): number {
  if (p.variations.length > 0) {
    return p.variations.reduce((sum, v) => sum + v.stockQty, 0);
  }
  return p.stockQty;
}

export function formatBds(amount: number): string {
  return `BDS $${amount.toFixed(2)}`;
}

export type ProductSort = 'name-asc' | 'name-desc' | 'price-asc' | 'price-desc' | 'newest';

export interface ProductQuery {
  q?: string;
  categorySlug?: string;
  sort?: ProductSort;
  featuredOnly?: boolean;
  limit?: number;
}
