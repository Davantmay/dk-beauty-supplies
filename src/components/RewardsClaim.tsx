import { useEffect, useState } from 'react';

const INPUT =
  'w-full rounded-lg border border-neutral-300 bg-white px-3 py-2 text-sm text-neutral-900 outline-none focus:border-gold-500';
const BTN_PRIMARY =
  'rounded-full bg-charcoal-900 text-white font-semibold px-4 py-2 text-sm hover:bg-charcoal-700 disabled:opacity-40';

const CONSENT_VERSION = 'v1';

interface Info {
  ok?: boolean;
  error?: string;
  order_ref?: string;
  points_available?: number;
  expires_at?: string;
}

export default function RewardsClaim({ token }: { token: string }) {
  const [info, setInfo] = useState<Info | null>(null);
  const [phone, setPhone] = useState('');
  const [consent, setConsent] = useState(false);
  const [busy, setBusy] = useState(false);
  const [done, setDone] = useState(false);
  const [err, setErr] = useState('');

  useEffect(() => {
    fetch(`/api/rewards/claim?token=${encodeURIComponent(token)}`)
      .then((r) => r.json())
      .then(setInfo)
      .catch(() => setInfo({ error: 'invalid' }));
  }, [token]);

  const submit = async () => {
    setBusy(true);
    setErr('');
    try {
      const res = await fetch('/api/rewards/claim', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ token, phone, consentVersion: CONSENT_VERSION }),
      });
      const data = await res.json();
      if (data?.ok) setDone(true);
      else if (data?.error === 'already_claimed') setErr('These rewards have already been claimed.');
      else if (data?.error === 'invalid_phone')
        setErr('Please enter a valid WhatsApp phone number.');
      else if (data?.error === 'order_not_ready') setErr('This order is not ready for rewards yet.');
      else setErr('This rewards link is invalid or has expired.');
    } catch {
      setErr('Something went wrong — please try again.');
    } finally {
      setBusy(false);
    }
  };

  if (!info) return <p className="text-sm text-neutral-500 text-center py-12">Loading…</p>;

  if (done) {
    return (
      <div className="rounded-2xl border border-neutral-200 bg-white p-6 text-center">
        <h1 className="text-lg font-bold text-charcoal-900">Request received!</h1>
        <p className="mt-2 text-sm text-neutral-600">
          We'll confirm your Beauty Rewards membership shortly — your points will be
          added once the shop verifies your WhatsApp number.
        </p>
      </div>
    );
  }

  if (!info.ok) {
    return (
      <div className="rounded-2xl border border-neutral-200 bg-white p-6 text-center">
        <h1 className="text-lg font-bold text-charcoal-900">Link not valid</h1>
        <p className="mt-2 text-sm text-neutral-600">
          This rewards link is invalid, expired or has already been used. If you think
          this is a mistake, please message us on WhatsApp.
        </p>
      </div>
    );
  }

  return (
    <div className="rounded-2xl border border-neutral-200 bg-white p-6">
      <h1 className="text-lg font-bold text-charcoal-900">Join Beauty Rewards</h1>
      <p className="mt-2 text-sm text-neutral-600">
        Earn <span className="font-semibold text-gold-600">{info.points_available} points</span>{' '}
        plus a welcome bonus on order {info.order_ref}.
      </p>

      <label className="block text-xs font-semibold uppercase tracking-wide text-neutral-500 mt-5 mb-1">
        Your WhatsApp number
      </label>
      <input
        className={INPUT}
        type="tel"
        placeholder="e.g. 246 555 1234"
        value={phone}
        onChange={(e) => setPhone(e.target.value)}
      />
      <p className="mt-1 text-xs text-neutral-400">
        The shop will confirm this number matches your WhatsApp chat before points are added.
      </p>

      <label className="mt-4 flex items-start gap-2 text-sm text-neutral-700">
        <input
          type="checkbox"
          className="mt-0.5"
          checked={consent}
          onChange={(e) => setConsent(e.target.checked)}
        />
        <span>
          I'd like to join Beauty Rewards. I agree that the shop can link my WhatsApp number to my
          points. I can leave the programme at any time.
        </span>
      </label>

      {err && <p className="mt-3 text-sm text-red-600">{err}</p>}

      <button
        className={`${BTN_PRIMARY} mt-5 w-full`}
        disabled={busy || !consent || phone.trim().length < 7}
        onClick={submit}
      >
        {busy ? 'Joining…' : 'Claim my points'}
      </button>
    </div>
  );
}
