import { useEffect, useMemo, useState } from 'react';
import { basket, useBasket, type BasketItem } from '../lib/basket';
import type { CollectionWindow, DeliveryArea } from '../lib/fulfilment';
import { formatBds } from '../lib/types';

interface Props {
  deliveryAreas: DeliveryArea[];
  collectionWindows: CollectionWindow[];
}

interface PreparedOrder {
  orderRef: string;
  persisted: boolean;
  whatsappUrl: string;
  message: string;
  at: string;
}

const LAST_ORDER_KEY = 'pllastorder';

const inputCls =
  'w-full rounded-xl border border-neutral-300 px-4 py-3 text-base outline-none focus:border-gold-500 bg-white';

function tomorrow(): string {
  const d = new Date();
  d.setDate(d.getDate() + 1);
  return d.toISOString().slice(0, 10);
}

export default function CheckoutSection({ deliveryAreas, collectionWindows }: Props) {
  const items = useBasket();
  const [open, setOpen] = useState(false);
  const [prepared, setPrepared] = useState<PreparedOrder | null>(null);
  const [clientRef] = useState(() =>
    typeof crypto !== 'undefined' && 'randomUUID' in crypto
      ? crypto.randomUUID()
      : `${Date.now()}-${Math.random().toString(36).slice(2)}`,
  );

  const [name, setName] = useState('');
  const [phone, setPhone] = useState('');
  const [fulfilment, setFulfilment] = useState<'collection' | 'delivery'>('collection');
  const [area, setArea] = useState('');
  const [date, setDate] = useState('');
  const [windowId, setWindowId] = useState('');
  const [notes, setNotes] = useState('');

  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [reviewWarnings, setReviewWarnings] = useState<string[]>([]);
  const [copied, setCopied] = useState(false);

  // Restore a previously prepared order so the message can be reopened.
  useEffect(() => {
    try {
      const raw = localStorage.getItem(LAST_ORDER_KEY);
      if (raw) setPrepared(JSON.parse(raw));
    } catch {}
  }, []);

  const windowsForDate = useMemo(() => {
    if (!date) return [];
    const dow = new Date(`${date}T12:00:00`).getDay();
    return collectionWindows.filter((w) => w.dayOfWeek === dow);
  }, [date, collectionWindows]);

  const selectedWindow = collectionWindows.find((w) => String(w.id) === windowId);

  async function submit() {
    setError(null);
    setReviewWarnings([]);
    if (name.trim().length < 2) return setError('Please enter your name.');
    if (!/^[+()\-\s0-9]{6,20}$/.test(phone.trim()))
      return setError('Please enter a valid contact number.');
    if (fulfilment === 'delivery' && !area) return setError('Please choose your delivery area.');

    setSubmitting(true);
    try {
      const res = await fetch('/api/checkout', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({
          clientRef,
          customer: { name: name.trim(), phone: phone.trim(), notes: notes.trim() },
          fulfilment,
          deliveryArea: fulfilment === 'delivery' ? area : undefined,
          preferredDate: date || undefined,
          preferredWindow: selectedWindow?.label,
          items: basket.getItems().map((i: BasketItem) => ({
            productId: i.productId,
            variationId: i.variationId,
            qty: i.qty,
            unitPriceBds: i.unitPriceBds,
          })),
        }),
      });
      const data = await res.json();

      if (res.status === 409) {
        // Basket contents changed — revalidate to apply corrections and
        // require the customer to review before resubmitting.
        const rev = await fetch('/api/revalidate', {
          method: 'POST',
          headers: { 'content-type': 'application/json' },
          body: JSON.stringify({
            items: basket
              .getItems()
              .map((i) => ({ productId: i.productId, variationId: i.variationId })),
          }),
        });
        const revData = await rev.json();
        const warnings: string[] = [];
        for (const line of revData.lines ?? []) {
          const key = `${line.productId}:${line.variationId ?? 'base'}`;
          const item = basket.getItems().find((i) => i.key === key);
          if (!item) continue;
          if (!line.ok) {
            basket.remove(key);
            warnings.push(`"${item.name}" is no longer available and was removed.`);
            continue;
          }
          const patch: Partial<BasketItem> = {
            name: line.name ?? item.name,
            variantLabel: line.variantLabel ?? item.variantLabel,
            image: line.image ?? item.image,
            maxQty: line.maxQty ?? item.maxQty,
          };
          if (line.unitPriceBds != null && line.unitPriceBds !== item.unitPriceBds) {
            warnings.push(
              `"${item.name}" price changed to ${formatBds(line.unitPriceBds)}.`,
            );
            patch.unitPriceBds = line.unitPriceBds;
          }
          if (line.maxQty === 0) {
            basket.remove(key);
            warnings.push(`"${item.name}" sold out and was removed.`);
            continue;
          }
          if (item.qty > line.maxQty) warnings.push(`"${item.name}" quantity reduced to ${line.maxQty}.`);
          basket.update(key, patch);
        }
        warnings.push('Please review your updated basket, then submit again.');
        setReviewWarnings(warnings);
        setOpen(false);
        window.scrollTo({ top: 0, behavior: 'smooth' });
        return;
      }
      if (!res.ok) {
        setError(
          data.message ??
            'We could not save your order right now. Your basket is unchanged — please try again.',
        );
        return;
      }

      const order: PreparedOrder = {
        orderRef: data.orderRef,
        persisted: data.persisted,
        whatsappUrl: data.whatsappUrl,
        message: data.message,
        at: new Date().toISOString(),
      };
      localStorage.setItem(LAST_ORDER_KEY, JSON.stringify(order));
      setPrepared(order);
      window.open(data.whatsappUrl, '_blank', 'noopener');
    } catch {
      setError('Connection problem — your basket is unchanged. Please try again.');
    } finally {
      setSubmitting(false);
    }
  }

  async function copyMessage(msg: string) {
    try {
      await navigator.clipboard.writeText(msg);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch {
      /* textarea fallback shown below */
    }
  }

  // --- prepared-order acknowledgement ----------------------------------
  if (prepared) {
    return (
      <div className="bg-white rounded-2xl shadow-sm p-4 mt-5">
        <div className="rounded-xl bg-emerald-50 border border-emerald-200 p-4">
          <p className="font-bold text-emerald-900">Order {prepared.orderRef} prepared</p>
          {!prepared.persisted && (
            <p className="text-xs text-amber-700 mt-1">
              Development mode: this order was not saved to the database.
            </p>
          )}
          <p className="text-sm text-emerald-800 mt-2">
            <strong>
              Your order is not confirmed until Parish Land Hair &amp; Beauty replies through
              WhatsApp.
            </strong>{' '}
            Opening WhatsApp does not send your order — please press Send in the WhatsApp app.
          </p>
        </div>
        <div className="flex flex-col sm:flex-row gap-2 mt-4">
          <a
            href={prepared.whatsappUrl}
            target="_blank"
            rel="noopener"
            className="flex-1 rounded-full bg-whatsapp-600 text-white font-bold py-3.5 text-center hover:bg-whatsapp-500"
          >
            Open WhatsApp Again
          </a>
          <button
            type="button"
            onClick={() => copyMessage(prepared.message)}
            className="flex-1 rounded-full border-2 border-charcoal-900 text-charcoal-900 font-bold py-3"
          >
            {copied ? 'Copied ✓' : 'Copy Order Message'}
          </button>
        </div>
        <details className="mt-3">
          <summary className="text-sm text-neutral-500 cursor-pointer">
            View order message
          </summary>
          <pre className="mt-2 whitespace-pre-wrap rounded-xl bg-neutral-50 border border-neutral-200 p-3 text-xs">
            {prepared.message}
          </pre>
        </details>
        <button
          type="button"
          onClick={() => {
            localStorage.removeItem(LAST_ORDER_KEY);
            setPrepared(null);
          }}
          className="mt-3 text-sm text-neutral-500 underline"
        >
          Start a new order
        </button>
      </div>
    );
  }

  // --- checkout form ----------------------------------------------------
  return (
    <div className="bg-white rounded-2xl shadow-sm p-4 mt-5">
      {!open ? (
        <button
          type="button"
          onClick={() => setOpen(true)}
          disabled={items.length === 0}
          className="w-full rounded-full bg-whatsapp-600 text-white font-bold py-3.5 hover:bg-whatsapp-500 disabled:opacity-40 disabled:cursor-not-allowed"
        >
          Checkout via WhatsApp
        </button>
      ) : (
        <div className="flex flex-col gap-3">
          <h2 className="font-bold text-lg">Your Details</h2>

          <input
            className={inputCls}
            placeholder="Your name *"
            value={name}
            onChange={(e) => setName(e.target.value)}
            autoComplete="name"
            maxLength={80}
          />
          <input
            className={inputCls}
            placeholder="Contact number (e.g. 246-XXX-XXXX) *"
            value={phone}
            onChange={(e) => setPhone(e.target.value)}
            autoComplete="tel"
            inputMode="tel"
            maxLength={20}
          />

          <div className="grid grid-cols-2 gap-2">
            {(
              [
                ['collection', 'Shop Collection'],
                ['delivery', 'Local Delivery'],
              ] as const
            ).map(([value, label]) => (
              <button
                key={value}
                type="button"
                onClick={() => setFulfilment(value)}
                className={`rounded-xl border-2 px-4 py-3 font-semibold text-sm ${
                  fulfilment === value
                    ? 'border-gold-500 bg-gold-400/10 text-charcoal-900'
                    : 'border-neutral-300 text-neutral-600'
                }`}
              >
                {label}
              </button>
            ))}
          </div>

          {fulfilment === 'delivery' && (
            <select
              className={inputCls}
              value={area}
              onChange={(e) => setArea(e.target.value)}
              aria-label="Delivery area"
            >
              <option value="">Select your parish / area *</option>
              {deliveryAreas.map((a) => (
                <option key={a.id} value={a.area}>
                  {a.area}
                  {a.feeBds != null ? ` — ${formatBds(a.feeBds)}` : ' — fee to be confirmed'}
                </option>
              ))}
            </select>
          )}

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
            <label className="text-sm">
              <span className="block font-semibold mb-1">
                Preferred {fulfilment === 'delivery' ? 'delivery' : 'collection'} date
              </span>
              <input
                type="date"
                className={inputCls}
                value={date}
                min={tomorrow()}
                onChange={(e) => setDate(e.target.value)}
              />
            </label>
            <label className="text-sm">
              <span className="block font-semibold mb-1">Preferred time</span>
              <select
                className={inputCls}
                value={windowId}
                onChange={(e) => setWindowId(e.target.value)}
                disabled={!date || windowsForDate.length === 0}
              >
                <option value="">
                  {!date
                    ? 'Choose a date first'
                    : windowsForDate.length === 0
                      ? 'No set windows — arrange on WhatsApp'
                      : 'Select a time window'}
                </option>
                {windowsForDate.map((w) => (
                  <option key={w.id} value={w.id}>
                    {w.label}
                  </option>
                ))}
              </select>
            </label>
          </div>
          <p className="text-xs text-neutral-500 -mt-1">
            Delivery and collection times are subject to confirmation — we don't offer automatic
            same-day fulfilment.
          </p>

          <textarea
            className={`${inputCls} min-h-20`}
            placeholder="Order notes (optional)"
            value={notes}
            onChange={(e) => setNotes(e.target.value)}
            maxLength={500}
          />

          {/* honeypot */}
          <input
            type="text"
            name="website"
            tabIndex={-1}
            autoComplete="off"
            className="hidden"
            aria-hidden="true"
          />

          {error && (
            <p className="rounded-xl bg-red-50 border border-red-200 text-red-700 text-sm px-4 py-2.5">
              {error}
            </p>
          )}
          {reviewWarnings.length > 0 && (
            <ul className="rounded-xl bg-amber-50 border border-amber-200 text-amber-800 text-sm px-4 py-2.5 list-disc pl-8">
              {reviewWarnings.map((w, i) => (
                <li key={i}>{w}</li>
              ))}
            </ul>
          )}

          <button
            type="button"
            onClick={submit}
            disabled={submitting || items.length === 0}
            className="w-full rounded-full bg-whatsapp-600 text-white font-bold py-3.5 hover:bg-whatsapp-500 disabled:opacity-40 disabled:cursor-not-allowed"
          >
            {submitting ? 'Preparing order…' : 'Send Order via WhatsApp'}
          </button>
          <p className="text-xs text-center text-neutral-500">
            Orders are only confirmed once we reply to your WhatsApp message.
          </p>
        </div>
      )}
    </div>
  );
}
