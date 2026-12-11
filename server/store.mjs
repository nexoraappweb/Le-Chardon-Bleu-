// Couche de données : magasin fichier JSON (dev) ou Supabase via PostgREST (prod).
// Les deux implémentent exactement la même interface.
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { buildSeed } from './seed.mjs';

export const TABLES = [
  'settings', 'texts', 'catalog_items', 'offers', 'discount_rules', 'testimonials', 'faqs',
  'assets', 'sessions', 'orders', 'order_files', 'customers',
];

const now = () => new Date().toISOString();

function matches(row, where = {}) {
  return Object.entries(where).every(([k, v]) => {
    if (v && typeof v === 'object') {
      if ('gte' in v) return row[k] >= v.gte;
      if ('isnull' in v) return (row[k] == null) === v.isnull;
    }
    return row[k] === v;
  });
}

function fileStore(env) {
  const dir = path.resolve(env.DATA_DIR || 'data');
  const file = path.join(dir, 'db.json');
  fs.mkdirSync(dir, { recursive: true });
  let db;
  if (fs.existsSync(file)) {
    db = JSON.parse(fs.readFileSync(file, 'utf8'));
  } else {
    const seed = buildSeed({ demo: env.SEED_DEMO === '1' });
    db = Object.fromEntries(TABLES.map((t) => [t, []]));
    for (const t of ['catalog_items', 'offers', 'discount_rules', 'testimonials', 'faqs']) db[t] = seed[t].map((r) => ({ ...r, created_at: now() }));
    db.texts = Object.entries(seed.texts).map(([id, value]) => ({ id, value }));
    db.settings = Object.entries(seed.settings).map(([id, value]) => ({ id, value }));
    persist();
  }
  for (const t of TABLES) db[t] ||= [];
  let timer = null;
  function persist() {
    if (!db) return;
    const tmp = file + '.tmp';
    fs.writeFileSync(tmp, JSON.stringify(db));
    fs.renameSync(tmp, file);
  }
  const queue = () => { clearTimeout(timer); timer = setTimeout(persist, 30); };
  const pick = (row, select) => {
    if (!select) return { ...row };
    const out = {};
    for (const k of select.split(',')) out[k] = row[k];
    return out;
  };
  return {
    mode: 'file',
    async list(table, { where, order = 'sort', desc = false, limit, select } = {}) {
      let rows = db[table].filter((r) => matches(r, where));
      rows.sort((a, b) => (a[order] > b[order] ? 1 : a[order] < b[order] ? -1 : 0) * (desc ? -1 : 1));
      if (limit) rows = rows.slice(0, limit);
      return rows.map((r) => pick(r, select));
    },
    async get(table, id) {
      const r = db[table].find((x) => x.id === id);
      return r ? { ...r } : null;
    },
    async insert(table, row) {
      const r = { id: crypto.randomUUID(), created_at: now(), ...row };
      if (db[table].some((x) => x.id === r.id)) throw Object.assign(new Error('Identifiant déjà utilisé'), { status: 409 });
      db[table].push(r); queue();
      return { ...r };
    },
    async upsert(table, row) {
      const i = db[table].findIndex((x) => x.id === row.id);
      if (i >= 0) db[table][i] = { ...db[table][i], ...row };
      else db[table].push({ created_at: now(), ...row });
      queue();
      return { ...db[table][i >= 0 ? i : db[table].length - 1] };
    },
    // `when` : condition atomique supplémentaire (ex. { discount: { isnull: true } })
    async update(table, id, patch, { when } = {}) {
      const r = db[table].find((x) => x.id === id);
      if (!r || !matches(r, when)) return null;
      Object.assign(r, patch); queue();
      return { ...r };
    },
    async remove(table, id) {
      const n = db[table].length;
      db[table] = db[table].filter((x) => x.id !== id); queue();
      return db[table].length < n;
    },
    async close() { clearTimeout(timer); persist(); },
  };
}

function supabaseStore(env) {
  const base = env.SUPABASE_URL.replace(/\/$/, '') + '/rest/v1';
  const key = env.SUPABASE_SERVICE_ROLE_KEY;
  const headers = { apikey: key, Authorization: `Bearer ${key}`, 'Content-Type': 'application/json' };
  const qs = (where = {}) => Object.entries(where).map(([k, v]) => {
    if (v && typeof v === 'object') {
      if ('gte' in v) return `${k}=gte.${encodeURIComponent(v.gte)}`;
      if ('isnull' in v) return `${k}=is.${v.isnull ? 'null' : 'not.null'}`;
    }
    return `${k}=eq.${encodeURIComponent(v)}`;
  });
  async function call(method, url, body, extra = {}) {
    const res = await fetch(base + url, { method, headers: { ...headers, ...extra }, body: body ? JSON.stringify(body) : undefined });
    const text = await res.text();
    if (!res.ok) throw Object.assign(new Error(`Supabase ${res.status}: ${text.slice(0, 300)}`), { status: res.status === 409 ? 409 : 502 });
    return text ? JSON.parse(text) : null;
  }
  return {
    mode: 'supabase',
    async list(table, { where, order = 'sort', desc = false, limit, select = '*' } = {}) {
      const q = [`select=${select}`, ...qs(where), `order=${order}.${desc ? 'desc' : 'asc'}`];
      if (limit) q.push(`limit=${limit}`);
      return call('GET', `/${table}?${q.join('&')}`);
    },
    async get(table, id) {
      const rows = await call('GET', `/${table}?select=*&id=eq.${encodeURIComponent(id)}&limit=1`);
      return rows[0] || null;
    },
    async insert(table, row) {
      const r = { id: crypto.randomUUID(), ...row };
      return (await call('POST', `/${table}`, r, { Prefer: 'return=representation' }))[0];
    },
    async upsert(table, row) {
      return (await call('POST', `/${table}`, row, { Prefer: 'return=representation,resolution=merge-duplicates' }))[0];
    },
    async update(table, id, patch, { when } = {}) {
      const q = [`id=eq.${encodeURIComponent(id)}`, ...qs(when)];
      const rows = await call('PATCH', `/${table}?${q.join('&')}`, patch, { Prefer: 'return=representation' });
      return rows[0] || null;
    },
    async remove(table, id) {
      const rows = await call('DELETE', `/${table}?id=eq.${encodeURIComponent(id)}`, null, { Prefer: 'return=representation' });
      return rows.length > 0;
    },
    async close() {},
  };
}

export function createStore(env) {
  if (env.SUPABASE_URL && env.SUPABASE_SERVICE_ROLE_KEY) return supabaseStore(env);
  return fileStore(env);
}
