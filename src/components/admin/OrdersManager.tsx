import { useCallback, useEffect, useMemo, useState } from 'react';
import { formatBds } from '../../lib/types';

const INPUT =
  'w-full rounded-lg border border-neutral-300 bg-white px-3 py-2 text-sm text-neutral-900 outline-none focus:border-gold-500';
const BTN_PRIMARY =
  'rounded-full bg-charcoal-900 text-white font-semibold px-4 py-2 text-sm hover:bg-charcoal-700 disabled:opacity-40';
const BTN_SECONDARY =
  'rounded-full border border-charcoal-900/20 bg-white text-charcoal-900 font-semibold px-4 py-2 text-sm hover:bg-neutral-100 disabled:opacity-40';
const CHIP = 'rounded-full px-2 py-0.5 text-[10px] font-bold';

interface OrderItem {
  productId?: string;
  variationId?: string | null;
  name: string;
  variantLabel?: string | null;
  qty: number;
  unitPriceBds: number;
}
interface SoldLine {
  idx: number;
  name: string;
  variantLabel?: string | null;
  qty: number;
  unitPriceBds: number;
}
interface DbOrder {
  id: string;
  status: string;
  fulfilment: string;
  delivery_area: string | null;
  delivery_fee_bds: number | null;
  notes: string | null;
  items: OrderItem[];
  subtotal_bds: number;
  total_bds: number | null;
  sold_items: SoldLine[] | null;
  sold_total_bds: number | null;
  rewards_customer_id: string | null;
  archived_at: string | null;
  confirmed_at: string | null;
  cancelled_at: string | null;
  cancel_reason: string | null;
  created_at: string;
}
interface DbEvent {
  id: number;
  event: string;
  details: Record<string, unknown> | null;
  created_at: string;
}

const STATUS_LABEL: Record<string, string> = {
  awaiting_confirmation: 'Awaiting',
  confirmed: 'Confirmed',
  partially_confirmed: 'Partial',
  ready_for_collection: 'Ready',
  out_for_delivery: 'Out for delivery',
  completed: 'Completed',
  cancelled: 'Cancelled',
  not_collected: 'Not collected',
  archived: 'Archived',
  restored: 'Restored',
};
const STATUS_CLS: Record<string, string> = {
  awaiting_confirmation: 'bg-amber-100 text-amber-800',
  confirmed: 'bg-emerald-100 text-emerald-800',
  partially_confirmed: 'bg-blue-100 text-blue-800',
  ready_for_collection: 'bg-indigo-100 text-indigo-800',
  out_for_delivery: 'bg-indigo-100 text-indigo-800',
  completed: 'bg-neutral-200 text-neutral-600',
  cancelled: 'bg-red-100 text-red-700',
  not_collected: 'bg-red-100 text-red-700',
};

const fmtDate = (s: string) =>
  new Date(s).toLocaleString('en-BB', { timeZone: 'America/Barbados' });

export default function OrdersManager() {
  const [orders, setOrders] = useState<DbOrder[] | null>(null);
  const [q, setQ] = useState('');
  const [status, setStatus] = useState('');
  const [fulfilment, setFulfilment] = useState('');
  const [openId, setOpenId] = useState<string | null>(null);
  const [error, setError] = useState('');

  const reload = useCallback(async () => {
    const sp = new URLSearchParams();
    if (q.trim()) sp.set('q', q.trim());
    if (status === '__archived') sp.set('archived', '1');
    else if (status) sp.set('status', status);
    if (fulfilment) sp.set('fulfilment', fulfilment);
    const res = await fetch(`/api/admin/orders?${sp}`);
    if (!res.ok) {
      setError('Could not load orders.');
      return;
    }
    setOrders(await res.json());
  }, [q, status, fulfilment]);

  useEffect(() => {
    reload().catch(() => setError('Could not load orders.'));
  }, [reload]);

  const pending = (orders ?? []).filter((o) => o.status === 'awaiting_confirmation');

  if (error)
    return <p className="rounded-xl border border-red-200 bg-red-50 p-4 text-sm text-red-600">{error}</p>;
  if (!orders) return <p className="text-sm text-neutral-500">Loading orders…</p>;

  const open = openId ? orders.find((o) => o.id === openId) : null;
  if (open) {
    return (
      <OrderDetail
        order={open}
        onBack={() => setOpenId(null)}
        onChanged={async () => {
          await reload();
        }}
      />
    );
  }

  return (
    <div className="space-y-4">
      {pending.length > 0 && (
        <p className="rounded-xl bg-amber-50 border border-amber-200 text-amber-800 text-sm px-4 py-2.5 font-semibold">
          {pending.length} order{pending.length === 1 ? '' : 's'} awaiting confirmation —{' '}
          {formatBds(pending.reduce((s, o) => s + Number(o.total_bds ?? o.subtotal_bds), 0))} pending value
        </p>
      )}
      <div className="flex flex-col gap-2 sm:flex-row">
        <input className={INPUT} placeholder="Search order ref…" value={q} onChange={(e) => setQ(e.target.value)} />
        <select className={INPUT} value={status} onChange={(e) => setStatus(e.target.value)}>
          <option value="">All statuses</option>
          {Object.entries(STATUS_LABEL).map(([v, l]) => (
            <option key={v} value={v}>{l}</option>
          ))}
          <option value="__archived">Archived</option>
        </select>
        <select className={INPUT} value={fulfilment} onChange={(e) => setFulfilment(e.target.value)}>
          <option value="">All fulfilment</option>
          <option value="collection">Collection</option>
          <option value="delivery">Delivery</option>
        </select>
      </div>

      {orders.length === 0 && <p className="text-sm text-neutral-500">No orders found.</p>}
      <ul className="space-y-3">
        {orders.map((o) => (
          <li key={o.id}>
            <button
              className="w-full text-left bg-white rounded-2xl shadow-sm p-4 hover:shadow-md transition-shadow"
              onClick={() => setOpenId(o.id)}
            >
              <div className="flex items-center gap-2 flex-wrap">
                <span className="font-bold text-neutral-900">{o.id}</span>
                <span className={`${CHIP} ${STATUS_CLS[o.status] ?? 'bg-neutral-200'}`}>
                  {STATUS_LABEL[o.status] ?? o.status}
                </span>
                <span className={`${CHIP} ${o.fulfilment === 'delivery' ? 'bg-blue-50 text-blue-700' : 'bg-neutral-100 text-neutral-600'}`}>
                  {o.fulfilment === 'delivery' ? 'Delivery' : 'Collection'}
                </span>
              </div>
              <p className="mt-1 text-sm text-neutral-600">
                {o.items.map((i) => `${i.qty}× ${i.name}`).join(', ')}
              </p>
              <div className="mt-1 flex justify-between text-sm">
                <span className="text-neutral-500">{fmtDate(o.created_at)}</span>
                <span className="font-semibold">
                  {o.sold_total_bds != null
                    ? `${formatBds(Number(o.sold_total_bds))} sold`
                    : o.total_bds != null
                      ? formatBds(Number(o.total_bds))
                      : `${formatBds(Number(o.subtotal_bds))} + fee TBC`}
                </span>
              </div>
            </button>
          </li>
        ))}
      </ul>
    </div>
  );
}

// ----------------------------------------------------------------------

function OrderDetail({
  order,
  onBack,
  onChanged,
}: {
  order: DbOrder;
  onBack: () => void;
  onChanged: () => Promise<void>;
}) {
  const [sold, setSold] = useState<number[]>(() =>
    order.items.map((_, i) => order.sold_items?.find((s) => s.idx === i)?.qty ?? 0),
  );
  const [events, setEvents] = useState<DbEvent[] | null>(null);
  const [confirming, setConfirming] = useState<'confirm' | 'correct' | null>(null);
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState('');
  const [editing, setEditing] = useState(false);
  const [claimUrl, setClaimUrl] = useState('');
  const [members, setMembers] = useState<{ id: string; phone_e164: string | null }[] | null>(null);
  const [linkSel, setLinkSel] = useState('');
  const [linkedPhone, setLinkedPhone] = useState('');

  useEffect(() => {
    fetch(`/api/admin/orders/${order.id}`)
      .then((r) => (r.ok ? r.json() : null))
      .then((d) => d && setEvents(d.events))
      .catch(() => {});
  }, [order.id, order.status]);

  const isAwaiting = order.status === 'awaiting_confirmation';
  const isConfirmed =
    order.status === 'confirmed' ||
    order.status === 'partially_confirmed' ||
    order.status === 'ready_for_collection' ||
    order.status === 'out_for_delivery';
  const isTerminal = ['completed', 'cancelled', 'not_collected'].includes(order.status);

  const soldLookup = useMemo(() => {
    const m = new Map<number, number>();
    for (const s of order.sold_items ?? []) m.set(s.idx, s.qty);
    return m;
  }, [order.sold_items]);

  const selectedTotal = order.items.reduce((s, it, i) => s + sold[i] * it.unitPriceBds, 0);
  const anySelected = sold.some((n) => n > 0);

  async function post(payload: Record<string, unknown>) {
    setBusy(true);
    setMsg('');
    const res = await fetch(`/api/admin/orders/${order.id}`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify(payload),
    });
    const data = await res.json().catch(() => null);
    setBusy(false);
    if (!res.ok) {
      setMsg(
        data?.error === 'insufficient_stock'
          ? `Not enough stock: ${data.message}`
          : data?.error === 'already_confirmed'
            ? 'This order was already confirmed — refresh the list.'
            : (data?.message ?? 'Action failed.'),
      );
      return false;
    }
    setConfirming(null);
    setEditing(false);
    await onChanged();
    return true;
  }

  const soldPayload = () => ({
    sold: order.items.map((_, i) => ({ idx: i, qty: sold[i] })),
  });

  const loadMembers = async () => {
    if (members) return;
    const res = await fetch('/api/admin/rewards');
    const data = await res.json().catch(() => ({}));
    const list = (data.customers ?? []).filter(
      (c: { status: string }) => c.status === 'verified',
    );
    setMembers(list);
    const linked = list.find(
      (c: { id: string }) => c.id === order.rewards_customer_id,
    );
    if (linked?.phone_e164) setLinkedPhone(linked.phone_e164);
  };

  useEffect(() => {
    if (order.rewards_customer_id) loadMembers();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [order.rewards_customer_id]);

  const rewardsAct = async (body: Record<string, unknown>) => {
    setBusy(true);
    setMsg('');
    setClaimUrl('');
    const res = await fetch('/api/admin/rewards', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify(body),
    });
    const data = await res.json().catch(() => ({}));
    setBusy(false);
    if (data?.error) {
      setMsg(data.error === 'already_linked' ? 'This order is already linked.' : `Error: ${data.error}`);
      return;
    }
    if (data?.url) {
      setClaimUrl(data.url);
      try {
        await navigator.clipboard.writeText(data.url);
      } catch {
        /* clipboard unavailable — URL stays visible for manual copy */
      }
    }
    await onChanged();
  };

  return (
    <div className="space-y-4">
      <button className="text-sm font-semibold text-gold-500" onClick={onBack}>← All orders</button>

      <div className="bg-white rounded-2xl shadow-sm p-4 space-y-2">
        <div className="flex items-center gap-2 flex-wrap">
          <h2 className="font-bold text-lg">{order.id}</h2>
          <span className={`${CHIP} ${STATUS_CLS[order.status]}`}>{STATUS_LABEL[order.status]}</span>
          <span className={`${CHIP} ${order.fulfilment === 'delivery' ? 'bg-blue-50 text-blue-700' : 'bg-neutral-100 text-neutral-600'}`}>
            {order.fulfilment === 'delivery' ? `Delivery — ${order.delivery_area ?? ''}` : 'Collection'}
          </span>
          {order.archived_at && (
            <span className={`${CHIP} bg-neutral-200 text-neutral-600`}>Archived</span>
          )}
        </div>
        <p className="text-sm text-neutral-500">Placed {fmtDate(order.created_at)}</p>
        {order.notes && <p className="text-sm rounded-lg bg-neutral-50 p-2">Note: {order.notes}</p>}
        {order.cancel_reason && (
          <p className="text-sm text-red-600">Reason: {order.cancel_reason}</p>
        )}
      </div>

      {/* Items */}
      <div className="bg-white rounded-2xl shadow-sm p-4 space-y-3">
        <h3 className="font-semibold">Items</h3>
        {order.items.map((it, i) => {
          const soldQty = soldLookup.get(i);
          return (
            <div key={i} className="rounded-lg border border-neutral-200 p-3 space-y-2">
              <div className="flex justify-between gap-2">
                <p className="text-sm font-semibold">
                  {it.name}
                  {it.variantLabel && <span className="block text-xs font-normal text-neutral-500">{it.variantLabel}</span>}
                </p>
                <p className="text-sm">{it.qty} × {formatBds(it.unitPriceBds)}</p>
              </div>
              {(isAwaiting || editing) ? (
                <div className="flex items-center gap-2">
                  <span className="text-xs text-neutral-500">Sold:</span>
                  <div className="flex items-center rounded-lg border border-neutral-300">
                    <button className="px-3 py-1.5 text-lg" onClick={() => setSold((s) => s.map((n, j) => (j === i ? Math.max(0, n - 1) : n)))}>−</button>
                    <span className="w-8 text-center font-bold">{sold[i]}</span>
                    <button className="px-3 py-1.5 text-lg" onClick={() => setSold((s) => s.map((n, j) => (j === i ? Math.min(it.qty, n + 1) : n)))}>+</button>
                  </div>
                  <span className="text-xs text-neutral-400">of {it.qty}</span>
                </div>
              ) : soldQty != null ? (
                <p className="text-xs text-neutral-500">
                  Sold: <b className="text-emerald-700">{soldQty}</b>
                  {soldQty < it.qty && <span className="text-neutral-400"> · {it.qty - soldQty} not sold</span>}
                  {' — '}{formatBds(soldQty * it.unitPriceBds)}
                </p>
              ) : null}
            </div>
          );
        })}
        <div className="flex justify-between text-sm pt-1">
          <span>Order subtotal: <b>{formatBds(Number(order.subtotal_bds))}</b></span>
          <span>
            Delivery fee:{' '}
            {order.fulfilment === 'delivery'
              ? order.delivery_fee_bds != null
                ? formatBds(Number(order.delivery_fee_bds))
                : 'TBC'
              : '—'}
          </span>
        </div>
        {order.sold_total_bds != null && (
          <p className="text-sm font-bold text-emerald-700">
            Recorded sale: {formatBds(Number(order.sold_total_bds))}
          </p>
        )}
      </div>

      {msg && <p className="rounded-xl bg-red-50 border border-red-200 text-red-700 text-sm px-4 py-2.5">{msg}</p>}

      {/* Rewards */}
      {order.sold_items != null && (
        <div className="bg-white rounded-2xl shadow-sm p-4 space-y-3">
          <h3 className="font-semibold">Rewards</h3>
          {order.rewards_customer_id ? (
            <p className="text-sm text-neutral-600">
              Linked to member <b>{linkedPhone || '…'}</b> — points earned automatically.
            </p>
          ) : (
            <>
              <div className="flex flex-wrap gap-2">
                <button
                  className={BTN_SECONDARY}
                  disabled={busy || isTerminal}
                  onClick={() => rewardsAct({ action: 'claim_link', orderId: order.id })}
                >
                  Create claim link
                </button>
              </div>
              {claimUrl && (
                <p className="break-all rounded-lg bg-emerald-50 px-3 py-2 text-xs text-emerald-800">
                  {claimUrl} — send this to the customer on WhatsApp.
                </p>
              )}
              <div className="flex gap-2">
                <select
                  className={`${INPUT} flex-1`}
                  value={linkSel}
                  onFocus={loadMembers}
                  onChange={(e) => setLinkSel(e.target.value)}
                >
                  <option value="">Link to existing member…</option>
                  {(members ?? []).map((m) => (
                    <option key={m.id} value={m.id}>{m.phone_e164}</option>
                  ))}
                </select>
                <button
                  className={BTN_SECONDARY}
                  disabled={busy || !linkSel || isTerminal}
                  onClick={() =>
                    rewardsAct({ action: 'link', orderId: order.id, customerId: linkSel })
                  }
                >
                  Link
                </button>
              </div>
            </>
          )}
        </div>
      )}

      {/* Actions */}
      {isAwaiting && !editing && (
        <div className="bg-white rounded-2xl shadow-sm p-4 space-y-3">
          <h3 className="font-semibold">Confirm sale</h3>
          <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
            <button
              className={BTN_PRIMARY}
              onClick={() => {
                setSold(order.items.map((i) => i.qty));
                setConfirming('confirm');
              }}
            >
              Confirm Entire Order — {formatBds(Number(order.subtotal_bds))}
            </button>
            <button
              className={BTN_SECONDARY}
              disabled={!anySelected}
              onClick={() => setConfirming('confirm')}
            >
              Confirm Selected Items Sold — {formatBds(selectedTotal)}
            </button>
          </div>
          <p className="text-xs text-neutral-500">Use − / + above to set how many of each item were actually sold.</p>
        </div>
      )}

      {isConfirmed && !editing && (
        <div className="bg-white rounded-2xl shadow-sm p-4 space-y-3">
          <h3 className="font-semibold">Fulfilment</h3>
          <div className="flex flex-wrap gap-2">
            {order.fulfilment === 'collection' && order.status !== 'ready_for_collection' && (
              <button className={BTN_SECONDARY} disabled={busy} onClick={() => post({ action: 'status', status: 'ready_for_collection' })}>
                Ready for Collection
              </button>
            )}
            {order.fulfilment === 'delivery' && order.status !== 'out_for_delivery' && (
              <button className={BTN_SECONDARY} disabled={busy} onClick={() => post({ action: 'status', status: 'out_for_delivery' })}>
                Out for Delivery
              </button>
            )}
            <button className={BTN_PRIMARY} disabled={busy} onClick={() => post({ action: 'status', status: 'completed' })}>
              Mark Completed
            </button>
            <button className={BTN_SECONDARY} onClick={() => { setEditing(true); setSold(order.items.map((_, i) => soldLookup.get(i) ?? 0)); }}>
              Correct Sale
            </button>
          </div>
        </div>
      )}

      {editing && (
        <div className="bg-white rounded-2xl shadow-sm p-4 space-y-3 border-2 border-gold-400">
          <h3 className="font-semibold">Correct sale — new total {formatBds(selectedTotal)}</h3>
          <div className="flex flex-wrap gap-2">
            <button className={BTN_PRIMARY} disabled={busy} onClick={() => setConfirming('correct')}>
              Save Correction
            </button>
            <button className={BTN_SECONDARY} onClick={() => setEditing(false)}>Cancel</button>
          </div>
          <p className="text-xs text-neutral-500">Set all quantities to 0 to reverse the entire sale (stock is restored).</p>
        </div>
      )}

      {isTerminal && !order.archived_at && (
        <div className="flex flex-wrap gap-2">
          <button
            className="rounded-full px-4 py-2 text-sm font-semibold text-neutral-500 hover:bg-neutral-100"
            disabled={busy}
            onClick={() => post({ action: 'archive' })}
          >
            Archive Order
          </button>
        </div>
      )}
      {order.archived_at && (
        <div className="flex flex-wrap gap-2">
          <button
            className="rounded-full px-4 py-2 text-sm font-semibold text-gold-600 hover:bg-gold-50"
            disabled={busy}
            onClick={() => post({ action: 'restore' })}
          >
            Restore Order
          </button>
        </div>
      )}
      {!isTerminal && (
        <div className="flex flex-wrap gap-2">
          <button
            className="rounded-full px-4 py-2 text-sm font-semibold text-red-600 hover:bg-red-50"
            disabled={busy}
            onClick={() => {
              const reason = prompt('Cancel reason (optional):') ?? '';
              post({ action: 'status', status: 'cancelled', reason });
            }}
          >
            Cancel Order
          </button>
          {isConfirmed && order.fulfilment === 'collection' && (
            <button
              className="rounded-full px-4 py-2 text-sm font-semibold text-red-600 hover:bg-red-50"
              disabled={busy}
              onClick={() => post({ action: 'status', status: 'not_collected', reason: 'Customer did not collect' })}
            >
              Not Collected
            </button>
          )}
        </div>
      )}

      {/* Audit history */}
      {events && events.length > 0 && (
        <details className="bg-white rounded-2xl shadow-sm p-4">
          <summary className="font-semibold text-sm cursor-pointer">History ({events.length})</summary>
          <ul className="mt-2 space-y-1 text-xs text-neutral-600">
            {events.map((e) => (
              <li key={e.id} className="flex justify-between gap-2">
                <span className="font-semibold">{STATUS_LABEL[e.event] ?? e.event}</span>
                <span>{fmtDate(e.created_at)}</span>
              </li>
            ))}
          </ul>
        </details>
      )}

      {/* Confirmation summary modal */}
      {confirming && (
        <div className="fixed inset-0 z-50 flex items-end justify-center bg-neutral-900/40 p-4 sm:items-center" onClick={() => setConfirming(null)}>
          <div className="bg-white rounded-2xl shadow-sm p-4 w-full max-w-sm space-y-3" onClick={(e) => e.stopPropagation()}>
            <h3 className="font-bold">
              {confirming === 'confirm' ? 'Confirm sale' : 'Save correction'} — {order.id}
            </h3>
            <ul className="text-sm space-y-1">
              {order.items.map((it, i) =>
                sold[i] > 0 ? (
                  <li key={i} className="flex justify-between">
                    <span>{sold[i]} × {it.name}{it.variantLabel ? ` (${it.variantLabel})` : ''}</span>
                    <span>{formatBds(sold[i] * it.unitPriceBds)}</span>
                  </li>
                ) : null,
              )}
              {order.items.some((_, i) => sold[i] === 0) && (
                <li className="text-neutral-400 text-xs">
                  Not sold: {order.items.filter((_, i) => sold[i] === 0).map((i) => i.name).join(', ')}
                </li>
              )}
            </ul>
            <p className="font-bold">Sale total: {formatBds(selectedTotal)}</p>
            <p className="text-xs text-neutral-500">
              Stock will be deducted for these quantities only. This cannot be done twice.
            </p>
            <div className="flex gap-2">
              <button
                className={`${BTN_PRIMARY} flex-1`}
                disabled={busy || selectedTotal <= 0}
                onClick={() => post({ action: confirming, ...soldPayload() })}
              >
                {busy ? 'Saving…' : 'Yes, record sale'}
              </button>
              <button className={BTN_SECONDARY} onClick={() => setConfirming(null)}>Back</button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
