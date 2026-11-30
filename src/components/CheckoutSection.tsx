import { useEffect, useState } from 'react';
import { basket, useBasket, type BasketItem } from '../lib/basket';
import type { DeliveryArea } from '../lib/fulfilment';
import type { StoreSettings } from '../lib/settings';
import { formatBds } from '../lib/types';
import { BUSINESS_NAME } from '../lib/brand';

interface Props {
  deliveryAreas: DeliveryArea[];
  settings: StoreSettings;
}

interface PreparedOrder {
  orderRef: string;
  persisted: boolean;
  /** Digits-only WhatsApp destination — the URL is always regenerated. */
  whatsappNumber: string;
  whatsappUrl: string;
  message: string;
  at: string;
}

const LAST_ORDER_KEY = 'pllastorder';

const waUrl = (number: string, message: string) =>
  `https://wa.me/${number.replace(/\D/g, '')}?text=${encodeURIComponent(message)}`;

/** Restore a saved order, discarding it if the stored number is unusable
 *  (e.g. an order saved before the placeholder fix). */
function restorePrepared(): PreparedOrder | null {
  try {
    const raw = localStorage.getItem(LAST_ORDER_KEY);
    if (!raw) return null;
    const o = JSON.parse(raw);
    // New records carry whatsappNumber; older ones only have the URL.
    const num =
      String(o.whatsappNumber ?? '').replace(/\D/g, '') ||
      String(o.whatsappUrl ?? '').match(/wa\.me\/(\d+)/)?.[1] ||
      '';
    if (num.length < 7 || !o.message) {
      localStorage.removeItem(LAST_ORDER_KEY);
      return null;
    }
    return {
      orderRef: o.orderRef,
      persisted: Boolean(o.persisted),
      whatsappNumber: num,
      whatsappUrl: waUrl(num, o.message),
      message: o.message,
      at: o.at,
    };
  } catch {
    return null;
  }
}

const inputCls =
  'w-full rounded-xl border border-neutral-300 px-4 py-3 text-base outline-none focus:border-gold-500 bg-white';

// crypto.randomUUID() needs a secure context — localhost qualifies but
// http://<LAN-IP> doesn't. Fall back to a manual UUIDv4 so the server's
// uuid client_ref column always receives a valid value.
function uuid4(): string {
  if (typeof crypto !== 'undefined' && 'randomUUID' in crypto) {
    return crypto.randomUUID();
  }
  const rand =
    typeof crypto !== 'undefined' && 'getRandomValues' in crypto
      ? () => crypto.getRandomValues(new Uint8Array(1))[0]
      : () => Math.floor(Math.random() * 256);
  return '10000000-1000-4000-8000-100000000000'.replace(/[018]/g, (c) => {
    const n = +c;
    return (n ^ (rand() & (15 >> (n / 4)))).toString(16);
  });
}

export default function CheckoutSection({ deliveryAreas, settings }: Props) {
  const deliveryOn = settings.delivery_enabled !== 'false';
  const businessName = settings.business_name || BUSINESS_NAME;
  const items = useBasket();
  const [open, setOpen] = useState(false);
  const [prepared, setPrepared] = useState<PreparedOrder | null>(null);
  const [clientRef] = useState(uuid4);

  const [fulfilment, setFulfilment] = useState<'collection' | 'delivery'>('collection');
  const [area, setArea] = useState('');
  const [notes, setNotes] = useState('');

  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [reviewWarnings, setReviewWarnings] = useState<string[]>([]);
  const [copied, setCopied] = useState(false);

  // Restore a previously prepared order so the message can be reopened.
  useEffect(() => {
    const saved = restorePrepared();
    if (saved) setPrepared(saved);
  }, []);

  async function submit() {
    setError(null);
    setReviewWarnings([]);
    if (fulfilment === 'delivery' && area.trim().length < 2)
      return setError('Please enter your delivery area (neighbourhood and parish).');

    setSubmitting(true);
    try {
      const res = await fetch('/api/checkout', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({
          clientRef,
          customer: { notes: notes.trim() },
          fulfilment,
          deliveryArea: fulfilment === 'delivery' ? area.trim() : undefined,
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
            warnings.push(`"${item.name}" price changed to ${formatBds(line.unitPriceBds)}.`);
            patch.unitPriceBds = line.unitPriceBds;
          }
          if (line.maxQty === 0) {
            basket.remove(key);
            warnings.push(`"${item.name}" sold out and was removed.`);
            continue;
          }
          if (item.qty > line.maxQty)
            warnings.push(`"${item.name}" quantity reduced to ${line.maxQty}.`);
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

      const num = String(data.whatsappNumber ?? '').replace(/\D/g, '');
      if (num.length < 7) {
        setError(
          'Your order was saved, but the shop WhatsApp number is not configured — please call or message us directly.',
        );
        return;
      }
      const order: PreparedOrder = {
        orderRef: data.orderRef,
        persisted: data.persisted,
        whatsappNumber: num,
        whatsappUrl: waUrl(num, data.message),
        message: data.message,
        at: new Date().toISOString(),
      };
      localStorage.setItem(LAST_ORDER_KEY, JSON.stringify(order));
      setPrepared(order);
      window.open(order.whatsappUrl, '_blank', 'noopener');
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
              Your order is not confirmed until {businessName} replies through
              WhatsApp.
            </strong>{' '}
            Opening WhatsApp does not send your order — please press Send in the WhatsApp app.
          </p>
          <p className="mt-2 text-xs text-emerald-800">
            Earn Beauty Points on eligible purchases. Ask us how to join. No account
            required to shop.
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
          <h2 className="font-bold text-lg">Delivery or Collection?</h2>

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
                disabled={value === 'delivery' && !deliveryOn}
                onClick={() => setFulfilment(value)}
                className={`rounded-xl border-2 px-4 py-3 font-semibold text-sm disabled:opacity-40 disabled:cursor-not-allowed ${
                  fulfilment === value
                    ? 'border-gold-500 bg-gold-400/10 text-charcoal-900'
                    : 'border-neutral-300 text-neutral-600'
                }`}
              >
                {label}
                {value === 'delivery' && !deliveryOn && (
                  <span className="block text-[10px] font-normal">Currently unavailable</span>
                )}
              </button>
            ))}
          </div>

          {fulfilment === 'collection' && settings.collection_instructions && (
            <p className="rounded-lg bg-neutral-50 px-3 py-2 text-xs text-neutral-600">
              {settings.collection_instructions}
            </p>
          )}

          {fulfilment === 'delivery' && (
            <div>
              <label className="block text-sm font-semibold mb-1" htmlFor="delivery-area">
                Delivery Area *
              </label>
              <input
                id="delivery-area"
                className={inputCls}
                placeholder="e.g. Checker Hall, St. Lucy"
                value={area}
                onChange={(e) => setArea(e.target.value)}
                list="pl-delivery-areas"
                maxLength={160}
              />
              <datalist id="pl-delivery-areas">
                {deliveryAreas.map((a) => (
                  <option key={a.id} value={a.area} />
                ))}
              </datalist>
              {settings.delivery_note && (
                <p className="mt-1 text-xs text-neutral-500">{settings.delivery_note}</p>
              )}
            </div>
          )}

          <details>
            <summary className="text-sm text-neutral-500 cursor-pointer select-none">
              Add a note (optional)
            </summary>
            <textarea
              className={`${inputCls} min-h-20 mt-2`}
              placeholder="Anything we should know about your order?"
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              maxLength={500}
            />
          </details>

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
