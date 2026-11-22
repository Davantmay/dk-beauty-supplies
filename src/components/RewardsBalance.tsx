import { useEffect, useState } from 'react';

interface Balance {
  ok?: boolean;
  error?: string;
  balance?: number;
  member_since?: string;
}

export default function RewardsBalance({ token }: { token: string }) {
  const [data, setData] = useState<Balance | null>(null);

  useEffect(() => {
    fetch(`/api/rewards/balance/${encodeURIComponent(token)}`)
      .then((r) => r.json())
      .then(setData)
      .catch(() => setData({ error: 'invalid' }));
  }, [token]);

  if (!data) return <p className="text-sm text-neutral-500 text-center py-12">Loading…</p>;

  if (!data.ok) {
    return (
      <div className="rounded-2xl border border-neutral-200 bg-white p-6 text-center">
        <h1 className="text-lg font-bold text-charcoal-900">Link not valid</h1>
        <p className="mt-2 text-sm text-neutral-600">
          This balance link is invalid, expired or has been replaced. Ask us to send you a new one
          on WhatsApp.
        </p>
      </div>
    );
  }

  return (
    <div className="rounded-2xl border border-neutral-200 bg-white p-6 text-center">
      <p className="text-xs font-semibold uppercase tracking-wide text-neutral-500">
        Beauty Points balance
      </p>
      <p className="mt-2 text-4xl font-bold text-gold-600">{data.balance}</p>
      <p className="mt-2 text-sm text-neutral-600">
        {data.member_since
          ? `Member since ${new Date(data.member_since).toLocaleDateString()}`
          : null}
      </p>
      <p className="mt-4 text-xs text-neutral-400">
        Points are earned on confirmed purchases. Message us on WhatsApp to check how to use them.
      </p>
    </div>
  );
}
