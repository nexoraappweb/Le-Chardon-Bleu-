import crypto from 'node:crypto';
import { createStore } from './store.mjs';
import { createAuth } from './auth.mjs';
import { createStripe } from './stripe.mjs';
import { makeZip } from './zip.mjs';
import {
  HttpError, readBody, send, parseCookies, cookie, rid, sha256, safeEqual, rateLimit, isEmail, str, parseImageDataUrl,
} from './util.mjs';

// ---------- Schémas d'édition administrateur ----------
const SCHEMAS = {
  catalog_items: { kind: 's', label: 's', description: 's', emoji: 's', meta: 'j', active: 'b', sort: 'i' },
  offers: { name: 's', tagline: 's', price_cents: 'i', compare_cents: 'i?', badge: 's', popular: 'b', max_widgets: 'i', variants: 'b', features: 'j', active: 'b', sort: 'i', provisional: 'b' },
  discount_rules: { label: 's', percent: 'i', weight: 'i', active: 'b' },
  testimonials: { author: 's', source: 's', stars: 'i', body: 's', verified: 'b', active: 'b', sort: 'i' },
  faqs: { question: 's', answer: 's', active: 'b', sort: 'i' },
};
const KINDS = ['widget', 'format', 'style', 'color', 'ambiance'];

function clean(table, body, partial) {
  const spec = SCHEMAS[table]; const out = {};
  for (const [k, t] of Object.entries(spec)) {
    if (!(k in body)) { if (!partial && t !== 'i?' && t !== 'j') { if (t === 's') out[k] = ''; if (t === 'b') out[k] = false; if (t === 'i') out[k] = 0; } continue; }
    const v = body[k];
    if (t === 's') out[k] = str(v, 2000);
    else if (t === 'b') out[k] = Boolean(v);
    else if (t === 'i') { const n = Number(v); if (!Number.isInteger(n) || n < 0 || n > 1e9) throw new HttpError(400, `${k} invalide`); out[k] = n; }
    else if (t === 'i?') { if (v == null || v === '') out[k] = null; else { const n = Number(v); if (!Number.isInteger(n) || n < 0) throw new HttpError(400, `${k} invalide`); out[k] = n; } }
    else if (t === 'j') { if (typeof v !== 'object' || v === null) throw new HttpError(400, `${k} invalide`); if (JSON.stringify(v).length > 5000) throw new HttpError(413, `${k} trop gros`); out[k] = v; }
  }
  if (table === 'catalog_items' && out.kind && !KINDS.includes(out.kind)) throw new HttpError(400, 'kind invalide');
  if (table === 'discount_rules' && 'percent' in out && (out.percent < 1 || out.percent > 90)) throw new HttpError(400, 'percent entre 1 et 90');
  if (table === 'testimonials' && 'stars' in out && (out.stars < 1 || out.stars > 5)) throw new HttpError(400, 'stars entre 1 et 5');
  if (table === 'offers' && 'features' in out && !Array.isArray(out.features)) throw new HttpError(400, 'features doit être une liste');
  return out;
}

const mapKV = (rows) => Object.fromEntries(rows.map((r) => [r.id, r.value]));
const ORDER_STATUS = ['pending', 'paid', 'failed', 'canceled', 'refunded'];

export function createApp(env = process.env) {
  const store = createStore(env);
  const auth = createAuth(env);
  const stripe = createStripe(env);
  const prod = env.NODE_ENV === 'production';
  const publicUrl = (env.PUBLIC_URL || `http://localhost:${env.PORT || 3000}`).replace(/\/$/, '');

  const clientIp = (req) => (env.TRUST_PROXY === '1' ? String(req.headers['x-forwarded-for'] || '').split(',')[0].trim() : '') || req.socket.remoteAddress || '';
  const ipHash = (req) => sha256((env.SESSION_SECRET || 'dev') + clientIp(req));

  async function settings() { return mapKV(await store.list('settings', { order: 'id' })); }

  async function getSession(req, res, create = true) {
    const sid = parseCookies(req).dm_sid;
    let s = sid ? await store.get('sessions', sid) : null;
    if (!s && create) {
      s = await store.insert('sessions', { id: rid(24), selections: {}, answers: {}, discount: null, scratched_at: null, ip_hash: ipHash(req) });
      res.setHeader('Set-Cookie', cookie('dm_sid', s.id, { maxAge: 60 * 60 * 24 * 30, secure: prod }));
    }
    return s;
  }

  const discountView = (d) => (d ? { label: d.label, percent: d.percent, expiresAt: d.expiresAt, consumed: Boolean(d.consumed), expired: Date.parse(d.expiresAt) < Date.now() } : null);
  const discountUsable = (d) => d && !d.consumed && Date.parse(d.expiresAt) > Date.now();

  // ---------- Validation de la personnalisation ----------
  async function validateConfig(config, offer) {
    if (!config || typeof config !== 'object') throw new HttpError(400, 'Personnalisation manquante');
    const items = await store.list('catalog_items', { where: { active: true } });
    const byKind = (k) => new Set(items.filter((i) => i.kind === k).map((i) => i.id));
    const widgets = Array.isArray(config.widgets) ? [...new Set(config.widgets.map(String))] : [];
    if (!widgets.length) throw new HttpError(400, 'Choisis au moins un widget');
    if (widgets.length > offer.max_widgets) throw new HttpError(400, `Cette formule permet ${offer.max_widgets} widget(s) maximum`);
    if (!widgets.every((w) => byKind('widget').has(w))) throw new HttpError(400, 'Widget inconnu');
    for (const k of ['format', 'style', 'color', 'ambiance']) if (!byKind(k).has(config[k])) throw new HttpError(400, `Choix « ${k} » invalide`);
    const a = config.answers || {};
    const answers = { sun: Boolean(a.sun), ownPhotos: Boolean(a.ownPhotos), dayNight: Boolean(a.dayNight) };
    const placements = {};
    for (const [k, p] of Object.entries(config.placements || {}).slice(0, 12)) {
      const n = (v, lo, hi, d) => (Number.isFinite(Number(v)) ? Math.min(hi, Math.max(lo, Number(v))) : d);
      placements[str(k, 40)] = { zoom: n(p.zoom, 1, 5, 1), x: n(p.x, -1, 1, 0), y: n(p.y, -1, 1, 0) };
    }
    return {
      widgets, format: config.format, style: config.style, color: config.color, ambiance: config.ambiance,
      answers, customText: str(config.customText, 40), placements,
      variants: answers.dayNight && offer.variants,
      needsPhoto: widgets.includes('photo') || config.ambiance === 'photofond',
    };
  }
  const expectedFiles = (cfg) => cfg.widgets.flatMap((w) => (cfg.variants ? [`${w}-${cfg.format}-jour.png`, `${w}-${cfg.format}-nuit.png`] : [`${w}-${cfg.format}.png`]));

  async function markPaid(order) {
    const upd = await store.update('orders', order.id, { status: 'paid', paid_at: new Date().toISOString() }, { when: { status: 'pending' } });
    if (!upd) return (await store.get('orders', order.id));
    if (order.discount_percent > 0 && order.session_id) {
      const s = await store.get('sessions', order.session_id);
      if (s?.discount) await store.update('sessions', s.id, { discount: { ...s.discount, consumed: true, orderId: order.id } });
    }
    const c = await store.get('customers', order.email);
    if (c) await store.update('customers', c.id, { orders_count: (c.orders_count || 0) + 1 });
    return upd;
  }

  async function orderFor(req, id, { token } = {}) {
    const order = await store.get('orders', id);
    if (!order) throw new HttpError(404, 'Commande introuvable');
    if (token !== undefined) { if (!token || !safeEqual(token, order.download_token)) throw new HttpError(403, 'Accès refusé'); }
    return order;
  }

  async function refreshFromStripe(order) {
    if (order.status !== 'pending' || !order.stripe_session_id || !stripe.enabled) return order;
    const cs = await stripe.retrieveCheckout(order.stripe_session_id);
    if (cs.payment_status === 'paid' && cs.amount_total === order.total_cents && cs.currency === order.currency) return markPaid(order);
    if (cs.status === 'expired') return (await store.update('orders', order.id, { status: 'canceled' })) || order;
    return order;
  }

  // ---------- Routes ----------
  const routes = [];
  const route = (method, pattern, fn, opts = {}) => {
    const keys = []; const re = new RegExp('^' + pattern.replace(/:(\w+)/g, (_, k) => { keys.push(k); return '([^/]+)'; }) + '$');
    routes.push({ method, re, keys, fn, ...opts });
  };

  // Public
  route('GET', '/api/public', async () => {
    const [st, texts, catalog, offers, testimonials, faqs, assets] = await Promise.all([
      settings(), store.list('texts', { order: 'id' }), store.list('catalog_items', { where: { active: true } }),
      store.list('offers', { where: { active: true } }), store.list('testimonials', { where: { active: true } }),
      store.list('faqs', { where: { active: true } }), store.list('assets', { order: 'created_at', select: 'id,kind' }),
    ]);
    const publicSettings = Object.fromEntries(Object.entries(st).filter(([k]) => !k.startsWith('scratch.perIp')));
    return {
      settings: publicSettings, texts: mapKV(texts), catalog, offers, testimonials, faqs,
      assets: Object.fromEntries(assets.map((a) => [a.kind, `/api/assets/${a.id}`])),
      devMode: !prod, stripeEnabled: stripe.enabled, storeMode: store.mode,
    };
  });

  route('GET', '/api/assets/:id', async (ctx) => {
    const a = await store.get('assets', ctx.params.id);
    if (!a) throw new HttpError(404, 'Introuvable');
    const { mime, buf } = parseImageDataUrl(a.data, 10_000_000);
    ctx.res.writeHead(200, { 'Content-Type': mime, 'Cache-Control': 'public, max-age=3600', 'X-Content-Type-Options': 'nosniff' });
    ctx.res.end(buf); return null;
  });

  route('GET', '/api/session', async ({ req, res }) => {
    const s = await getSession(req, res);
    return { selections: s.selections, answers: s.answers, discount: discountView(s.discount) };
  });
  route('PUT', '/api/session', async ({ req, res, body }) => {
    const s = await getSession(req, res);
    const json = (v) => (typeof v === 'object' && v && JSON.stringify(v).length < 20000 ? v : {});
    await store.update('sessions', s.id, { selections: json(body.selections), answers: json(body.answers) });
    return { ok: true };
  });

  route('POST', '/api/scratch', async ({ req, res }) => {
    const st = await settings();
    if (!st['scratch.enabled']) throw new HttpError(400, 'Carte à gratter désactivée');
    const s = await getSession(req, res);
    if (s.discount) return { discount: discountView(s.discount), already: true };
    const since = new Date(Date.now() - 86400_000).toISOString();
    const recent = await store.list('sessions', { where: { ip_hash: s.ip_hash, scratched_at: { gte: since } }, order: 'created_at' });
    if (recent.length >= Number(st['scratch.perIpPerDay'] || 5)) throw new HttpError(429, 'Limite de cartes atteinte pour aujourd\'hui');
    const rules = (await store.list('discount_rules', { where: { active: true } })).filter((r) => r.weight > 0);
    if (!rules.length) return { discount: null };
    let pick = crypto.randomInt(rules.reduce((n, r) => n + r.weight, 0));
    const rule = rules.find((r) => (pick -= r.weight) < 0);
    const discount = { ruleId: rule.id, label: rule.label, percent: rule.percent, expiresAt: new Date(Date.now() + Number(st['scratch.validMinutes'] || 30) * 60_000).toISOString(), consumed: false };
    const saved = await store.update('sessions', s.id, { discount, scratched_at: new Date().toISOString() }, { when: { discount: { isnull: true } } });
    const final = saved ? saved.discount : (await store.get('sessions', s.id)).discount;
    return { discount: discountView(final) };
  });

  route('POST', '/api/orders', async ({ req, res, body }) => {
    rateLimit('order:' + clientIp(req), 30, 3600_000);
    const s = await getSession(req, res);
    const offer = await store.get('offers', str(body.offerId, 80));
    if (!offer || !offer.active) throw new HttpError(400, 'Formule introuvable');
    const email = str(body.email, 254).toLowerCase();
    if (!isEmail(email)) throw new HttpError(400, 'E-mail invalide');
    const name = str(body.name, 120); if (!name) throw new HttpError(400, 'Nom requis');
    const config = await validateConfig(body.config, offer);
    let percent = 0; let discountNote = null;
    if (s.discount) {
      const paidWithDiscount = (await store.list('orders', { where: { email, status: 'paid' }, order: 'created_at' })).some((o) => o.discount_percent > 0);
      if (discountUsable(s.discount) && !paidWithDiscount) percent = s.discount.percent;
      else discountNote = s.discount.consumed || paidWithDiscount ? 'Remise déjà utilisée' : 'Remise expirée';
    }
    const discount_cents = Math.round((offer.price_cents * percent) / 100);
    const total = offer.price_cents - discount_cents;
    if (total < 50) throw new HttpError(400, 'Montant total invalide (minimum 0,50 €)');
    const st = await settings();
    const cust = await store.get('customers', email);
    if (cust) await store.update('customers', email, { name, phone: str(body.phone, 40) });
    else await store.upsert('customers', { id: email, email, name, phone: str(body.phone, 40), orders_count: 0 });
    const order = await store.insert('orders', {
      session_id: s.id, offer_id: offer.id, offer_name: offer.name, config, email, name, phone: str(body.phone, 40),
      subtotal_cents: offer.price_cents, discount_percent: percent, discount_cents, total_cents: total,
      currency: String(st.currency || 'eur'), status: 'pending', stripe_session_id: null, download_token: rid(24), paid_at: null,
    });
    return { orderId: order.id, expectedFiles: expectedFiles(config), needsPhoto: config.needsPhoto, subtotal_cents: order.subtotal_cents, discount_percent: percent, discount_cents, total_cents: total, discountNote };
  });

  route('POST', '/api/orders/:id/files', async ({ req, res, params, body }) => {
    const s = await getSession(req, res, false);
    const order = await orderFor(req, params.id);
    if (!s || order.session_id !== s.id) throw new HttpError(403, 'Accès refusé');
    if (order.status !== 'pending') throw new HttpError(409, 'Commande déjà traitée');
    const expected = new Set(expectedFiles(order.config));
    const files = Array.isArray(body.files) ? body.files : [];
    const names = files.map((f) => str(f.name, 80));
    if (files.length !== expected.size || names.some((n) => !expected.has(n)) || new Set(names).size !== names.length) throw new HttpError(400, 'Liste de fichiers inattendue');
    const parsed = files.map((f, i) => {
      const img = parseImageDataUrl(f.dataUrl, 4_000_000);
      if (img.mime !== 'image/png') throw new HttpError(400, 'Les exports doivent être en PNG');
      return { name: names[i], img };
    });
    for (const old of await store.list('order_files', { where: { order_id: order.id }, order: 'name' })) await store.remove('order_files', old.id);
    for (const p of parsed) await store.insert('order_files', { order_id: order.id, name: p.name, mime: p.img.mime, size: p.img.buf.length, data: p.img.buf.toString('base64') });
    return { ok: true, count: parsed.length };
  });

  route('POST', '/api/orders/:id/checkout', async ({ req, res, params }) => {
    const s = await getSession(req, res, false);
    const order = await orderFor(req, params.id);
    if (!s || order.session_id !== s.id) throw new HttpError(403, 'Accès refusé');
    if (order.status !== 'pending') throw new HttpError(409, 'Commande déjà traitée');
    const files = await store.list('order_files', { where: { order_id: order.id }, order: 'name', select: 'id,name' });
    if (files.length !== expectedFiles(order.config).length) throw new HttpError(400, 'Fichiers de personnalisation manquants');
    const cs = await stripe.createCheckout({
      orderId: order.id, amountCents: order.total_cents, currency: order.currency, email: order.email,
      productName: `DASHMADE — ${order.offer_name}`,
      successUrl: `${publicUrl}/?o=${order.id}&t=${order.download_token}#/merci`,
      cancelUrl: `${publicUrl}/#/commande`,
    });
    await store.update('orders', order.id, { stripe_session_id: cs.id });
    return { url: cs.url };
  });

  route('GET', '/api/orders/:id/status', async ({ query, params }) => {
    let order = await orderFor(null, params.id, { token: query.get('t') || '' });
    order = await refreshFromStripe(order);
    const files = order.status === 'paid' ? await store.list('order_files', { where: { order_id: order.id }, order: 'name', select: 'id,name,size' }) : [];
    return { status: order.status, total_cents: order.total_cents, currency: order.currency, email: order.email, offer_name: order.offer_name, files };
  });

  route('GET', '/api/orders/:id/pack.zip', async ({ res, query, params }) => {
    const order = await orderFor(null, params.id, { token: query.get('t') || '' });
    if (order.status !== 'paid') throw new HttpError(402, 'Paiement non confirmé');
    const files = await store.list('order_files', { where: { order_id: order.id }, order: 'name' });
    return sendZip(res, order, files);
  });
  route('GET', '/api/orders/:id/files/:fid', async ({ res, query, params }) => {
    const order = await orderFor(null, params.id, { token: query.get('t') || '' });
    if (order.status !== 'paid') throw new HttpError(402, 'Paiement non confirmé');
    const f = await store.get('order_files', params.fid);
    if (!f || f.order_id !== order.id) throw new HttpError(404, 'Fichier introuvable');
    res.writeHead(200, { 'Content-Type': f.mime, 'Content-Disposition': `attachment; filename="${f.name}"`, 'Cache-Control': 'private, no-store' });
    res.end(Buffer.from(f.data, 'base64')); return null;
  });

  function sendZip(res, order, files) {
    const c = order.config;
    const readme = [
      'DASHMADE — ton pack de personnalisation', '',
      `Formule : ${order.offer_name}`, `Format : ${c.format}   Style : ${c.style}   Couleur : ${c.color}   Ambiance : ${c.ambiance}`, '',
      'Les PNG fournis sont exportés aux dimensions du format choisi.',
      'Utilise-les comme visuels dans tes widgets (ex. via une app de widgets compatible WidgetKit).',
      'L\'affichage sur l\'écran CarPlay dépend de ta version d\'iOS et de ton véhicule.',
      'DASHMADE est indépendant d\'Apple.',
    ].join('\n');
    const entries = [
      ...files.map((f) => ({ name: f.name, data: Buffer.from(f.data, 'base64') })),
      { name: 'personnalisation.json', data: Buffer.from(JSON.stringify(c, null, 2)) },
      { name: 'LISEZMOI.txt', data: Buffer.from(readme) },
    ];
    const zip = makeZip(entries);
    res.writeHead(200, { 'Content-Type': 'application/zip', 'Content-Disposition': `attachment; filename="dashmade-${order.id.slice(0, 8)}.zip"`, 'Cache-Control': 'private, no-store' });
    res.end(zip); return null;
  }

  route('POST', '/api/stripe/webhook', async ({ req, raw }) => {
    const evt = stripe.verifyWebhook(raw, req.headers['stripe-signature']);
    const obj = evt.data?.object || {};
    const id = obj.client_reference_id || obj.metadata?.order_id;
    const order = id ? await store.get('orders', id) : null;
    if (order && order.status === 'pending') {
      if (evt.type === 'checkout.session.completed' || evt.type === 'checkout.session.async_payment_succeeded') {
        if (obj.payment_status === 'paid' && obj.amount_total === order.total_cents && obj.currency === order.currency) await markPaid(order);
      } else if (evt.type === 'checkout.session.async_payment_failed') await store.update('orders', order.id, { status: 'failed' });
      else if (evt.type === 'checkout.session.expired') await store.update('orders', order.id, { status: 'canceled' });
    }
    return { received: true };
  }, { raw: true, bodyLimit: 1_000_000 });

  // ---------- Administration ----------
  route('POST', '/api/admin/login', async ({ req, res, body }) => {
    rateLimit('login:' + clientIp(req), 8, 15 * 60_000);
    const token = auth.login(str(body.email, 254), typeof body.password === 'string' ? body.password.slice(0, 200) : '');
    res.setHeader('Set-Cookie', cookie('dm_admin', token, { maxAge: 8 * 3600, secure: prod }));
    return { ok: true };
  });
  route('POST', '/api/admin/logout', async ({ res }) => { res.setHeader('Set-Cookie', cookie('dm_admin', '', { maxAge: 0, secure: prod })); return { ok: true }; });
  route('GET', '/api/admin/me', async ({ req }) => { const a = auth.verify(parseCookies(req).dm_admin); return { admin: Boolean(a), configured: auth.enabled, email: a?.e || null }; }, { open: true });

  route('GET', '/api/admin/stats', async () => {
    const [orders, sessions, customers] = await Promise.all([store.list('orders', { order: 'created_at' }), store.list('sessions', { order: 'created_at', select: 'id,scratched_at' }), store.list('customers', { order: 'created_at' })]);
    const paid = orders.filter((o) => o.status === 'paid');
    return {
      orders: orders.length, paid: paid.length, pending: orders.filter((o) => o.status === 'pending').length,
      revenue_cents: paid.reduce((n, o) => n + o.total_cents, 0), sessions: sessions.length,
      scratched: sessions.filter((s) => s.scratched_at).length, customers: customers.length,
      stripeEnabled: stripe.enabled, webhookEnabled: stripe.webhookEnabled, storeMode: store.mode,
      provisionalOffers: (await store.list('offers', { where: { provisional: true, active: true } })).length,
    };
  });

  for (const table of Object.keys(SCHEMAS)) {
    route('GET', `/api/admin/${table}`, async () => store.list(table, { order: SCHEMAS[table].sort ? 'sort' : 'created_at' }));
    route('POST', `/api/admin/${table}`, async ({ body }) => {
      const row = clean(table, body, false);
      const id = table === 'catalog_items' ? str(body.id, 40).toLowerCase() : undefined;
      if (table === 'catalog_items' && !/^[a-z0-9-]{2,40}$/.test(id)) throw new HttpError(400, 'Identifiant : lettres minuscules, chiffres et tirets');
      if (table === 'catalog_items' && row.kind !== 'color') throw new HttpError(400, 'Seules des couleurs peuvent être ajoutées (les autres types nécessitent un rendu codé)');
      if (table === 'catalog_items' && !/^#[0-9a-fA-F]{6}$/.test(row.meta?.hex || '')) throw new HttpError(400, 'Couleur : meta.hex requis (#rrggbb)');
      return store.insert(table, id ? { id, ...row } : row);
    });
    route('PUT', `/api/admin/${table}/:id`, async ({ params, body }) => {
      const patch = clean(table, body, true);
      if (table === 'catalog_items' && patch.meta && 'hex' in (patch.meta || {}) && !/^#[0-9a-fA-F]{6}$/.test(patch.meta.hex)) throw new HttpError(400, 'hex invalide');
      const r = await store.update(table, params.id, patch);
      if (!r) throw new HttpError(404, 'Introuvable');
      return r;
    });
    route('DELETE', `/api/admin/${table}/:id`, async ({ params }) => {
      if (table === 'catalog_items') { const it = await store.get(table, params.id); if (it && it.kind !== 'color') throw new HttpError(400, 'Désactive cet élément plutôt que de le supprimer'); }
      if (!(await store.remove(table, params.id))) throw new HttpError(404, 'Introuvable');
      return { ok: true };
    });
  }

  for (const table of ['settings', 'texts']) {
    route('GET', `/api/admin/${table}`, async () => mapKV(await store.list(table, { order: 'id' })));
    route('PUT', `/api/admin/${table}`, async ({ body }) => {
      const entries = Object.entries(body || {}).slice(0, 100);
      for (const [k, v] of entries) {
        if (!/^[\w.]{1,60}$/.test(k)) throw new HttpError(400, 'Clé invalide');
        if (table === 'settings' && !['string', 'number', 'boolean'].includes(typeof v)) throw new HttpError(400, 'Valeur invalide');
        if (table === 'texts' && typeof v !== 'string') throw new HttpError(400, 'Valeur invalide');
        await store.upsert(table, { id: k, value: typeof v === 'string' ? v.slice(0, 4000) : v });
      }
      return { ok: true };
    });
  }

  route('GET', '/api/admin/assets', async () => store.list('assets', { order: 'created_at', desc: true, select: 'id,kind,name,mime,created_at' }));
  route('POST', '/api/admin/assets', async ({ body }) => {
    const { mime } = parseImageDataUrl(body.dataUrl, 3_000_000);
    const kind = str(body.kind, 40).replace(/[^\w-]/g, '');
    if (!kind) throw new HttpError(400, 'Type de visuel requis');
    // Un seul visuel actif par type (ex. logo) : l'ancien est remplacé.
    for (const a of await store.list('assets', { where: { kind }, order: 'created_at', select: 'id' })) await store.remove('assets', a.id);
    const a = await store.insert('assets', { kind, name: str(body.name, 120), mime, data: body.dataUrl });
    return { id: a.id, kind, url: `/api/assets/${a.id}` };
  }, { bodyLimit: 5_000_000 });
  route('DELETE', '/api/admin/assets/:id', async ({ params }) => { await store.remove('assets', params.id); return { ok: true }; });

  route('GET', '/api/admin/orders', async () => store.list('orders', { order: 'created_at', desc: true }));
  route('GET', '/api/admin/orders/:id', async ({ params }) => {
    const o = await store.get('orders', params.id); if (!o) throw new HttpError(404, 'Introuvable');
    return { ...o, download_token: undefined, files: await store.list('order_files', { where: { order_id: o.id }, order: 'name', select: 'id,name,size' }) };
  });
  route('PUT', '/api/admin/orders/:id', async ({ params, body }) => {
    if (!ORDER_STATUS.includes(body.status)) throw new HttpError(400, 'Statut invalide');
    const r = await store.update('orders', params.id, { status: body.status }); if (!r) throw new HttpError(404, 'Introuvable');
    return { ok: true };
  });
  route('GET', '/api/admin/orders/:id/pack.zip', async ({ res, params }) => {
    const o = await store.get('orders', params.id); if (!o) throw new HttpError(404, 'Introuvable');
    return sendZip(res, o, await store.list('order_files', { where: { order_id: o.id }, order: 'name' }));
  });
  route('GET', '/api/admin/customers', async () => store.list('customers', { order: 'created_at', desc: true }));

  // ---------- Dispatcher ----------
  async function handle(req, res) {
    const url = new URL(req.url, 'http://x');
    const r = routes.find((x) => x.method === req.method && x.re.test(url.pathname));
    if (!r) { if (url.pathname.startsWith('/api/')) throw new HttpError(404, 'Route inconnue'); return false; }
    const params = {}; const m = r.re.exec(url.pathname); r.keys.forEach((k, i) => { params[k] = decodeURIComponent(m[i + 1]); });
    if (url.pathname.startsWith('/api/admin/') && !r.open && url.pathname !== '/api/admin/login' && url.pathname !== '/api/admin/logout') {
      if (!auth.verify(parseCookies(req).dm_admin)) throw new HttpError(401, 'Non authentifié');
    }
    if (url.pathname.startsWith('/api/admin/') && req.method !== 'GET' && req.headers['x-dashmade'] !== '1') throw new HttpError(403, 'En-tête requis');
    let body = {}; let raw;
    if (req.method !== 'GET' && req.method !== 'DELETE') {
      if (r.raw) raw = await readBody(req, r.bodyLimit, true);
      else body = await readBody(req, r.bodyLimit || (url.pathname.endsWith('/files') ? 30_000_000 : 1_000_000));
    }
    const out = await r.fn({ req, res, params, body, raw, query: url.searchParams });
    if (out !== null) send(res, 200, out);
    return true;
  }

  return { handle, store, close: () => store.close(), HttpError, prod };
}
