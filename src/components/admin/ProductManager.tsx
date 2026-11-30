import { useCallback, useEffect, useRef, useState } from 'react';
import { formatBds } from '../../lib/types';

const LOW = 3;
const INPUT =
  'w-full rounded-lg border border-neutral-300 bg-white px-3 py-2 text-sm text-neutral-900 outline-none focus:border-gold-500';
const LABEL = 'block text-xs font-semibold uppercase tracking-wide text-neutral-500 mb-1';

interface DbVariation {
  id: string;
  attributes: Record<string, string>;
  stock_qty: number;
  price_delta_bds: number;
}
interface DbImage {
  id: string;
  url: string;
  sort_order: number;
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
  archived: boolean;
  is_sample: boolean;
  low_stock_threshold: number | null;
  product_images: DbImage[];
  product_variations: DbVariation[];
  product_costs: { cost_bds: number }[] | null;
}
interface DbCategory {
  id: string;
  name: string;
  hidden: boolean;
}

const EMPTY_FORM = {
  name: '',
  brand: '',
  description: '',
  category_id: '',
  price_bds: '',
  sale_price_bds: '',
  cost_bds: '',
  stock_qty: '0',
  featured: false,
  hidden: false,
  archived: false,
  is_sample: false,
  low_stock_threshold: '',
};

async function compressImage(file: File): Promise<File> {
  if (!file.type.startsWith('image/')) return file;
  try {
    const bitmap = await createImageBitmap(file);
    const MAX = 1400;
    const scale = Math.min(1, MAX / Math.max(bitmap.width, bitmap.height));
    if (scale === 1 && file.size < 500 * 1024) return file;
    const canvas = document.createElement('canvas');
    canvas.width = Math.round(bitmap.width * scale);
    canvas.height = Math.round(bitmap.height * scale);
    canvas.getContext('2d')!.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
    const type = file.type === 'image/png' ? 'image/png' : 'image/jpeg';
    const blob = await new Promise<Blob | null>((r) => canvas.toBlob(r, type, 0.85));
    if (!blob) return file;
    return new File([blob], file.name.replace(/\.\w+$/, type === 'image/png' ? '.png' : '.jpg'), {
      type,
    });
  } catch {
    return file;
  }
}

function stockBadge(qty: number, threshold: number) {
  if (qty <= 0) return <span className="rounded-full px-2 py-0.5 text-[10px] font-bold bg-red-50 text-red-600">Out</span>;
  if (qty <= threshold) return <span className="rounded-full px-2 py-0.5 text-[10px] font-bold bg-gold-400/15 text-neutral-900">Low</span>;
  return <span className="rounded-full px-2 py-0.5 text-[10px] font-bold bg-whatsapp-500/10 text-whatsapp-600">In stock</span>;
}

export default function ProductManager() {
  const [products, setProducts] = useState<DbProduct[] | null>(null);
  const [categories, setCategories] = useState<DbCategory[]>([]);
  const [query, setQuery] = useState('');
  const [editing, setEditing] = useState<string | 'new' | null>(null);
  const [error, setError] = useState('');

  const reload = useCallback(async () => {
    const [p, c] = await Promise.all([
      fetch('/api/admin/products').then((r) => (r.ok ? r.json() : Promise.reject())),
      fetch('/api/admin/categories').then((r) => (r.ok ? r.json() : Promise.reject())),
    ]);
    setProducts(p);
    setCategories(c);
  }, []);

  useEffect(() => {
    reload().catch(() => setError('Could not load products. Check your admin session.'));
  }, [reload]);

  if (error)
    return <p className="rounded-xl border border-red-200 bg-red-50 p-4 text-sm text-red-600">{error}</p>;
  if (!products) return <p className="text-sm text-neutral-500">Loading products…</p>;

  if (editing !== null) {
    const prod = editing === 'new' ? null : products.find((p) => p.id === editing) ?? null;
    return (
      <ProductForm
        product={prod}
        categories={categories}
        onDone={async () => {
          setEditing(null);
          await reload();
        }}
        onCancel={() => setEditing(null)}
      />
    );
  }

  const q = query.trim().toLowerCase();
  const list = q
    ? products.filter(
        (p) =>
          p.name.toLowerCase().includes(q) ||
          (p.brand ?? '').toLowerCase().includes(q),
      )
    : products;

  return (
    <div className="space-y-4">
      <div className="flex flex-col gap-3 sm:flex-row">
        <input
          className={INPUT}
          placeholder="Search products…"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
        />
        <a href="/admin/categories" className="rounded-full border border-charcoal-900/20 bg-white text-charcoal-900 font-semibold px-4 py-2 text-sm hover:bg-neutral-100 shrink-0 text-center">Categories</a>
        <button className="rounded-full bg-charcoal-900 text-white font-semibold px-4 py-2 text-sm hover:bg-charcoal-700 shrink-0" onClick={() => setEditing('new')}>
          + Add product
        </button>
      </div>

      {list.length === 0 && <p className="text-sm text-neutral-500">No products found.</p>}
      <ul className="space-y-3">
        {list.map((p) => {
          const imgs = [...p.product_images].sort((a, b) => a.sort_order - b.sort_order);
          return (
            <li key={p.id} className="bg-white rounded-2xl shadow-sm p-4 flex items-center gap-3">
              {imgs[0] ? (
                <img src={imgs[0].url} alt="" className="h-14 w-14 rounded-lg object-cover" loading="lazy" />
              ) : (
                <div className="flex h-14 w-14 items-center justify-center rounded-lg bg-neutral-100 text-xs text-neutral-400">No photo</div>
              )}
              <div className="min-w-0 flex-1">
                <p className="truncate font-semibold text-neutral-900">{p.name}</p>
                <p className="text-sm text-neutral-500">
                  {formatBds(Number(p.sale_price_bds ?? p.price_bds))}
                  {p.sale_price_bds != null && (
                    <s className="ml-1 text-neutral-400">{formatBds(Number(p.price_bds))}</s>
                  )}
                  {' · '}
                  {p.product_variations.length > 0
                    ? `${p.product_variations.length} variation(s)`
                    : `stock ${p.stock_qty}`}
                </p>
                <div className="mt-1 flex flex-wrap gap-1">
                  {stockBadge(p.stock_qty, p.low_stock_threshold ?? LOW)}
                  {p.featured && <span className="rounded-full px-2 py-0.5 text-[10px] font-bold bg-gold-400/15 text-neutral-900">Featured</span>}
                  {p.hidden && <span className="rounded-full px-2 py-0.5 text-[10px] font-bold bg-neutral-100 text-neutral-500">Inactive</span>}
                  {p.archived && <span className="rounded-full px-2 py-0.5 text-[10px] font-bold bg-neutral-100 text-neutral-400">Archived</span>}
                  {p.is_sample && <span className="rounded-full px-2 py-0.5 text-[10px] font-bold bg-amber-100 text-amber-700">Sample</span>}
                </div>
              </div>
              <button className="rounded-full border border-charcoal-900/20 bg-white text-charcoal-900 font-semibold px-4 py-2 text-sm hover:bg-neutral-100 shrink-0" onClick={() => setEditing(p.id)}>
                Edit
              </button>
            </li>
          );
        })}
      </ul>
    </div>
  );
}

function ProductForm({
  product,
  categories,
  onDone,
  onCancel,
}: {
  product: DbProduct | null;
  categories: DbCategory[];
  onDone: () => Promise<void>;
  onCancel: () => void;
}) {
  const [form, setForm] = useState(() =>
    product
      ? {
          name: product.name,
          brand: product.brand ?? '',
          description: product.description ?? '',
          category_id: product.category_id,
          price_bds: String(product.price_bds),
          sale_price_bds: product.sale_price_bds == null ? '' : String(product.sale_price_bds),
          cost_bds:
            product.product_costs?.[0]?.cost_bds == null
              ? ''
              : String(product.product_costs[0].cost_bds),
          stock_qty: String(product.stock_qty),
          featured: product.featured,
          hidden: product.hidden,
          archived: product.archived,
          is_sample: product.is_sample,
          low_stock_threshold:
            product.low_stock_threshold == null ? '' : String(product.low_stock_threshold),
        }
      : EMPTY_FORM,
  );
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState('');
  const [orderUsage, setOrderUsage] = useState<number | null>(null);

  const set = (k: string, v: string | boolean) => setForm((f) => ({ ...f, [k]: v }));

  async function onTypeChange(sample: boolean) {
    set('is_sample', sample);
    setOrderUsage(null);
    if (!sample && product?.is_sample) {
      const res = await fetch(`/api/admin/products/${product.id}/orders`);
      const d = await res.json().catch(() => null);
      if (typeof d?.orders === 'number') setOrderUsage(d.orders);
    }
  }

  async function save(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    setMsg('');
    const payload = {
      ...form,
      price_bds: Number(form.price_bds),
      sale_price_bds: form.sale_price_bds === '' ? null : Number(form.sale_price_bds),
      cost_bds: form.cost_bds === '' ? null : Number(form.cost_bds),
      stock_qty: Number(form.stock_qty),
      is_sample: form.is_sample,
      low_stock_threshold: form.low_stock_threshold === '' ? null : Number(form.low_stock_threshold),
    };
    const res = product
      ? await fetch(`/api/admin/products/${product.id}`, {
          method: 'PATCH',
          headers: { 'content-type': 'application/json' },
          body: JSON.stringify(payload),
        })
      : await fetch('/api/admin/products', {
          method: 'POST',
          headers: { 'content-type': 'application/json' },
          body: JSON.stringify(payload),
        });
    setBusy(false);
    if (!res.ok) {
      const d = await res.json().catch(() => null);
      setMsg(d?.error ?? 'Save failed.');
      return;
    }
    await onDone();
  }

  return (
    <div className="space-y-6">
      <button className="text-sm font-semibold text-gold-500" onClick={onCancel}>
        ← Back to products
      </button>
      <h2 className="text-xl font-bold text-neutral-900">
        {product ? `Edit: ${product.name}` : 'New product'}
      </h2>

      <form onSubmit={save} className="bg-white rounded-2xl shadow-sm p-4 space-y-4">
        <div>
          <label className={LABEL} htmlFor="pf-name">Name *</label>
          <input id="pf-name" className={INPUT} required value={form.name} onChange={(e) => set('name', e.target.value)} />
        </div>
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
          <div>
            <label className={LABEL} htmlFor="pf-brand">Brand</label>
            <input id="pf-brand" className={INPUT} value={form.brand} onChange={(e) => set('brand', e.target.value)} />
          </div>
          <div>
            <label className={LABEL} htmlFor="pf-cat">Category *</label>
            <select id="pf-cat" className={INPUT} required value={form.category_id} onChange={(e) => set('category_id', e.target.value)}>
              <option value="">Choose…</option>
              {categories.map((c) => (
                <option key={c.id} value={c.id}>{c.name}{c.hidden ? ' (inactive)' : ''}</option>
              ))}
            </select>
          </div>
        </div>
        <div>
          <label className={LABEL} htmlFor="pf-desc">Description</label>
          <textarea id="pf-desc" className={INPUT} rows={3} value={form.description} onChange={(e) => set('description', e.target.value)} />
        </div>
        <div className="grid grid-cols-2 gap-4 sm:grid-cols-4">
          <div>
            <label className={LABEL} htmlFor="pf-price">Price BDS$ *</label>
            <input id="pf-price" className={INPUT} required type="number" min="0" step="0.01" value={form.price_bds} onChange={(e) => set('price_bds', e.target.value)} />
          </div>
          <div>
            <label className={LABEL} htmlFor="pf-sale">Sale price</label>
            <input id="pf-sale" className={INPUT} type="number" min="0" step="0.01" value={form.sale_price_bds} onChange={(e) => set('sale_price_bds', e.target.value)} />
            {form.sale_price_bds !== '' && Number(form.sale_price_bds) >= Number(form.price_bds || 0) && (
              <p className="mt-1 text-xs text-red-600">Sale price must be lower than the regular price.</p>
            )}
          </div>
          <div>
            <label className={LABEL} htmlFor="pf-cost">Cost BDS$</label>
            <input id="pf-cost" className={INPUT} type="number" min="0" step="0.01" value={form.cost_bds} onChange={(e) => set('cost_bds', e.target.value)} />
          </div>
          <div>
            <label className={LABEL} htmlFor="pf-thr">Low-stock alert</label>
            <input id="pf-thr" className={INPUT} type="number" min="0" placeholder={`Default ${LOW}`} value={form.low_stock_threshold} onChange={(e) => set('low_stock_threshold', e.target.value)} />
          </div>
        </div>
        {(!product || product.product_variations.length === 0) && (
          <div>
            <label className={LABEL} htmlFor="pf-stock">Stock quantity</label>
            <input id="pf-stock" className={INPUT} type="number" min="0" value={form.stock_qty} onChange={(e) => set('stock_qty', e.target.value)} />
            <p className="mt-1 text-xs text-neutral-500">Products with variations use per-variation stock — manage it in Inventory.</p>
          </div>
        )}
        {product && (
          <div>
            <label className={LABEL} htmlFor="pf-type">Product type</label>
            <select
              id="pf-type"
              className={INPUT}
              value={form.is_sample ? 'sample' : 'real'}
              onChange={(e) => onTypeChange(e.target.value === 'sample')}
            >
              <option value="real">Real product — shown to customers</option>
              <option value="sample">Sample product — placeholder data</option>
            </select>
            {form.is_sample && (
              <p className="mt-1 text-xs text-neutral-500">
                Sample products show a SAMPLE badge and placeholder notice on the storefront.
              </p>
            )}
            {!form.is_sample && orderUsage !== null && orderUsage > 0 && (
              <p className="mt-1 text-xs text-amber-700">
                This sample product appears in {orderUsage} order(s). Order history is preserved —
                saved snapshots keep the name and price at the time each order was placed.
              </p>
            )}
          </div>
        )}
        <div className="flex flex-wrap gap-4 text-sm">
          <label className="flex items-center gap-2">
            <input type="checkbox" checked={form.featured} onChange={(e) => set('featured', e.target.checked)} />
            Featured on homepage
          </label>
          <label className="flex items-center gap-2">
            <input type="checkbox" checked={form.hidden} onChange={(e) => set('hidden', e.target.checked)} />
            Inactive (hidden from shop)
          </label>
          <label className="flex items-center gap-2">
            <input type="checkbox" checked={form.archived} onChange={(e) => set('archived', e.target.checked)} />
            Archived (kept for order history)
          </label>
        </div>
        {msg && <p className="text-sm text-red-600">{msg}</p>}
        <div className="flex gap-3">
          <button className="rounded-full bg-charcoal-900 text-white font-semibold px-4 py-2 text-sm hover:bg-charcoal-700" disabled={busy}>{busy ? 'Saving…' : 'Save product'}</button>
          <button type="button" className="rounded-full border border-charcoal-900/20 bg-white text-charcoal-900 font-semibold px-4 py-2 text-sm hover:bg-neutral-100" onClick={onCancel}>Cancel</button>
        </div>
      </form>

      {product && (
        <>
          <ImageManager product={product} onChanged={onDone} />
          <VariationManager product={product} onChanged={onDone} />
        </>
      )}
      {!product && (
        <p className="text-sm text-neutral-500">Save the product first, then you can add photos and variations.</p>
      )}
    </div>
  );
}

function ImageManager({ product, onChanged }: { product: DbProduct; onChanged: () => Promise<void> }) {
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState('');
  const fileRef = useRef<HTMLInputElement>(null);
  const images = [...product.product_images].sort((a, b) => a.sort_order - b.sort_order);

  async function upload(files: FileList) {
    setBusy(true);
    setMsg('');
    for (const f of Array.from(files)) {
      const small = await compressImage(f);
      const fd = new FormData();
      fd.set('product_id', product.id);
      fd.set('file', small);
      const res = await fetch('/api/admin/images', { method: 'POST', body: fd });
      if (!res.ok) {
        const d = await res.json().catch(() => null);
        setMsg(d?.error ?? `Upload failed for ${f.name}`);
        break;
      }
    }
    setBusy(false);
    await onChanged();
  }

  async function move(img: DbImage, dir: -1 | 1) {
    const idx = images.findIndex((i) => i.id === img.id);
    const other = images[idx + dir];
    if (!other) return;
    await Promise.all([
      fetch(`/api/admin/images/${img.id}`, {
        method: 'PATCH',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ sort_order: other.sort_order }),
      }),
      fetch(`/api/admin/images/${other.id}`, {
        method: 'PATCH',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ sort_order: img.sort_order }),
      }),
    ]);
    await onChanged();
  }

  async function remove(img: DbImage) {
    if (!confirm('Remove this photo?')) return;
    await fetch(`/api/admin/images/${img.id}`, { method: 'DELETE' });
    await onChanged();
  }

  return (
    <section className="bg-white rounded-2xl shadow-sm p-4 space-y-3">
      <div className="flex items-center justify-between">
        <h3 className="font-semibold text-neutral-900">Photos</h3>
        <button className="rounded-full border border-charcoal-900/20 bg-white text-charcoal-900 font-semibold px-4 py-2 text-sm hover:bg-neutral-100" disabled={busy} onClick={() => fileRef.current?.click()}>
          {busy ? 'Uploading…' : '+ Add photo'}
        </button>
        <input
          ref={fileRef}
          type="file"
          accept="image/jpeg,image/png,image/webp"
          multiple
          className="hidden"
          onChange={(e) => e.target.files && upload(e.target.files)}
        />
      </div>
      {msg && <p className="text-sm text-red-600">{msg}</p>}
      {images.length === 0 && <p className="text-sm text-neutral-500">No photos yet.</p>}
      <div className="grid grid-cols-3 gap-3 sm:grid-cols-5">
        {images.map((img, i) => (
          <div key={img.id} className="space-y-1">
            <div className="relative">
              <img src={img.url} alt="" className="aspect-square w-full rounded-lg object-cover" loading="lazy" />
              {i === 0 && (
                <span className="absolute left-1 top-1 rounded bg-gold-400 px-1.5 py-0.5 text-[10px] font-bold text-neutral-900">PRIMARY</span>
              )}
            </div>
            <div className="flex justify-center gap-1">
              <button className="rounded px-2 py-1 text-xs hover:bg-neutral-100" disabled={i === 0} onClick={() => move(img, -1)}>←</button>
              <button className="rounded px-2 py-1 text-xs hover:bg-neutral-100" disabled={i === images.length - 1} onClick={() => move(img, 1)}>→</button>
              <button className="rounded px-2 py-1 text-xs text-red-600 hover:bg-red-50" onClick={() => remove(img)}>✕</button>
            </div>
          </div>
        ))}
      </div>
      <p className="text-xs text-neutral-500">First photo is the primary image shown in the shop. Photos are compressed before upload.</p>
    </section>
  );
}

function VariationManager({ product, onChanged }: { product: DbProduct; onChanged: () => Promise<void> }) {
  const [rows, setRows] = useState<DbVariation[]>(product.product_variations);
  const [msg, setMsg] = useState('');

  useEffect(() => setRows(product.product_variations), [product.product_variations]);

  async function saveRow(v: DbVariation) {
    const res = await fetch(`/api/admin/variations/${v.id}`, {
      method: 'PATCH',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({
        attributes: v.attributes,
        stock_qty: v.stock_qty,
        price_delta_bds: v.price_delta_bds,
      }),
    });
    setMsg(res.ok ? '' : 'Save failed.');
    await onChanged();
  }

  async function removeRow(id: string) {
    if (!confirm('Delete this variation?')) return;
    await fetch(`/api/admin/variations/${id}`, { method: 'DELETE' });
    await onChanged();
  }

  async function addRow() {
    const res = await fetch('/api/admin/variations', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ product_id: product.id, attributes: { Option: 'New' }, stock_qty: 0 }),
    });
    setMsg(res.ok ? '' : 'Could not add variation.');
    await onChanged();
  }

  function updateRow(id: string, fn: (v: DbVariation) => DbVariation) {
    setRows((rs) => rs.map((r) => (r.id === id ? fn(r) : r)));
  }

  return (
    <section className="bg-white rounded-2xl shadow-sm p-4 space-y-3">
      <div className="flex items-center justify-between">
        <h3 className="font-semibold text-neutral-900">Variations</h3>
        <button className="rounded-full border border-charcoal-900/20 bg-white text-charcoal-900 font-semibold px-4 py-2 text-sm hover:bg-neutral-100" onClick={addRow}>+ Add variation</button>
      </div>
      <p className="text-xs text-neutral-500">
        Each variation is a set of options (e.g. Colour, Length, Size) with its own stock count and optional price adjustment.
      </p>
      {msg && <p className="text-sm text-red-600">{msg}</p>}
      {rows.length === 0 && <p className="text-sm text-neutral-500">No variations — this product uses its own price and stock.</p>}
      {rows.map((v) => (
        <div key={v.id} className="space-y-2 rounded-lg border border-neutral-200 p-3">
          {Object.entries(v.attributes).map(([k, val], i) => (
            <div key={i} className="flex gap-2">
              <input
                className={INPUT}
                placeholder="Option (e.g. Colour)"
                value={k}
                onChange={(e) =>
                  updateRow(v.id, (r) => {
                    const entries = Object.entries(r.attributes);
                    entries[i] = [e.target.value, val];
                    return { ...r, attributes: Object.fromEntries(entries) };
                  })
                }
              />
              <input
                className={INPUT}
                placeholder="Value (e.g. 1B)"
                value={val}
                onChange={(e) =>
                  updateRow(v.id, (r) => ({
                    ...r,
                    attributes: { ...r.attributes, [k]: e.target.value },
                  }))
                }
              />
            </div>
          ))}
          <div className="flex flex-wrap items-end gap-3">
            <button
              className="text-xs font-semibold text-gold-500"
              onClick={() =>
                updateRow(v.id, (r) => ({
                  ...r,
                  attributes: { ...r.attributes, '': '' },
                }))
              }
            >
              + attribute
            </button>
            <div className="w-24">
              <label className={LABEL}>Stock</label>
              <input
                className={INPUT}
                type="number"
                min="0"
                value={v.stock_qty}
                onChange={(e) => updateRow(v.id, (r) => ({ ...r, stock_qty: Number(e.target.value) }))}
              />
            </div>
            <div className="w-28">
              <label className={LABEL}>Price +/−</label>
              <input
                className={INPUT}
                type="number"
                step="0.01"
                value={v.price_delta_bds}
                onChange={(e) => updateRow(v.id, (r) => ({ ...r, price_delta_bds: Number(e.target.value) }))}
              />
            </div>
            <button className="rounded-full border border-charcoal-900/20 bg-white text-charcoal-900 font-semibold px-4 py-2 text-sm hover:bg-neutral-100" onClick={() => saveRow(v)}>Save</button>
            <button className="rounded-lg px-3 py-2 text-sm text-red-600 hover:bg-red-50" onClick={() => removeRow(v.id)}>
              Delete
            </button>
          </div>
        </div>
      ))}
    </section>
  );
}
