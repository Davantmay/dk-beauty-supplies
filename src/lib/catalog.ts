import { sampleCategories, sampleProducts } from '../data/sample';
import { getSupabase } from './supabase';
import { effectivePriceBds, type Category, type Product, type ProductQuery } from './types';

/**
 * Catalogue data access.
 *
 * When PUBLIC_SUPABASE_URL / PUBLIC_SUPABASE_ANON_KEY are configured,
 * reads come from Supabase Postgres (live inventory). Otherwise the
 * clearly-labelled sample catalogue is used so the storefront works
 * before the database is connected.
 */

interface DbCategory {
  id: string;
  name: string;
  slug: string;
  sort_order: number;
  hidden: boolean;
}

interface DbProduct {
  id: string;
  name: string;
  brand: string | null;
  description: string | null;
  category_id: string;
  price_bds: number;
  sale_price_bds: number | null;
  stock_qty: number;
  featured: boolean;
  hidden: boolean;
  archived?: boolean;
  is_sample: boolean;
  low_stock_threshold?: number | null;
  created_at: string;
  product_images: { url: string; sort_order: number }[] | null;
  product_variations:
    | { id: string; attributes: Record<string, string>; stock_qty: number; price_delta_bds: number }[]
    | null;
}

function mapProduct(row: DbProduct): Product {
  return {
    id: row.id,
    name: row.name,
    brand: row.brand,
    description: row.description,
    categoryId: row.category_id,
    priceBds: Number(row.price_bds),
    salePriceBds: row.sale_price_bds == null ? null : Number(row.sale_price_bds),
    stockQty: row.stock_qty,
    featured: row.featured,
    hidden: row.hidden,
    archived: row.archived ?? false,
    isSample: row.is_sample,
    lowStockThreshold: row.low_stock_threshold ?? null,
    createdAt: row.created_at,
    images: (row.product_images ?? []).sort((a, b) => a.sort_order - b.sort_order).map((i) => i.url),
    variations: (row.product_variations ?? []).map((v) => ({
      id: v.id,
      attributes: v.attributes ?? {},
      stockQty: v.stock_qty,
      priceDeltaBds: Number(v.price_delta_bds ?? 0),
    })),
  };
}

export type CatalogStatus = 'sample' | 'live' | 'unconfigured' | 'error';

let lastError: string | null = null;

/** Last catalogue query error, if any. */
export function getCatalogError(): string | null {
  return lastError;
}

/**
 * Where catalogue data is coming from right now.
 *
 * - 'live'         — Supabase reachable
 * - 'error'        — Supabase configured but the query failed
 * - 'sample'       — no Supabase env vars, and sample data is allowed
 *                    (never on a deployed Netlify production context,
 *                    unless PUBLIC_SAMPLE_CATALOGUE=1 is set explicitly)
 * - 'unconfigured' — no Supabase env vars on production: the storefront
 *                    must show a setup notice, never fake products
 */
export function catalogStatus(): CatalogStatus {
  if (lastError) return 'error';
  if (getSupabase()) return 'live';
  const context =
    (import.meta.env.CONTEXT as string | undefined) ??
    (typeof process !== 'undefined' ? process.env.CONTEXT : undefined);
  const deployedProd = context === 'production';
  const samplesAllowed = !deployedProd || import.meta.env.PUBLIC_SAMPLE_CATALOGUE === '1';
  return samplesAllowed ? 'sample' : 'unconfigured';
}

export function usingSampleData(): boolean {
  return catalogStatus() === 'sample';
}

export async function getCategories(): Promise<Category[]> {
  const supabase = getSupabase();
  if (!supabase) {
    if (!usingSampleData()) return [];
    return sampleCategories.filter((c) => !c.hidden).sort((a, b) => a.sortOrder - b.sortOrder);
  }
  const { data, error } = await supabase
    .from('categories')
    .select('*')
    .eq('hidden', false)
    .order('sort_order');
  if (error) {
    lastError = error.message;
    return [];
  }
  lastError = null;
  if (!data) return [];
  return (data as DbCategory[]).map((c) => ({
    id: c.id,
    name: c.name,
    slug: c.slug,
    sortOrder: c.sort_order,
    hidden: c.hidden,
  }));
}

const PRODUCT_SELECT = '*,product_images(url,sort_order),product_variations(id,attributes,stock_qty,price_delta_bds)';

export async function getProducts(query: ProductQuery = {}): Promise<Product[]> {
  const supabase = getSupabase();
  if (!supabase) {
    return usingSampleData() ? filterProducts(sampleProducts, query) : [];
  }
  let req = supabase
    .from('products')
    .select(`${PRODUCT_SELECT},categories!inner(slug)`)
    .eq('hidden', false)
    .eq('archived', false);
  if (query.categorySlug) req = req.eq('categories.slug', query.categorySlug);
  if (query.featuredOnly) req = req.eq('featured', true);
  const { data, error } = await req;
  if (error) {
    lastError = error.message;
    return [];
  }
  lastError = null;
  if (!data) return [];
  const products = (data as DbProduct[]).map(mapProduct);
  // Search/sort applied client-side: text search needs ilike on multiple
  // columns and effective-price sorting needs computed fields.
  return filterProducts(products, { ...query, categorySlug: undefined });
}

export async function getProduct(id: string): Promise<Product | null> {
  const supabase = getSupabase();
  if (!supabase) {
    return usingSampleData() ? (sampleProducts.find((p) => p.id === id) ?? null) : null;
  }
  const { data, error } = await supabase
    .from('products')
    .select(PRODUCT_SELECT)
    .eq('id', id)
    .eq('hidden', false)
    .eq('archived', false)
    .single();
  if (error) {
    // PGRST116 = no rows: a genuine 404, not a catalogue failure.
    if (error.code !== 'PGRST116') lastError = error.message;
    else lastError = null;
    return null;
  }
  lastError = null;
  if (!data) return null;
  return mapProduct(data as DbProduct);
}

function filterProducts(products: Product[], query: ProductQuery): Product[] {
  let out = products.filter((p) => !p.hidden && !p.archived);
  if (query.categorySlug) {
    const cat = sampleCategories.find((c) => c.slug === query.categorySlug);
    // For Supabase rows the slug filter already ran server-side; for the
    // sample set we match by category id. When connected, callers pass the
    // slug through to the query instead of re-filtering here.
    if (cat) out = out.filter((p) => p.categoryId === cat.id);
  }
  if (query.q) {
    const q = query.q.trim().toLowerCase();
    out = out.filter((p) =>
      [p.name, p.brand, p.description].some((f) => f?.toLowerCase().includes(q)),
    );
  }
  if (query.featuredOnly) out = out.filter((p) => p.featured);
  switch (query.sort) {
    case 'name-asc':
      out.sort((a, b) => a.name.localeCompare(b.name));
      break;
    case 'name-desc':
      out.sort((a, b) => b.name.localeCompare(a.name));
      break;
    case 'price-asc':
      out.sort((a, b) => effectivePriceBds(a) - effectivePriceBds(b));
      break;
    case 'price-desc':
      out.sort((a, b) => effectivePriceBds(b) - effectivePriceBds(a));
      break;
    case 'newest':
    default:
      out.sort((a, b) => b.createdAt.localeCompare(a.createdAt));
  }
  if (query.limit) out = out.slice(0, query.limit);
  return out;
}
