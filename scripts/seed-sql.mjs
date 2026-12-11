// Génère supabase/seed.sql depuis server/seed.mjs :  npm run seed:sql
import { buildSeed } from '../server/seed.mjs';

const q = (v) => (v === null || v === undefined ? 'null' : typeof v === 'number' ? String(v) : typeof v === 'boolean' ? String(v) : `'${String(v).replace(/'/g, "''")}'`);
const j = (v) => `${q(JSON.stringify(v))}::jsonb`;
const seed = buildSeed({ demo: false });
const out = ['-- Généré par `npm run seed:sql`. Tarifs, remises et avis = PROVISOIRES (à valider dans l\'administration).'];
const ins = (table, cols, rows) => {
  for (const r of rows) {
    out.push(`insert into ${table} (${cols.map((c) => c[0]).join(', ')}) values (${cols.map(([c, t]) => (t === 'j' ? j(r[c]) : q(r[c]))).join(', ')}) on conflict (id) do nothing;`);
  }
};
ins('catalog_items', [['id'], ['kind'], ['label'], ['description'], ['emoji'], ['meta', 'j'], ['active'], ['sort']], seed.catalog_items);
ins('offers', [['id'], ['name'], ['tagline'], ['price_cents'], ['compare_cents'], ['badge'], ['popular'], ['max_widgets'], ['variants'], ['features', 'j'], ['active'], ['sort'], ['provisional']], seed.offers);
ins('discount_rules', [['id'], ['label'], ['percent'], ['weight'], ['active']], seed.discount_rules);
ins('testimonials', [['id'], ['author'], ['source'], ['stars'], ['body'], ['verified'], ['active'], ['sort']], seed.testimonials);
ins('faqs', [['id'], ['question'], ['answer'], ['active'], ['sort']], seed.faqs);
ins('texts', [['id'], ['value']], Object.entries(seed.texts).map(([id, value]) => ({ id, value })));
ins('settings', [['id'], ['value', 'j']], Object.entries(seed.settings).map(([id, value]) => ({ id, value })));
console.log(out.join('\n'));
