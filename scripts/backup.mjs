// Manual Supabase backup — schema snapshot + full data dump + storage objects.
// Usage: node scripts/backup.mjs
// Reads .env (URL + service key, never printed). Writes to a dated folder on
// the Desktop OUTSIDE the git repo.
import { readFileSync, writeFileSync, mkdirSync, existsSync } from 'node:fs';
import { execSync } from 'node:child_process';
import { join } from 'node:path';
import { homedir } from 'node:os';

const env = Object.fromEntries(
  readFileSync('.env', 'utf8')
    .split('\n')
    .filter((l) => l.includes('=') && !l.startsWith('#'))
    .map((l) => l.split('=').map((s) => s.trim())),
);
const URL_ = env.PUBLIC_SUPABASE_URL;
const SVC = env.SUPABASE_SERVICE_ROLE_KEY;
if (!URL_ || !SVC) {
  console.error('Missing PUBLIC_SUPABASE_URL / SUPABASE_SERVICE_ROLE_KEY in .env');
  process.exit(1);
}

const stamp = new Date().toISOString().slice(0, 19).replace(/[:T]/g, '-');
const DEST = join(homedir(), 'Desktop', 'Parish Land Backup', `backup-${stamp}`);
mkdirSync(join(DEST, 'data'), { recursive: true });
mkdirSync(join(DEST, 'storage', 'product-images'), { recursive: true });
console.log('Destination:', DEST);

const h = { apikey: SVC, Authorization: `Bearer ${SVC}` };
const manifest = { created_at: new Date().toISOString(), tables: {}, files: [] };

// --- 1. Schema snapshot (pre-migration committed version) -------------------
try {
  const schema = execSync('git show HEAD:db/schema.sql', { encoding: 'utf8' });
  writeFileSync(join(DEST, 'schema.sql'), schema);
  const mig = execSync('git ls-tree -r --name-only HEAD db/migrations', { encoding: 'utf8' })
    .split('\n').filter(Boolean);
  mkdirSync(join(DEST, 'migrations'), { recursive: true });
  for (const m of mig) {
    writeFileSync(join(DEST, 'migrations', m.split('/').pop()), execSync(`git show HEAD:${m}`, { encoding: 'utf8' }));
  }
  manifest.files.push('schema.sql', ...mig.map((m) => 'migrations/' + m.split('/').pop()));
  console.log(`schema.sql + ${mig.length} migration(s) snapshotted from HEAD`);
} catch (e) {
  console.error('SCHEMA SNAPSHOT FAILED:', e.message);
  process.exit(1);
}

// --- 2. Table data ----------------------------------------------------------
const TABLES = [
  'categories', 'products', 'product_variations', 'product_images',
  'product_costs', 'stock_adjustments', 'delivery_areas', 'settings',
  'orders', 'order_events', 'admin_users',
];
for (const t of TABLES) {
  const r = await fetch(`${URL_}/rest/v1/${t}?select=*&limit=100000`, { headers: h });
  if (!r.ok) {
    console.error(`FAILED table ${t}: ${r.status}`);
    process.exit(1);
  }
  const rows = await r.json();
  writeFileSync(join(DEST, 'data', `${t}.json`), JSON.stringify(rows, null, 2));
  manifest.tables[t] = rows.length;
  console.log(`  ${t}: ${rows.length} rows`);
}

// --- 3. Auth users (emails/ids — needed to re-link admin_users) -------------
{
  const users = [];
  for (let page = 1; ; page++) {
    const r = await fetch(`${URL_}/auth/v1/admin/users?page=${page}&per_page=50`, { headers: h });
    if (!r.ok) { console.error('FAILED auth users:', r.status); process.exit(1); }
    const batch = (await r.json()).users ?? [];
    users.push(...batch.map((u) => ({ id: u.id, email: u.email, created_at: u.created_at })));
    if (batch.length < 50) break;
  }
  writeFileSync(join(DEST, 'auth-users.json'), JSON.stringify(users, null, 2));
  manifest.auth_users = users.length;
  console.log(`  auth users: ${users.length}`);
}

// --- 4. Storage objects (product-images bucket) ------------------------------
{
  const list = async (prefix = '') => {
    const r = await fetch(`${URL_}/storage/v1/object/list/product-images`, {
      method: 'POST', headers: { ...h, 'content-type': 'application/json' },
      body: JSON.stringify({ prefix, limit: 1000 }),
    });
    if (!r.ok) return [];
    return r.json();
  };
  const keys = [];
  const walk = async (prefix) => {
    for (const it of await list(prefix)) {
      if (!it.name) continue;
      if (it.id == null) await walk(prefix ? `${prefix}/${it.name}` : it.name); // folder
      else keys.push(prefix ? `${prefix}/${it.name}` : it.name);
    }
  };
  await walk('');
  let downloaded = 0;
  for (const key of keys) {
    const r = await fetch(`${URL_}/storage/v1/object/product-images/${key}`, { headers: h });
    if (!r.ok) { console.error(`  FAILED download ${key}: ${r.status}`); continue; }
    const buf = Buffer.from(await r.arrayBuffer());
    const dest = join(DEST, 'storage', 'product-images', key);
    mkdirSync(join(dest, '..'), { recursive: true });
    writeFileSync(dest, buf);
    downloaded++;
  }
  manifest.storage_objects = downloaded;
  console.log(`  storage objects downloaded: ${downloaded}`);
}

// --- 5. Manifest + validation ------------------------------------------------
writeFileSync(join(DEST, 'manifest.json'), JSON.stringify(manifest, null, 2));

let problems = [];
for (const t of TABLES) {
  const f = join(DEST, 'data', `${t}.json`);
  if (!existsSync(f)) problems.push(`missing ${t}.json`);
  else if (!JSON.parse(readFileSync(f, 'utf8').trim() || '[]').length && t !== 'stock_adjustments')
    problems.push(`${t}.json empty`);
}
if (problems.length) {
  console.log('VALIDATION WARNINGS:', problems.join('; '));
} else {
  console.log('All backup files present and non-empty.');
}
console.log('Backup complete.');
