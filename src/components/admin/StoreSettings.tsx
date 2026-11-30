import { useEffect, useState } from 'react';

const INPUT =
  'w-full rounded-lg border border-neutral-300 bg-white px-3 py-2 text-sm text-neutral-900 outline-none focus:border-gold-500';
const LABEL = 'block text-xs font-semibold uppercase tracking-wide text-neutral-500 mb-1';
const BTN_PRIMARY =
  'rounded-full bg-charcoal-900 text-white font-semibold px-4 py-2 text-sm hover:bg-charcoal-700 disabled:opacity-40';

export default function StoreSettings() {
  const [s, setS] = useState<Record<string, string> | null>(null);
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState('');
  const [err, setErr] = useState('');

  useEffect(() => {
    fetch('/api/admin/settings')
      .then((r) => (r.ok ? r.json() : Promise.reject()))
      .then(setS)
      .catch(() => setErr('Could not load settings.'));
  }, []);

  async function save(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    setMsg('');
    setErr('');
    const res = await fetch('/api/admin/settings', {
      method: 'PATCH',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify(s),
    });
    const d = await res.json().catch(() => null);
    setBusy(false);
    if (!res.ok) {
      setErr(d?.error ?? 'Save failed.');
      return;
    }
    setMsg('Saved.');
    setTimeout(() => setMsg(''), 2500);
  }

  if (err && !s)
    return <p className="rounded-xl border border-red-200 bg-red-50 p-4 text-sm text-red-600">{err}</p>;
  if (!s) return <p className="text-sm text-neutral-500">Loading settings…</p>;

  const set = (k: string, v: string) => setS((cur) => ({ ...cur!, [k]: v }));

  return (
    <form onSubmit={save} className="space-y-6">
      <section className="bg-white rounded-2xl shadow-sm p-4 space-y-4">
        <h2 className="font-semibold">Business</h2>
        <div>
          <label className={LABEL} htmlFor="ss-name">Business display name</label>
          <input id="ss-name" className={INPUT} value={s.business_name} onChange={(e) => set('business_name', e.target.value)} />
        </div>
        <div>
          <label className={LABEL} htmlFor="ss-wa">WhatsApp business number (international format, digits only)</label>
          <input
            id="ss-wa"
            className={INPUT}
            inputMode="numeric"
            placeholder="e.g. 1246XXXXXXX"
            value={s.whatsapp_number}
            onChange={(e) => set('whatsapp_number', e.target.value)}
          />
          <p className="mt-1 text-xs text-neutral-500">
            Used for the checkout wa.me link. Placeholders are ignored — a valid .env number still wins.
          </p>
        </div>
        <div>
          <label className={LABEL} htmlFor="ss-contact">Contact information (phone / email shown publicly)</label>
          <input id="ss-contact" className={INPUT} value={s.contact_info} onChange={(e) => set('contact_info', e.target.value)} />
        </div>
      </section>

      <section className="bg-white rounded-2xl shadow-sm p-4 space-y-4">
        <h2 className="font-semibold">Shopfront</h2>
        <div>
          <label className={LABEL} htmlFor="ss-mode">Store mode</label>
          <select
            id="ss-mode"
            className={INPUT}
            value={s.store_mode ?? 'live'}
            onChange={(e) => set('store_mode', e.target.value)}
          >
            <option value="live">Live — public storefront open</option>
            <option value="coming_soon">Coming Soon — only admins can see the store</option>
          </select>
          <p className="mt-1 text-xs text-neutral-500">
            Coming Soon shows visitors a holding page while you stock the catalogue. Signed-in
            administrators can still browse and test everything.
          </p>
        </div>
        <div>
          <label className={LABEL} htmlFor="ss-ann">Announcement banner (leave empty to hide)</label>
          <input
            id="ss-ann"
            className={INPUT}
            placeholder="e.g. Closed for lunch 12–1 on weekdays"
            value={s.announcement}
            onChange={(e) => set('announcement', e.target.value)}
          />
        </div>
        <div>
          <label className={LABEL} htmlFor="ss-hours">Opening hours</label>
          <textarea
            id="ss-hours"
            className={INPUT}
            rows={3}
            placeholder={'Mon–Fri 9:00–17:00\nSat 9:00–14:00\nSun closed'}
            value={s.opening_hours}
            onChange={(e) => set('opening_hours', e.target.value)}
          />
        </div>
        <div>
          <label className={LABEL} htmlFor="ss-addr">Collection address</label>
          <input id="ss-addr" className={INPUT} value={s.collection_address} onChange={(e) => set('collection_address', e.target.value)} />
        </div>
        <div>
          <label className={LABEL} htmlFor="ss-ci">Collection instructions</label>
          <textarea
            id="ss-ci"
            className={INPUT}
            rows={2}
            value={s.collection_instructions}
            onChange={(e) => set('collection_instructions', e.target.value)}
          />
        </div>
      </section>

      {err && <p className="text-sm text-red-600">{err}</p>}
      <div className="flex items-center gap-3">
        <button className={BTN_PRIMARY} disabled={busy}>{busy ? 'Saving…' : 'Save settings'}</button>
        {msg && <span className="text-sm text-emerald-700 font-semibold">{msg}</span>}
      </div>
    </form>
  );
}
