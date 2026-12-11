// Tests d'intégration de l'API. Stripe est REMPLACÉ par un faux serveur local : ces tests valident
// notre code d'intégration, PAS le service Stripe réel.
import http from 'node:http';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import crypto from 'node:crypto';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { startServer } from '../server/index.mjs';
import { hashPassword } from '../server/auth.mjs';

let pass = 0; const fails = [];
async function t(name, fn) { try { await fn(); pass++; console.log('  ✓', name); } catch (e) { fails.push(name); console.log('  ✗', name, '\n    ', e.message); } }

// --- faux Stripe ---
const checkouts = new Map(); let nextPaid = false;
const stripeMock = http.createServer((req, res) => {
  let b = ''; req.on('data', (c) => (b += c)); req.on('end', () => {
    res.setHeader('Content-Type', 'application/json');
    if (req.headers.authorization !== 'Bearer sk_test_mock') { res.statusCode = 401; return res.end('{"error":{"message":"bad key"}}'); }
    if (req.method === 'POST') {
      const p = new URLSearchParams(b); const id = 'cs_test_' + checkouts.size;
      checkouts.set(id, { id, amount_total: Number(p.get('line_items[0][price_data][unit_amount]')), currency: p.get('line_items[0][price_data][currency]'), ref: p.get('client_reference_id'), payment_status: 'unpaid', status: 'open' });
      return res.end(JSON.stringify({ id, url: 'https://checkout.stripe.test/' + id }));
    }
    const id = req.url.split('/').pop(); const c = checkouts.get(id);
    res.end(JSON.stringify({ ...c, payment_status: nextPaid ? 'paid' : c.payment_status }));
  });
});
await new Promise((r) => stripeMock.listen(0, r));

const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'dm-'));
const env = {
  NODE_ENV: 'test', DATA_DIR: dir, SEED_DEMO: '1', SESSION_SECRET: 'x'.repeat(40), ADMIN_EMAIL: 'boss@dashmade.test',
  ADMIN_PASSWORD_HASH: hashPassword('un-mot-de-passe-solide'), STRIPE_SECRET_KEY: 'sk_test_mock',
  STRIPE_API_BASE: `http://localhost:${stripeMock.address().port}`, STRIPE_WEBHOOK_SECRET: 'whsec_test', PORT: '0',
};
const { server, app } = startServer(env);
await new Promise((r) => server.listen(0, r));
const base = `http://localhost:${server.address().port}`;

function client() {
  let ck = '';
  return async (method, url, body, headers = {}) => {
    const res = await fetch(base + url, { method, headers: { 'Content-Type': 'application/json', cookie: ck, ...headers }, body: body ? JSON.stringify(body) : undefined });
    const sc = res.headers.getSetCookie?.() || [];
    for (const c of sc) { const [kv] = c.split(';'); const [k] = kv.split('='); ck = ck.split('; ').filter((x) => x && !x.startsWith(k + '=')).concat(kv).join('; '); }
    const type = res.headers.get('content-type') || '';
    const data = type.includes('json') ? await res.json() : Buffer.from(await res.arrayBuffer());
    return { status: res.status, data, res };
  };
}
const PNG = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==';
const cfg = (o = {}) => ({ widgets: ['clock', 'weather'], format: 'medium', style: 'tech', color: 'vert', ambiance: 'nuit', answers: { sun: true, ownPhotos: false, dayNight: true }, customText: '', placements: {}, ...o });

const web = client();
console.log('API publique & session');
await t('GET /api/public renvoie catalogue, offres, textes', async () => {
  const { data } = await web('GET', '/api/public');
  assert.ok(data.catalog.length > 20 && data.offers.length === 3 && data.texts['home.title1']);
  assert.equal(data.stripeEnabled, true);
});
await t('les sélections sont enregistrées en session', async () => {
  await web('PUT', '/api/session', { selections: { widgets: ['clock'] }, answers: { sun: true } });
  const { data } = await web('GET', '/api/session');
  assert.deepEqual(data.selections.widgets, ['clock']); assert.equal(data.answers.sun, true);
});

console.log('Carte à gratter');
let pct;
await t('une remise est attribuée côté serveur et reste identique au 2e appel', async () => {
  const a = await web('POST', '/api/scratch'); const b = await web('POST', '/api/scratch');
  assert.ok([5, 10, 15].includes(a.data.discount.percent)); assert.equal(a.data.discount.percent, b.data.discount.percent); assert.equal(b.data.already, true);
  pct = a.data.discount.percent;
});
await t('une nouvelle session sans cookie ne contourne pas la limite par IP au-delà de 5', async () => {
  const codes = [];
  for (let i = 0; i < 7; i++) codes.push((await client()('POST', '/api/scratch')).status);
  assert.ok(codes.includes(429), codes.join(','));
});

console.log('Commande & paiement');
let order;
await t('prix calculé côté serveur (le prix client est ignoré)', async () => {
  const { status, data } = await web('POST', '/api/orders', { offerId: 'complet', config: cfg(), email: 'Client@Test.fr', name: 'Client', total_cents: 1, price_cents: 1 });
  assert.equal(status, 200, JSON.stringify(data));
  assert.equal(data.subtotal_cents, 699); assert.equal(data.discount_percent, pct);
  assert.equal(data.total_cents, 699 - Math.round((699 * pct) / 100));
  assert.equal(data.expectedFiles.length, 4); order = data;
});
await t('refus : trop de widgets pour la formule, e-mail invalide, widget inconnu', async () => {
  const many = cfg({ widgets: ['clock', 'weather', 'music'] });
  assert.equal((await web('POST', '/api/orders', { offerId: 'essentiel', config: many, email: 'a@b.fr', name: 'x' })).status, 400);
  assert.equal((await web('POST', '/api/orders', { offerId: 'complet', config: cfg(), email: 'nope', name: 'x' })).status, 400);
  assert.equal((await web('POST', '/api/orders', { offerId: 'complet', config: cfg({ widgets: ['netflix'] }), email: 'a@b.fr', name: 'x' })).status, 400);
});
await t('checkout refusé tant que les fichiers ne sont pas envoyés', async () => {
  assert.equal((await web('POST', `/api/orders/${order.orderId}/checkout`)).status, 400);
});
await t('envoi de fichiers : noms inattendus refusés, PNG valides acceptés', async () => {
  assert.equal((await web('POST', `/api/orders/${order.orderId}/files`, { files: [{ name: 'evil.png', dataUrl: PNG }] })).status, 400);
  const files = order.expectedFiles.map((name) => ({ name, dataUrl: PNG }));
  assert.equal((await web('POST', `/api/orders/${order.orderId}/files`, { files })).status, 200);
});
await t('un autre visiteur ne peut pas toucher à cette commande', async () => {
  assert.equal((await client()('POST', `/api/orders/${order.orderId}/checkout`)).status, 403);
});
let token;
await t('création de la session Stripe avec le montant serveur', async () => {
  const { status, data } = await web('POST', `/api/orders/${order.orderId}/checkout`);
  assert.equal(status, 200); assert.match(data.url, /checkout\.stripe\.test/);
  assert.equal([...checkouts.values()][0].amount_total, order.total_cents);
  token = (await app.store.get('orders', order.orderId)).download_token;
});
await t('non payé : statut pending, aucun fichier, ZIP refusé', async () => {
  const s = await web('GET', `/api/orders/${order.orderId}/status?t=${token}`);
  assert.equal(s.data.status, 'pending'); assert.equal(s.data.files.length, 0);
  assert.equal((await web('GET', `/api/orders/${order.orderId}/pack.zip?t=${token}`)).status, 402);
  assert.equal((await web('GET', `/api/orders/${order.orderId}/status?t=faux`)).status, 403);
});
const whook = (obj, secret = 'whsec_test') => {
  const raw = JSON.stringify({ type: 'checkout.session.completed', data: { object: obj } }); const ts = Math.floor(Date.now() / 1000);
  const sig = crypto.createHmac('sha256', secret).update(`${ts}.${raw}`).digest('hex');
  return fetch(base + '/api/stripe/webhook', { method: 'POST', headers: { 'stripe-signature': `t=${ts},v1=${sig}` }, body: raw });
};
await t('webhook : mauvaise signature rejetée, mauvais montant ignoré', async () => {
  assert.equal((await whook({ client_reference_id: order.orderId, payment_status: 'paid', amount_total: order.total_cents, currency: 'eur' }, 'autre')).status, 400);
  await whook({ client_reference_id: order.orderId, payment_status: 'paid', amount_total: 1, currency: 'eur' });
  assert.equal((await app.store.get('orders', order.orderId)).status, 'pending');
});
await t('webhook valide : commande payée, ZIP téléchargeable et valide', async () => {
  assert.equal((await whook({ client_reference_id: order.orderId, payment_status: 'paid', amount_total: order.total_cents, currency: 'eur' })).status, 200);
  const s = await web('GET', `/api/orders/${order.orderId}/status?t=${token}`);
  assert.equal(s.data.status, 'paid'); assert.equal(s.data.files.length, 4);
  const z = await web('GET', `/api/orders/${order.orderId}/pack.zip?t=${token}`);
  assert.equal(z.status, 200); const f = path.join(dir, 'p.zip'); fs.writeFileSync(f, z.data);
  const list = execFileSync('python3', ['-c', 'import zipfile,sys;z=zipfile.ZipFile(sys.argv[1]);assert z.testzip() is None;print(",".join(sorted(z.namelist())))', f]).toString();
  assert.match(list, /clock-medium-jour\.png/); assert.match(list, /LISEZMOI\.txt/);
});
await t('la remise est consommée : 2e commande, même session, sans remise', async () => {
  const { data } = await web('POST', '/api/orders', { offerId: 'essentiel', config: cfg({ widgets: ['clock'], answers: {} }), email: 'client@test.fr', name: 'Client' });
  assert.equal(data.discount_percent, 0); assert.equal(data.total_cents, 499);
});
await t('une autre session avec le même e-mail n\'obtient pas la remise deux fois', async () => {
  const c2 = client(); await c2('GET', '/api/session'); await c2('POST', '/api/scratch');
  const { data } = await c2('POST', '/api/orders', { offerId: 'essentiel', config: cfg({ widgets: ['clock'], answers: {} }), email: 'CLIENT@test.fr', name: 'C' });
  assert.equal(data.discount_percent, 0);
});
await t('retour client : statut relu auprès de Stripe (sans webhook)', async () => {
  const c3 = client(); await c3('GET', '/api/session');
  const o = (await c3('POST', '/api/orders', { offerId: 'essentiel', config: cfg({ widgets: ['clock'], answers: {} }), email: 'z@z.fr', name: 'Z' })).data;
  await c3('POST', `/api/orders/${o.orderId}/files`, { files: o.expectedFiles.map((name) => ({ name, dataUrl: PNG })) });
  await c3('POST', `/api/orders/${o.orderId}/checkout`);
  const tk = (await app.store.get('orders', o.orderId)).download_token;
  assert.equal((await c3('GET', `/api/orders/${o.orderId}/status?t=${tk}`)).data.status, 'pending');
  nextPaid = true;
  assert.equal((await c3('GET', `/api/orders/${o.orderId}/status?t=${tk}`)).data.status, 'paid'); nextPaid = false;
});

console.log('Administration');
const adm = client(); const H = { 'x-dashmade': '1' };
await t('API admin fermée sans authentification', async () => {
  assert.equal((await adm('GET', '/api/admin/orders')).status, 401);
  assert.equal((await adm('POST', '/api/admin/login', { email: 'boss@dashmade.test', password: 'faux' }, H)).status, 401);
});
await t('connexion, CRUD offre, en-tête anti-CSRF exigé', async () => {
  assert.equal((await adm('POST', '/api/admin/login', { email: 'boss@dashmade.test', password: 'un-mot-de-passe-solide' }, H)).status, 200);
  assert.equal((await adm('PUT', '/api/admin/offers/complet', { price_cents: 799, provisional: false })).status, 403);
  assert.equal((await adm('PUT', '/api/admin/offers/complet', { price_cents: 799, provisional: false }, H)).status, 200);
  assert.equal((await web('GET', '/api/public')).data.offers.find((o) => o.id === 'complet').price_cents, 799);
  const c = await adm('POST', '/api/admin/catalog_items', { id: 'turquoise', kind: 'color', label: 'Turquoise', meta: { hex: '#20e0d0' }, active: true, sort: 9 }, H);
  assert.equal(c.status, 200);
  assert.equal((await adm('POST', '/api/admin/catalog_items', { id: 'ambiance-x', kind: 'ambiance', label: 'X' }, H)).status, 400);
});
await t('règles de remise et réglages modifiables, commandes et clients listés', async () => {
  assert.equal((await adm('PUT', '/api/admin/discount_rules/r5', { percent: 7, weight: 10 }, H)).status, 200);
  assert.equal((await adm('PUT', '/api/admin/settings', { 'support.email': 'aide@dashmade.test' }, H)).status, 200);
  assert.equal((await web('GET', '/api/public')).data.settings['support.email'], 'aide@dashmade.test');
  const o = (await adm('GET', '/api/admin/orders')).data; assert.ok(o.length >= 3);
  assert.ok((await adm('GET', '/api/admin/customers')).data.length >= 2);
  assert.equal((await adm('GET', '/api/admin/stats')).data.paid, 2);
});
await t('upload d\'un visuel (logo) et service public', async () => {
  const r = await adm('POST', '/api/admin/assets', { kind: 'logo', name: 'logo.png', dataUrl: PNG }, H); assert.equal(r.status, 200);
  const img = await web('GET', r.data.url); assert.equal(img.res.headers.get('content-type'), 'image/png');
  assert.equal((await adm('POST', '/api/admin/assets', { kind: 'logo', dataUrl: 'data:image/svg+xml;base64,PHN2Zz48L3N2Zz4=' }, H)).status, 400);
});

server.close(); await app.close(); stripeMock.close();
console.log(`\n${pass} réussis, ${fails.length} échecs`);
process.exit(fails.length ? 1 : 0);
