import { useEffect, useState } from 'react';
import { formatBds } from '../../lib/types';

const INPUT =
  'w-full rounded-lg border border-neutral-300 bg-white px-3 py-2 text-sm text-neutral-900 outline-none focus:border-gold-500';
const LABEL = 'block text-xs font-semibold uppercase tracking-wide text-neutral-500 mb-1';
const BTN_PRIMARY =
  'rounded-full bg-charcoal-900 text-white font-semibold px-4 py-2 text-sm hover:bg-charcoal-700 disabled:opacity-40';
const BTN_SECONDARY =
  'rounded-full border border-charcoal-900/20 bg-white text-charcoal-900 font-semibold px-4 py-2 text-sm hover:bg-neutral-100 disabled:opacity-40';

interface Area {
  id: number;
  area: string;
  fee_bds: number | null;
  enabled: boolean;
  sort_order: number;
}
interface Window {
  id: number;
  day_of_week: number;
  start_time: string;
  end_time: string;
  enabled: boolean;
}

const DAYS = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];

export default function DeliverySettings() {
  const [areas, setAreas] = useState<Area[] | null>(null);
  const [windows, setWindows] = useState<Window[]>([]);
  const [settings, setSettings] = useState<Record<string, string>>({});
  const [error, setError] = useState('');
  const [saved, setSaved] = useState('');

  async function reload() {
    const [d, s] = await Promise.all([
      fetch('/api/admin/delivery').then((r) => (r.ok ? r.json() : Promise.reject())),
      fetch('/api/admin/settings').then((r) => (r.ok ? r.json() : Promise.reject())),
    ]);
    setAreas(d.areas);
    setWindows(d.windows);
    setSettings(s);
  }
  useEffect(() => {
    reload().catch(() => setError('Could not load delivery settings.'));
  }, []);

  async function patchArea(id: number, body: Record<string, unknown>) {
    await fetch(`/api/admin/delivery/${id}`, {
      method: 'PATCH',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ kind: 'area', ...body }),
    });
    await reload();
  }

  async function patchWindow(id: number, body: Record<string, unknown>) {
    await fetch(`/api/admin/delivery/${id}`, {
      method: 'PATCH',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ kind: 'window', ...body }),
    });
    await reload();
  }

  async function remove(kind: 'area' | 'window', id: number) {
    if (!confirm('Remove this entry?')) return;
    await fetch(`/api/admin/delivery/${id}?kind=${kind}`, { method: 'DELETE' });
    await reload();
  }

  async function saveSettings(e: React.FormEvent) {
    e.preventDefault();
    setSaved('');
    const res = await fetch('/api/admin/settings', {
      method: 'PATCH',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({
        delivery_enabled: settings.delivery_enabled,
        delivery_note: settings.delivery_note,
        collection_instructions: settings.collection_instructions,
      }),
    });
    setSaved(res.ok ? 'Saved.' : 'Save failed.');
    setTimeout(() => setSaved(''), 2500);
  }

  if (error)
    return <p className="rounded-xl border border-red-200 bg-red-50 p-4 text-sm text-red-600">{error}</p>;
  if (!areas) return <p className="text-sm text-neutral-500">Loading…</p>;

  return (
    <div className="space-y-6">
      {/* Delivery */}
      <section className="bg-white rounded-2xl shadow-sm p-4 space-y-3">
        <h2 className="font-semibold">Delivery</h2>
        <label className="flex items-center gap-2 text-sm">
          <input
            type="checkbox"
            checked={settings.delivery_enabled === 'true'}
            onChange={(e) => setSettings((s) => ({ ...s, delivery_enabled: String(e.target.checked) }))}
          />
          Delivery available at checkout
        </label>
        <div>
          <label className={LABEL} htmlFor="ds-note">Customer-facing delivery message</label>
          <textarea
            id="ds-note"
            className={INPUT}
            rows={2}
            placeholder="e.g. Delivery fees are confirmed on WhatsApp before dispatch."
            value={settings.delivery_note ?? ''}
            onChange={(e) => setSettings((s) => ({ ...s, delivery_note: e.target.value }))}
          />
        </div>
      </section>

      {/* Areas */}
      <section className="bg-white rounded-2xl shadow-sm p-4 space-y-2">
        <h2 className="font-semibold">Delivery areas &amp; fees (BDS$)</h2>
        <p className="text-xs text-neutral-500">Empty fee = "To Be Confirmed" at checkout.</p>
        {areas.map((a) => (
          <div key={a.id} className="flex items-center gap-2 rounded-lg bg-neutral-50 px-3 py-2">
            <input
              type="checkbox"
              checked={a.enabled}
              title="Enabled"
              onChange={(e) => patchArea(a.id, { enabled: e.target.checked })}
            />
            <span className={`flex-1 text-sm font-semibold ${a.enabled ? '' : 'text-neutral-400 line-through'}`}>
              {a.area}
            </span>
            <input
              className="w-24 rounded-lg border border-neutral-300 px-2 py-1 text-sm"
              type="number"
              min="0"
              step="0.5"
              placeholder="TBC"
              defaultValue={a.fee_bds ?? ''}
              onBlur={(e) =>
                e.target.value !== String(a.fee_bds ?? '') &&
                patchArea(a.id, { fee_bds: e.target.value === '' ? null : e.target.value })
              }
            />
            <button className="rounded px-2 py-1 text-xs text-red-600 hover:bg-red-50" onClick={() => remove('area', a.id)}>✕</button>
          </div>
        ))}
        <AddArea onAdded={reload} />
      </section>

      {/* Collection */}
      <section className="bg-white rounded-2xl shadow-sm p-4 space-y-3">
        <h2 className="font-semibold">Collection</h2>
        <div>
          <label className={LABEL} htmlFor="ds-coll">Collection instructions (shown at checkout)</label>
          <textarea
            id="ds-coll"
            className={INPUT}
            rows={2}
            placeholder="e.g. Collect from the shop — we'll WhatsApp when your order is ready."
            value={settings.collection_instructions ?? ''}
            onChange={(e) => setSettings((s) => ({ ...s, collection_instructions: e.target.value }))}
          />
        </div>
        <h3 className="text-sm font-semibold pt-1">Collection windows</h3>
        {windows.length === 0 && <p className="text-xs text-neutral-500">No windows configured — collection stays available.</p>}
        {windows.map((w) => (
          <div key={w.id} className="flex items-center gap-2 rounded-lg bg-neutral-50 px-3 py-2">
            <input
              type="checkbox"
              checked={w.enabled}
              onChange={(e) => patchWindow(w.id, { enabled: e.target.checked })}
            />
            <span className={`flex-1 text-sm ${w.enabled ? '' : 'text-neutral-400 line-through'}`}>
              {DAYS[w.day_of_week]} {w.start_time.slice(0, 5)}–{w.end_time.slice(0, 5)}
            </span>
            <button className="rounded px-2 py-1 text-xs text-red-600 hover:bg-red-50" onClick={() => remove('window', w.id)}>✕</button>
          </div>
        ))}
        <AddWindow onAdded={reload} />
      </section>

      <form onSubmit={saveSettings} className="flex items-center gap-3">
        <button className={BTN_PRIMARY}>Save settings</button>
        {saved && <span className="text-sm text-emerald-700 font-semibold">{saved}</span>}
      </form>
    </div>
  );
}

function AddArea({ onAdded }: { onAdded: () => Promise<void> }) {
  const [area, setArea] = useState('');
  const [fee, setFee] = useState('');
  return (
    <form
      className="flex gap-2 pt-2"
      onSubmit={async (e) => {
        e.preventDefault();
        if (!area.trim()) return;
        await fetch('/api/admin/delivery', {
          method: 'POST',
          headers: { 'content-type': 'application/json' },
          body: JSON.stringify({ kind: 'area', area: area.trim(), fee_bds: fee || null }),
        });
        setArea('');
        setFee('');
        await onAdded();
      }}
    >
      <input className={INPUT} placeholder="New area / parish" value={area} onChange={(e) => setArea(e.target.value)} />
      <input className={`${INPUT} w-24`} type="number" min="0" step="0.5" placeholder="Fee" value={fee} onChange={(e) => setFee(e.target.value)} />
      <button className={BTN_PRIMARY}>Add</button>
    </form>
  );
}

function AddWindow({ onAdded }: { onAdded: () => Promise<void> }) {
  const [dow, setDow] = useState('6');
  const [start, setStart] = useState('10:00');
  const [end, setEnd] = useState('12:00');
  return (
    <form
      className="flex flex-wrap gap-2 pt-1"
      onSubmit={async (e) => {
        e.preventDefault();
        await fetch('/api/admin/delivery', {
          method: 'POST',
          headers: { 'content-type': 'application/json' },
          body: JSON.stringify({
            kind: 'window',
            day_of_week: Number(dow),
            start_time: start,
            end_time: end,
          }),
        });
        await onAdded();
      }}
    >
      <select className={INPUT} value={dow} onChange={(e) => setDow(e.target.value)}>
        {DAYS.map((d, i) => (
          <option key={i} value={i}>{d}</option>
        ))}
      </select>
      <input className={`${INPUT} w-28`} type="time" value={start} onChange={(e) => setStart(e.target.value)} />
      <input className={`${INPUT} w-28`} type="time" value={end} onChange={(e) => setEnd(e.target.value)} />
      <button className={BTN_SECONDARY}>Add window</button>
    </form>
  );
}
