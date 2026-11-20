import { useEffect, useState } from 'react';

const INPUT =
  'w-full rounded-lg border border-neutral-300 bg-white px-3 py-2 text-sm text-neutral-900 outline-none focus:border-gold-500';

interface DbCategory {
  id: string;
  name: string;
  slug: string;
  sort_order: number;
  hidden: boolean;
}

export default function CategoryManager() {
  const [cats, setCats] = useState<DbCategory[] | null>(null);
  const [name, setName] = useState('');
  const [error, setError] = useState('');

  async function reload() {
    const res = await fetch('/api/admin/categories');
    if (!res.ok) {
      setError('Could not load categories.');
      return;
    }
    setCats(await res.json());
  }
  useEffect(() => {
    reload();
  }, []);

  async function patch(id: string, body: Record<string, unknown>) {
    const res = await fetch(`/api/admin/categories/${id}`, {
      method: 'PATCH',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify(body),
    });
    if (!res.ok) {
      const d = await res.json().catch(() => null);
      setError(d?.error ?? 'Update failed.');
    }
    await reload();
  }

  async function move(c: DbCategory, dir: -1 | 1) {
    if (!cats) return;
    const idx = cats.findIndex((x) => x.id === c.id);
    const other = cats[idx + dir];
    if (!other) return;
    await patch(c.id, { sort_order: other.sort_order });
    await patch(other.id, { sort_order: c.sort_order });
  }

  async function rename(c: DbCategory) {
    const next = prompt('New category name:', c.name);
    if (next && next.trim() && next.trim() !== c.name) {
      await patch(c.id, { name: next.trim() });
    }
  }

  async function add(e: React.FormEvent) {
    e.preventDefault();
    if (!name.trim()) return;
    const res = await fetch('/api/admin/categories', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ name: name.trim() }),
    });
    if (!res.ok) {
      const d = await res.json().catch(() => null);
      setError(d?.error ?? 'Could not add category.');
    } else {
      setName('');
    }
    await reload();
  }

  async function remove(c: DbCategory) {
    if (!confirm(`Delete "${c.name}"? Products in it must be moved first.`)) return;
    const res = await fetch(`/api/admin/categories/${c.id}`, { method: 'DELETE' });
    if (!res.ok) {
      const d = await res.json().catch(() => null);
      setError(d?.error ?? 'Delete failed.');
    }
    await reload();
  }

  if (error && !cats)
    return <p className="rounded-xl border border-red-200 bg-red-50 p-4 text-sm text-red-600">{error}</p>;
  if (!cats) return <p className="text-sm text-neutral-500">Loading…</p>;

  return (
    <div className="space-y-4">
      <a href="/admin/products" className="text-sm font-semibold text-gold-500">← Products</a>
      <form onSubmit={add} className="flex gap-2">
        <input className={INPUT} placeholder="New category name" value={name} onChange={(e) => setName(e.target.value)} />
        <button className="rounded-full bg-charcoal-900 text-white font-semibold px-4 py-2 text-sm hover:bg-charcoal-700 shrink-0">Add</button>
      </form>
      {error && <p className="text-sm text-red-600">{error}</p>}
      <ul className="space-y-2">
        {cats.map((c, i) => (
          <li key={c.id} className="bg-white rounded-2xl shadow-sm p-4 flex items-center gap-2">
            <div className="flex flex-col">
              <button className="px-1 text-neutral-400 hover:text-neutral-900 disabled:opacity-30" disabled={i === 0} onClick={() => move(c, -1)}>▲</button>
              <button className="px-1 text-neutral-400 hover:text-neutral-900 disabled:opacity-30" disabled={i === cats.length - 1} onClick={() => move(c, 1)}>▼</button>
            </div>
            <div className="min-w-0 flex-1">
              <p className="truncate font-semibold text-neutral-900">
                {c.name}
                {c.hidden && <span className="rounded-full px-2 py-0.5 text-[10px] font-bold ml-2 bg-neutral-100 text-neutral-500">Inactive</span>}
              </p>
              <p className="text-xs text-neutral-400">/{c.slug}</p>
            </div>
            <button className="rounded-lg px-3 py-2 text-sm hover:bg-neutral-100" onClick={() => rename(c)}>Rename</button>
            <button
              className="rounded-lg px-3 py-2 text-sm hover:bg-neutral-100"
              onClick={() => patch(c.id, { hidden: !c.hidden })}
            >
              {c.hidden ? 'Activate' : 'Deactivate'}
            </button>
            <button className="rounded-lg px-3 py-2 text-sm text-red-600 hover:bg-red-50" onClick={() => remove(c)}>Delete</button>
          </li>
        ))}
      </ul>
    </div>
  );
}
