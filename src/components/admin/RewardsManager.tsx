import { useEffect, useState } from 'react';

const INPUT =
  'w-full rounded-lg border border-neutral-300 bg-white px-3 py-2 text-sm text-neutral-900 outline-none focus:border-gold-500';
const BTN_PRIMARY =
  'rounded-full bg-charcoal-900 text-white font-semibold px-4 py-2 text-sm hover:bg-charcoal-700 disabled:opacity-40';
const BTN_SECONDARY =
  'rounded-full border border-charcoal-900/20 bg-white text-charcoal-900 font-semibold px-4 py-2 text-sm hover:bg-neutral-100 disabled:opacity-40';

interface Customer {
  id: string;
  claimed_phone: string | null;
  phone_e164: string | null;
  status: 'pending' | 'verified' | 'rejected' | 'withdrawn';
  consent_at: string;
  verified_at: string | null;
  created_at: string;
  balance: number;
}
interface ClaimToken {
  order_id: string;
  status: string;
  used_by_customer: string | null;
}
interface LedgerRow {
  id: number;
  order_id: string | null;
  event_key: string;
  entry_type: string;
  points: number;
  note: string | null;
  created_at: string;
}
interface Rule {
  key: string;
  value: unknown;
}

const EDITABLE_RULES: { key: string; label: string; hint: string }[] = [
  { key: 'earn_per_bds', label: 'Points per BDS $1', hint: 'Whole points are floored from the sale total' },
  { key: 'welcome_points', label: 'Welcome bonus', hint: 'Awarded once on first verified purchase' },
];
const FUTURE_RULES = ['redeem_rate', 'referral'];

export default function RewardsManager() {
  const [customers, setCustomers] = useState<Customer[]>([]);
  const [claims, setClaims] = useState<ClaimToken[]>([]);
  const [rules, setRules] = useState<Rule[]>([]);
  const [loading, setLoading] = useState(true);
  const [err, setErr] = useState('');
  const [msg, setMsg] = useState('');
  const [ledgerFor, setLedgerFor] = useState<string | null>(null);
  const [ledger, setLedger] = useState<LedgerRow[]>([]);
  const [adjustFor, setAdjustFor] = useState<string | null>(null);
  const [adjustPts, setAdjustPts] = useState('');
  const [adjustNote, setAdjustNote] = useState('');
  const [editPhone, setEditPhone] = useState<Record<string, string>>({});
  const [ruleEdits, setRuleEdits] = useState<Record<string, string>>({});
  const [mergeFor, setMergeFor] = useState<{ claimId: string; memberId: string } | null>(null);

  const load = async () => {
    setLoading(true);
    const res = await fetch('/api/admin/rewards');
    if (!res.ok) {
      setErr(res.status === 401 ? 'unauthorized' : 'load failed');
      setLoading(false);
      return;
    }
    const data = await res.json();
    setCustomers(data.customers ?? []);
    setClaims(data.claims ?? []);
    setRules(data.rules ?? []);
    setLoading(false);
  };
  useEffect(() => {
    load();
  }, []);

  const act = async (body: Record<string, unknown>): Promise<boolean> => {
    setErr('');
    setMsg('');
    const res = await fetch('/api/admin/rewards', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify(body),
    });
    const data = await res.json().catch(() => ({}));
    if (data?.error) {
      if (data.error === 'phone_in_use' && data.customer_id) {
        setMergeFor({ claimId: String(body.customerId ?? ''), memberId: data.customer_id });
        setErr('');
        return false;
      }
      setErr(
        data.error === 'invalid_phone'
            ? 'Enter a valid phone number.'
            : data.error === 'already_claimed' || data.error === 'already_linked'
              ? 'That order is already linked to a member.'
              : `Error: ${data.error}`,
      );
      return false;
    }
    if (data?.url) {
      setMsg(data.url);
      try {
        await navigator.clipboard.writeText(data.url);
        setMsg(`${data.url} — copied to clipboard`);
      } catch {
        /* clipboard unavailable — still show the URL */
      }
    }
    await load();
    return true;
  };

  const orderFor = (c: Customer) =>
    claims.find((t) => t.used_by_customer === c.id)?.order_id ?? null;

  const openLedger = async (id: string) => {
    setLedgerFor(id);
    const res = await fetch(`/api/admin/rewards?ledger=${id}`);
    const data = await res.json().catch(() => ({}));
    setLedger(data.ledger ?? []);
  };

  const pending = customers.filter((c) => c.status === 'pending');
  const members = customers.filter((c) => c.status === 'verified');
  const archived = customers.filter(
    (c) => c.status === 'rejected' || c.status === 'withdrawn' || c.status === 'merged',
  );

  if (loading) return <p className="text-sm text-neutral-500 py-8">Loading rewards…</p>;

  return (
    <div className="space-y-8">
      {err && <p className="rounded-lg bg-red-50 text-red-700 text-sm px-3 py-2">{err}</p>}
      {msg && (
        <p className="rounded-lg bg-emerald-50 text-emerald-800 text-sm px-3 py-2 break-all">{msg}</p>
      )}

      {/* Pending claims */}
      <section>
        <h2 className="text-base font-bold text-charcoal-900">
          Pending claims {pending.length > 0 && `(${pending.length})`}
        </h2>
        {pending.length === 0 && (
          <p className="mt-2 text-sm text-neutral-500">No claims awaiting verification.</p>
        )}
        <div className="mt-3 space-y-3">
          {pending.map((c) => (
            <div key={c.id} className="rounded-xl border border-neutral-200 bg-white p-4">
              <div className="flex flex-wrap items-baseline gap-x-3">
                <span className="font-semibold text-charcoal-900">{c.claimed_phone}</span>
                {orderFor(c) && (
                  <span className="text-xs text-neutral-500">order {orderFor(c)}</span>
                )}
                <span className="text-xs text-neutral-400">
                  claimed {new Date(c.created_at).toLocaleDateString()}
                </span>
              </div>
              <p className="mt-1 text-xs text-neutral-500">
                Check this number matches the WhatsApp chat, then approve.
              </p>
              <div className="mt-3 flex flex-col sm:flex-row gap-2">
                <input
                  className={`${INPUT} sm:max-w-56`}
                  placeholder="Verified number (optional fix)"
                  value={editPhone[c.id] ?? c.claimed_phone ?? ''}
                  onChange={(e) => setEditPhone({ ...editPhone, [c.id]: e.target.value })}
                />
                <button
                  className={BTN_PRIMARY}
                  onClick={() =>
                    act({ action: 'verify', customerId: c.id, approve: true, phone: editPhone[c.id] })
                  }
                >
                  Approve &amp; award points
                </button>
                <button
                  className={BTN_SECONDARY}
                  onClick={() => act({ action: 'verify', customerId: c.id, approve: false })}
                >
                  Reject
                </button>
              </div>
              {mergeFor?.claimId === c.id && (
                <div className="mt-3 rounded-lg border border-amber-300 bg-amber-50 p-3">
                  <p className="text-sm text-amber-900">
                    This number already belongs to verified member{' '}
                    <b>
                      {customers.find((m) => m.id === mergeFor.memberId)?.phone_e164 ?? '…'}
                    </b>
                    . Only link if the WhatsApp chat shows this is the same customer.
                  </p>
                  <div className="mt-2 flex flex-wrap gap-2">
                    <button
                      className={BTN_PRIMARY}
                      onClick={async () => {
                        if (
                          await act({
                            action: 'verify',
                            customerId: c.id,
                            approve: true,
                            existingCustomerId: mergeFor.memberId,
                          })
                        )
                          setMergeFor(null);
                      }}
                    >
                      Link to member{' '}
                      {customers.find((m) => m.id === mergeFor.memberId)?.phone_e164 ?? ''}
                    </button>
                    <button className={BTN_SECONDARY} onClick={() => setMergeFor(null)}>
                      Dismiss
                    </button>
                  </div>
                </div>
              )}
            </div>
          ))}
        </div>
      </section>

      {/* Members */}
      <section>
        <h2 className="text-base font-bold text-charcoal-900">Members ({members.length})</h2>
        <div className="mt-3 space-y-3">
          {members.map((c) => (
            <div key={c.id} className="rounded-xl border border-neutral-200 bg-white p-4">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <span className="font-semibold text-charcoal-900">{c.phone_e164}</span>
                  <span className="ml-3 text-xs text-neutral-400">
                    member since {c.verified_at ? new Date(c.verified_at).toLocaleDateString() : '—'}
                  </span>
                </div>
                <span className="text-lg font-bold text-gold-600">{c.balance} pts</span>
              </div>
              <div className="mt-3 flex flex-wrap gap-2">
                <button className={BTN_SECONDARY} onClick={() => openLedger(c.id)}>
                  History
                </button>
                <button
                  className={BTN_SECONDARY}
                  onClick={() => act({ action: 'view_link', customerId: c.id })}
                >
                  Balance link
                </button>
                <button
                  className={BTN_SECONDARY}
                  onClick={() =>
                    setAdjustFor(adjustFor === c.id ? null : c.id)
                  }
                >
                  Adjust
                </button>
                <button
                  className={`${BTN_SECONDARY} text-red-600 border-red-300`}
                  onClick={() => {
                    if (confirm('Withdraw this member? Their points history is kept but they stop earning.'))
                      act({ action: 'withdraw', customerId: c.id });
                  }}
                >
                  Withdraw
                </button>
              </div>
              {adjustFor === c.id && (
                <div className="mt-3 flex flex-col sm:flex-row gap-2">
                  <input
                    className={`${INPUT} sm:max-w-32`}
                    type="number"
                    placeholder="± points"
                    value={adjustPts}
                    onChange={(e) => setAdjustPts(e.target.value)}
                  />
                  <input
                    className={INPUT}
                    placeholder="Reason"
                    value={adjustNote}
                    onChange={(e) => setAdjustNote(e.target.value)}
                  />
                  <button
                    className={BTN_PRIMARY}
                    disabled={!adjustPts || !adjustNote.trim()}
                    onClick={async () => {
                      if (
                        await act({
                          action: 'adjust',
                          customerId: c.id,
                          points: Number(adjustPts),
                          note: adjustNote,
                        })
                      ) {
                        setAdjustFor(null);
                        setAdjustPts('');
                        setAdjustNote('');
                      }
                    }}
                  >
                    Save
                  </button>
                </div>
              )}
              {ledgerFor === c.id && (
                <div className="mt-3 rounded-lg bg-neutral-50 p-3">
                  {ledger.length === 0 && (
                    <p className="text-xs text-neutral-500">No points activity yet.</p>
                  )}
                  <ul className="space-y-1">
                    {ledger.map((l) => (
                      <li key={l.id} className="flex justify-between text-xs">
                        <span className="text-neutral-600">
                          {l.entry_type}
                          {l.order_id ? ` · ${l.order_id}` : ''}
                          {l.note ? ` · ${l.note}` : ''} ·{' '}
                          {new Date(l.created_at).toLocaleDateString()}
                        </span>
                        <span
                          className={`font-semibold ${l.points >= 0 ? 'text-emerald-700' : 'text-red-600'}`}
                        >
                          {l.points >= 0 ? '+' : ''}
                          {l.points}
                        </span>
                      </li>
                    ))}
                  </ul>
                </div>
              )}
            </div>
          ))}
        </div>
      </section>

      {/* Rules */}
      <section>
        <h2 className="text-base font-bold text-charcoal-900">Programme rules</h2>
        <div className="mt-3 space-y-3">
          {EDITABLE_RULES.map(({ key, label, hint }) => {
            const current = rules.find((r) => r.key === key);
            return (
              <div key={key} className="rounded-xl border border-neutral-200 bg-white p-4">
                <div className="flex flex-wrap items-center gap-2">
                  <span className="text-sm font-semibold text-charcoal-900 w-40">{label}</span>
                  <input
                    className={`${INPUT} max-w-28`}
                    type="number"
                    value={ruleEdits[key] ?? JSON.stringify(current?.value ?? '')}
                    onChange={(e) => setRuleEdits({ ...ruleEdits, [key]: e.target.value })}
                  />
                  <button
                    className={BTN_PRIMARY}
                    onClick={() =>
                      act({ action: 'update_rule', key, value: Number(ruleEdits[key] ?? current?.value) })
                    }
                  >
                    Save
                  </button>
                </div>
                <p className="mt-1 text-xs text-neutral-400">{hint} — existing points keep the rate they were earned at.</p>
              </div>
            );
          })}
          {FUTURE_RULES.map((key) => (
            <div key={key} className="rounded-xl border border-dashed border-neutral-200 bg-neutral-50 p-4">
              <p className="text-sm text-neutral-400">
                {key === 'redeem_rate' ? 'Redemption' : 'Referrals'} — coming in a later phase.
              </p>
            </div>
          ))}
        </div>
      </section>

      {/* Archived */}
      {archived.length > 0 && (
        <section>
          <h2 className="text-base font-bold text-charcoal-900">Rejected / withdrawn</h2>
          <ul className="mt-2 space-y-1">
            {archived.map((c) => (
              <li key={c.id} className="text-xs text-neutral-500">
                {c.claimed_phone ?? c.phone_e164 ?? '—'} · {c.status} ·{' '}
                {new Date(c.created_at).toLocaleDateString()}
              </li>
            ))}
          </ul>
        </section>
      )}
    </div>
  );
}
