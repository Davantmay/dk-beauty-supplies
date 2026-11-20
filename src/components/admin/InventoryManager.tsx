import { useEffect, useState } from 'react';

const LOW = 3;
const INPUT =
  'w-full rounded-lg border border-neutral-300 bg-white px-3 py-2 text-sm text-neutral-900 outline-none focus:border-gold-500';
const LABEL = 'block text-xs font-semibold uppercase tracking-wide text-neutral-500 mb-1';

interface DbVariation {
  id: string;
  attributes: Record<string, string>;
  stock_qty: number;
}
interface DbProduct {
  id: string;
  name: string;
  hidden: boolean;
  archived: boolean;
  stock_qty: number;
  low_stock_threshold: number | null;
  product_variations: DbVariation[];
}
interface Adjustment {
  id: number;
  product_id: string;
  variation_id: string | null;
  delta: number;
  reason: string | null;
  created_at: string;
}

type Target = { productId: string; variationId: string | null; label: string; qty: number };

export default function InventoryManager() {
  const [products, setProducts] = useState<DbProduct[] | null>(null);
  const [query, setQuery] = useState('');
  const [filter, setFilter] = useState<'all' | 'low' | 'out'>('all');
  const [adjusting, setAdjusting] = useState<Target | null>(null);
  const [historyFor, setHistoryFor] = useState<string | null>(null);
  const [error, setError] = useState('');

  async function reload() {
    const res = await fetch('/api/admin/products');
    if (!res.ok) {
      setError('Could not load inventory.');
      return;
    }
    const all: DbProduct[] = await res.json();
    setProducts(all.filter((p) => !p.archived));
  }
  useEffect(() => {
    reload();
  }, []);

  if (error)
    return <p className="rounded-xl border border-red-200 bg-red-50 p-4 text-sm text-red-600">{error}</p>;
  if (!products) return <p className="text-sm text-neutral-500">Loading inventory…</p>;

  const status = (p: DbProduct) => {
    const t = p.low_stock_threshold ?? LOW;
    const qty =
      p.product_variations.length > 0
        ? p.product_variations.reduce((s, v) => s + v.stock_qty, 0)
        : p.stock_qty;
    return qty <= 0 ? 'out' : qty <= t ? 'low' : 'in';
  };

  const q = query.trim().toLowerCase();
  const list = products
    .filter((p) => !q || p.name.toLowerCase().includes(q))
    .filter((p) => (filter === 'all' ? true : status(p) === filter));

  return (
    <div className="space-y-4">
      <div className="flex flex-col gap-2 sm:flex-row">
        <input className={INPUT} placeholder="Search products…" value={query} onChange={(e) => setQuery(e.target.value)} />
        <div className="flex gap-2">
          {(['all', 'low', 'out'] as const).map((f) => (
            <button
              key={f}
              className={`rounded-lg px-3 py-2 text-sm font-semibold ${filter === f ? 'bg-charcoal-900 text-white' : 'bg-neutral-100 text-neutral-600'}`}
              onClick={() => setFilter(f)}
            >
              {f === 'all' ? 'All' : f === 'low' ? 'Low stock' : 'Out of stock'}
            </button>
          ))}
        </div>
      </div>

      {list.length === 0 && <p className="text-sm text-neutral-500">No products match.</p>}
      <ul className="space-y-3">
        {list.map((p) => {
          const t = p.low_stock_threshold ?? LOW;
          const s = status(p);
          return (
            <li key={p.id} className="bg-white rounded-2xl shadow-sm p-4 space-y-2">
              <div className="flex items-center gap-3">
                <div className="min-w-0 flex-1">
                  <p className="truncate font-semibold text-neutral-900">
                    {p.name}
                    {p.hidden && <span className="rounded-full px-2 py-0.5 text-[10px] font-bold ml-2 bg-neutral-100 text-neutral-500">Inactive</span>}
                  </p>
                  <p className="text-xs text-neutral-500">Alert threshold: {t}</p>
                </div>
                {s === 'out' ? (
                  <span className="rounded-full px-2 py-0.5 text-[10px] font-bold bg-red-50 text-red-600">Out of stock</span>
                ) : s === 'low' ? (
                  <span className="rounded-full px-2 py-0.5 text-[10px] font-bold bg-gold-400/15 text-neutral-900">Low stock</span>
                ) : (
                  <span className="rounded-full px-2 py-0.5 text-[10px] font-bold bg-whatsapp-500/10 text-whatsapp-600">In stock</span>
                )}
                <button
                  className="text-xs font-semibold text-gold-500"
                  onClick={() => setHistoryFor(historyFor === p.id ? null : p.id)}
                >
                  {historyFor === p.id ? 'Hide history' : 'History'}
                </button>
              </div>

              {p.product_variations.length === 0 ? (
                <StockRow
                  label="Stock"
                  qty={p.stock_qty}
                  threshold={t}
                  onAdjust={() =>
                    setAdjusting({ productId: p.id, variationId: null, label: p.name, qty: p.stock_qty })
                  }
                />
              ) : (
                <div className="space-y-1">
                  {p.product_variations.map((v) => (
                    <StockRow
                      key={v.id}
                      label={Object.entries(v.attributes)
                        .map(([k, val]) => `${k}: ${val}`)
                        .join(' · ')}
                      qty={v.stock_qty}
                      threshold={t}
                      onAdjust={() =>
                        setAdjusting({
                          productId: p.id,
                          variationId: v.id,
                          label: `${p.name} — ${Object.values(v.attributes).join(' / ')}`,
                          qty: v.stock_qty,
                        })
                      }
                    />
                  ))}
                </div>
              )}

              {historyFor === p.id && <HistoryPanel productId={p.id} />}
            </li>
          );
        })}
      </ul>

      {adjusting && (
        <AdjustDialog
          target={adjusting}
          onClose={() => setAdjusting(null)}
          onDone={async () => {
            setAdjusting(null);
            await reload();
          }}
        />
      )}
    </div>
  );
}

function StockRow({
  label,
  qty,
  threshold,
  onAdjust,
}: {
  label: string;
  qty: number;
  threshold: number;
  onAdjust: () => void;
}) {
  return (
    <div className="flex items-center gap-3 rounded-lg bg-neutral-100 px-3 py-2">
      <p className="min-w-0 flex-1 truncate text-sm text-neutral-900/80">{label}</p>
      <p className={`w-12 text-right text-sm font-bold ${qty <= 0 ? 'text-red-600' : qty <= threshold ? 'text-gold-500' : 'text-neutral-900'}`}>
        {qty}
      </p>
      <button className="rounded-full border border-charcoal-900/20 bg-white text-charcoal-900 font-semibold px-3 py-1 text-xs" onClick={onAdjust}>Adjust</button>
    </div>
  );
}

function AdjustDialog({
  target,
  onClose,
  onDone,
}: {
  target: Target;
  onClose: () => void;
  onDone: () => Promise<void>;
}) {
  const [delta, setDelta] = useState('');
  const [reason, setReason] = useState('');
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState('');

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    setErr('');
    const res = await fetch('/api/admin/stock', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({
        product_id: target.productId,
        variation_id: target.variationId,
        delta: Number(delta),
        reason,
      }),
    });
    setBusy(false);
    if (!res.ok) {
      const d = await res.json().catch(() => null);
      setErr(d?.error ?? 'Adjustment failed.');
      return;
    }
    await onDone();
  }

  return (
    <div className="fixed inset-0 z-50 flex items-end justify-center bg-neutral-900/40 p-4 sm:items-center" onClick={onClose}>
      <form
        className="bg-white rounded-2xl shadow-sm p-4 w-full max-w-sm space-y-4"
        onClick={(e) => e.stopPropagation()}
        onSubmit={submit}
      >
        <h3 className="font-semibold text-neutral-900">Adjust stock — {target.label}</h3>
        <p className="text-sm text-neutral-500">Current quantity: {target.qty}</p>
        <div>
          <label className={LABEL} htmlFor="adj-delta">Change (+ restock / − remove)</label>
          <input
            id="adj-delta"
            className={INPUT}
            type="number"
            required
            value={delta}
            onChange={(e) => setDelta(e.target.value)}
            placeholder="e.g. 12 or -2"
          />
        </div>
        <div>
          <label className={LABEL} htmlFor="adj-reason">Reason</label>
          <input
            id="adj-reason"
            className={INPUT}
            value={reason}
            onChange={(e) => setReason(e.target.value)}
            placeholder="e.g. New delivery, damaged stock"
          />
        </div>
        {err && <p className="text-sm text-red-600">{err}</p>}
        <div className="flex gap-2">
          <button className="rounded-full bg-charcoal-900 text-white font-semibold px-4 py-2 text-sm hover:bg-charcoal-700 flex-1" disabled={busy}>{busy ? 'Saving…' : 'Save adjustment'}</button>
          <button type="button" className="rounded-full border border-charcoal-900/20 bg-white text-charcoal-900 font-semibold px-4 py-2 text-sm hover:bg-neutral-100" onClick={onClose}>Cancel</button>
        </div>
      </form>
    </div>
  );
}

function HistoryPanel({ productId }: { productId: string }) {
  const [rows, setRows] = useState<Adjustment[] | null>(null);

  useEffect(() => {
    fetch(`/api/admin/stock/history?product_id=${encodeURIComponent(productId)}`)
      .then((r) => (r.ok ? r.json() : []))
      .then(setRows)
      .catch(() => setRows([]));
  }, [productId]);

  if (!rows) return <p className="text-xs text-neutral-500">Loading history…</p>;
  if (rows.length === 0) return <p className="text-xs text-neutral-500">No adjustments recorded yet.</p>;
  return (
    <ul className="space-y-1 rounded-lg bg-neutral-100 p-3 text-xs">
      {rows.map((a) => (
        <li key={a.id} className="flex justify-between gap-2">
          <span>
            <b className={a.delta > 0 ? 'text-whatsapp-600' : 'text-red-600'}>
              {a.delta > 0 ? '+' : ''}
              {a.delta}
            </b>
            {a.variation_id ? ` (${a.variation_id})` : ''} — {a.reason ?? 'no reason'}
          </span>
          <span className="text-neutral-400">{new Date(a.created_at).toLocaleString()}</span>
        </li>
      ))}
    </ul>
  );
}
