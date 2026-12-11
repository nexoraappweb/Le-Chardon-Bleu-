// Test de bout en bout dans un vrai navigateur (Chromium via Playwright).
// Stripe est REMPLACÉ par un faux serveur : on valide notre intégration, pas Stripe lui-même.
import http from 'node:http';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import crypto from 'node:crypto';
import assert from 'node:assert/strict';
import { chromium, devices } from 'playwright';
import { startServer } from '../server/index.mjs';
import { hashPassword } from '../server/auth.mjs';

const SHOTS = process.env.SHOTS || path.join(os.tmpdir(), 'dm-shots'); fs.mkdirSync(SHOTS, { recursive: true });
let pass = 0; const fails = [];
async function t(name, fn) { try { await fn(); pass++; console.log('  ✓', name); } catch (e) { fails.push(name); console.log('  ✗', name, '\n    ', String(e.message).split('\n')[0]); } }

const checkouts = new Map();
const stripeMock = http.createServer((req, res) => {
  let b = ''; req.on('data', (c) => (b += c)); req.on('end', () => {
    res.setHeader('Content-Type', 'application/json');
    if (req.method === 'POST') { const p = new URLSearchParams(b); const id = 'cs_test_' + checkouts.size; checkouts.set(id, { id, amount_total: Number(p.get('line_items[0][price_data][unit_amount]')), currency: 'eur', ref: p.get('client_reference_id') }); return res.end(JSON.stringify({ id, url: 'https://checkout.stripe.test/' + id })); }
    res.end(JSON.stringify({ ...checkouts.get(req.url.split('/').pop()), payment_status: 'unpaid', status: 'open' }));
  });
});
await new Promise((r) => stripeMock.listen(0, r));
const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'dme-'));
const env = { NODE_ENV: 'test', DATA_DIR: dir, SEED_DEMO: '1', SESSION_SECRET: 'y'.repeat(40), ADMIN_EMAIL: 'boss@dashmade.test', ADMIN_PASSWORD_HASH: hashPassword('un-mot-de-passe-solide'),
  STRIPE_SECRET_KEY: 'sk_test_mock', STRIPE_API_BASE: `http://localhost:${stripeMock.address().port}`, STRIPE_WEBHOOK_SECRET: 'whsec_test', PORT: '0' };
const { server, app } = startServer(env); await new Promise((r) => server.listen(0, r));
const base = `http://localhost:${server.address().port}`;
const browser = await chromium.launch();

const WIDTHS = [390, 430, 768, 1024, 1440, 1920];
const ROUTES = ['/', '/configurer/1', '/presentation', '/questions/1', '/studio', '/preparation', '/offre', '/commande'];

console.log('Parcours complet (iPhone 390 px)');
const ctx = await browser.newContext({ ...devices['iPhone 13'], viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, acceptDownloads: true });
const page = await ctx.newPage();
const errors = []; page.on('pageerror', (e) => errors.push(e.message)); page.on('console', (m) => { if (m.type() === 'error' && !/checkout\.stripe\.test|ERR_/.test(m.text())) errors.push(m.text()); });
let stripeUrl = '';
await page.route('https://checkout.stripe.test/**', (r) => { stripeUrl = r.request().url(); r.abort(); });
const shot = (n) => page.screenshot({ path: path.join(SHOTS, `${n}.png`) });
const pickByLabel = (l) => page.locator('.pick', { hasText: l }).first().click();
const noOverflow = async (label) => { const o = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth); assert.ok(o <= 0, `${label}: débordement horizontal de ${o}px`); };

await page.goto(base + '/'); await page.waitForSelector('.hero');
await t('accueil : titre, 4 cartes, mockup, bouton', async () => {
  assert.equal(await page.locator('.trust-card').count(), 4); await page.waitForSelector('.cp-frame canvas'); await noOverflow('accueil'); await shot('01-home');
});
await t('configurateur : widgets multi-sélection, Continuer inactif sans choix', async () => {
  await page.click('.btn.big >> nth=0'); await page.waitForSelector('.pick');
  assert.equal(await page.locator('.dock .btn').isDisabled(), true);
  await pickByLabel('Horloge'); await pickByLabel('Photo'); await pickByLabel('Texte perso');
  assert.equal(await page.locator('.pick.on').count(), 3); await shot('02-grid-widgets'); await page.click('.dock .btn');
});
await t('formats, styles, couleurs, ambiances', async () => {
  await pickByLabel('Large'); await page.click('.dock .btn');
  await pickByLabel('Luxe'); await page.click('.dock .btn');
  await pickByLabel('Or'); await page.click('.dock .btn');
  await pickByLabel('Ma photo en fond'); await shot('03-grid-ambiance'); await page.click('.dock .btn');
  await page.waitForSelector('.pres'); await shot('04-presentation');
});
await t('les sélections sont enregistrées côté serveur', async () => {
  await page.waitForTimeout(800);
  const s = [...(await app.store.list('sessions', { order: 'created_at' }))].pop();
  assert.deepEqual(s.selections.widgets, ['clock', 'photo', 'custom']); assert.equal(s.selections.style, 'luxe'); assert.equal(s.selections.ambiance, 'photofond');
});
await t('présentation : bascule d\'un widget à l\'autre', async () => {
  await page.locator('.chip').nth(1).click(); assert.equal(await page.locator('.cp-screen canvas').count(), 1); await page.click('.dock .btn');
});
await t('3 questions successives, progression qui avance', async () => {
  await page.waitForSelector('.sheet'); const w0 = await page.locator('.progress i').evaluate((e) => e.style.width);
  await page.click('.yn-btn.yes'); await page.waitForURL(/questions\/2/);
  await shot('05-question');
  await page.click('.yn-btn >> nth=0'); await page.waitForURL(/questions\/3/); await page.click('.yn-btn.yes'); await page.waitForURL(/studio/);
  assert.notEqual(w0, await page.locator('.progress i').evaluate((e) => e.style.width));
});
await t('studio : « Non » aux photos propose des images fournies, cadrage par glisser, texte perso', async () => {
  await page.waitForSelector('.sample');
  assert.equal(await page.locator('.dock .btn').isDisabled(), true);
  await page.locator('.sample').first().click(); await page.waitForSelector('.crop-box');
  const before = JSON.stringify(await page.evaluate(() => JSON.parse(localStorage.getItem('dm.config.v2')).placements));
  const box = await page.locator('.crop-box').boundingBox();
  await page.locator('.zoom input').fill('2');
  await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2); await page.mouse.down(); await page.mouse.move(box.x + box.width / 2 + 60, box.y + box.height / 2 + 20, { steps: 6 }); await page.mouse.up();
  const after = JSON.stringify(await page.evaluate(() => JSON.parse(localStorage.getItem('dm.config.v2')).placements));
  assert.notEqual(before, after);
  assert.equal(await page.locator('.dock .btn').isDisabled(), true, 'texte perso requis');
  await page.fill('#ct', 'Bonne route Léa'); await page.waitForTimeout(200); await shot('06-studio');
  assert.equal(await page.locator('.dock .btn').isDisabled(), false);
});
await t('préparation : checklist réelle puis passage à la carte à gratter', async () => {
  await page.click('.dock .btn'); await page.waitForSelector('.checklist'); await shot('07-prepare');
  await page.waitForURL(/gratter/, { timeout: 15000 });
});
await t('carte à gratter à la souris : révélation, confettis, remise enregistrée', async () => {
  await page.waitForSelector('canvas.cover');
  const b = await page.locator('canvas.cover').boundingBox();
  for (let y = 0; y < 8; y++) { await page.mouse.move(b.x + 5, b.y + 12 + y * 22); await page.mouse.down(); await page.mouse.move(b.x + b.width - 5, b.y + 12 + y * 22, { steps: 12 }); await page.mouse.up(); if (await page.locator('.ticket.revealed').count()) break; }
  await page.waitForSelector('.ticket.revealed', { timeout: 5000 }); await shot('08-scratch');
  const s = [...(await app.store.list('sessions', { order: 'created_at' }))].pop(); assert.ok(s.discount && s.discount.percent > 0);
  await page.click('.confirm .btn');
});
let total;
await t('page d\'offre : sections, remise appliquée, barre fixe synchronisée', async () => {
  await page.waitForSelector('.buybar'); await noOverflow('offre');
  for (const h of ['personnalisation', 'Démonstration', 'formule', 'économies', 'Avant', 'reçois', 'fréquentes', 'On est là']) assert.ok(await page.locator('h2', { hasText: h }).count(), 'section ' + h);
  const bar = await page.locator('.buybar b').innerText(); assert.match(bar, /€/); total = bar;
  assert.ok(await page.locator('.savings li.good').count(), 'remise affichée');
  await page.locator('.offer-card', { hasText: 'Essentiel' }).click({ force: true }).catch(() => {});
  assert.equal(await page.locator('.offer-card', { hasText: 'Essentiel' }).isDisabled(), true, 'Essentiel limité à 2 widgets');
  await page.locator('.offer-card', { hasText: 'Studio' }).click(); assert.notEqual(await page.locator('.buybar b').innerText(), total);
  await page.locator('.offer-card', { hasText: 'Complet' }).click(); assert.equal(await page.locator('.buybar b').innerText(), total);
  await page.locator('.faq-item button').nth(0).click(); await page.locator('.faq-item button').nth(1).click();
  assert.equal(await page.locator('.faq-item.open').count(), 1, 'une seule réponse ouverte');
  await page.locator('.hscroll').scrollIntoViewIfNeeded(); await shot('09-offer');
  await page.evaluate(() => window.scrollTo(0, document.body.scrollHeight));
  const overlap = await page.evaluate(() => { const bar = document.querySelector('.buybar').getBoundingClientRect(); const last = document.querySelector('.footer').getBoundingClientRect(); return last.bottom > bar.top + 1; });
  assert.equal(overlap, false, 'la barre masque le contenu'); await shot('10-offer-bottom');
});
await t('commande : récapitulatif, validation du formulaire, création Stripe', async () => {
  await page.click('.buybar .btn'); await page.waitForSelector('.checkout form'); await noOverflow('commande'); await shot('11-checkout');
  assert.equal(await page.locator('form .btn').isDisabled(), true, 'bouton payer actif trop tôt');
  await page.fill('input[autocomplete=name]', 'Léa Test'); await page.fill('input[type=email]', 'lea@example.com');
  await page.click('form .btn'); await page.waitForFunction(() => true); await page.waitForTimeout(2500);
  assert.match(stripeUrl, /checkout\.stripe\.test\/cs_test_0/);
  const o = (await app.store.list('orders', { order: 'created_at' })).pop();
  assert.equal(o.status, 'pending', 'statut'); assert.equal([...checkouts.values()][0].amount_total, o.total_cents, 'montant Stripe'); assert.ok(o.discount_percent > 0);
  const files = await app.store.list('order_files', { where: { order_id: o.id }, order: 'name' });
  assert.equal(files.length, 6, 'nb fichiers (3 widgets x jour+nuit) '+files.length); assert.ok(files.every((f) => f.size > 1000));
  globalThis.order = o;
});
await t('retour du paiement : en attente sans confirmation, jamais « payé » par simple URL', async () => {
  const o = globalThis.order;
  await page.goto(`${base}/?o=${o.id}&t=${o.download_token}#/merci`); await page.waitForSelector('.thanks h1');
  assert.match(await page.locator('.thanks h1').innerText(), /attente/i); assert.equal((await app.store.get('orders', o.id)).status, 'pending');
});
await t('webhook signé → page de confirmation, ZIP et fichiers téléchargeables', async () => {
  const o = globalThis.order;
  const raw = JSON.stringify({ type: 'checkout.session.completed', data: { object: { client_reference_id: o.id, payment_status: 'paid', amount_total: o.total_cents, currency: 'eur' } } });
  const ts = Math.floor(Date.now() / 1000); const sig = crypto.createHmac('sha256', 'whsec_test').update(`${ts}.${raw}`).digest('hex');
  assert.equal((await fetch(base + '/api/stripe/webhook', { method: 'POST', headers: { 'stripe-signature': `t=${ts},v1=${sig}` }, body: raw })).status, 200);
  await page.waitForSelector('a:has-text("Télécharger le pack ZIP")', { timeout: 8000 }); await shot('12-thanks');
  const [dl] = await Promise.all([page.waitForEvent('download'), page.click('a:has-text("Télécharger le pack ZIP")')]);
  const f = path.join(dir, 'pack.zip'); await dl.saveAs(f); assert.ok(fs.statSync(f).size > 5000);
  assert.equal(await page.locator('.files li').count(), 6);
});
await t('PNG exportés : dimensions exactes du format choisi (1014×474)', async () => {
  const f = (await app.store.list('order_files', { where: { order_id: globalThis.order.id }, order: 'name' }))[0];
  const buf = Buffer.from(f.data, 'base64'); assert.equal(buf.readUInt32BE(16), 1014); assert.equal(buf.readUInt32BE(20), 474);
});
await t('aucune erreur JavaScript pendant tout le parcours', async () => assert.deepEqual(errors, []));
await ctx.close();

console.log('Responsive : aucun débordement horizontal, toutes largeurs');
for (const w of WIDTHS) {
  await t(`${w}px — ${ROUTES.length} écrans`, async () => {
    const c = await browser.newContext({ viewport: { width: w, height: w < 700 ? 844 : 900 }, deviceScaleFactor: 1 }); const p = await c.newPage();
    await p.goto(base + '/'); await p.waitForSelector('.hero');
    await p.evaluate(() => localStorage.setItem('dm.config.v2', JSON.stringify({ widgets: ['clock', 'weather'], format: 'medium', style: 'sport', color: 'rouge', ambiance: 'carbone', answers: { dayNight: true }, customText: '', placements: {}, offerId: 'complet' })));
    for (const r of ROUTES) {
      await p.goto(base + '/#' + r); await p.reload(); await p.waitForSelector('.screen', { timeout: 8000 }); await p.waitForTimeout(450);
      const o = await p.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
      assert.ok(o <= 0, `${r} @${w}: débordement ${o}px`);
      if (r === '/') await p.screenshot({ path: path.join(SHOTS, `resp-home-${w}.png`) });
      if (r === '/offre') await p.screenshot({ path: path.join(SHOTS, `resp-offer-${w}.png`) });
    }
    await c.close();
  });
}

console.log('Administration (navigateur)');
await t('connexion, modification d\'un tarif visible côté client, déconnexion', async () => {
  const c = await browser.newContext({ viewport: { width: 1440, height: 900 } }); const p = await c.newPage();
  await p.goto(base + '/#/admin'); await p.waitForSelector('form');
  await p.fill('input[type=email]', 'boss@dashmade.test'); await p.fill('input[type=password]', 'mauvais'); await p.click('button:has-text("Se connecter")');
  await p.waitForSelector('.alert'); await p.fill('input[type=password]', 'un-mot-de-passe-solide'); await p.click('button:has-text("Se connecter")');
  await p.waitForSelector('.admin'); await p.screenshot({ path: path.join(SHOTS, '13-admin.png') });
  await p.click('nav >> text=Offres & tarifs'); await p.locator('tr', { hasText: 'Studio' }).locator('text=Modifier').click();
  await p.locator('label:has-text("Prix (€)") input').fill('12.50'); await p.click('button:has-text("Enregistrer")'); await p.waitForTimeout(500);
  assert.equal((await app.store.get('offers', 'studio')).price_cents, 1250);
  await p.click('nav >> text=Commandes'); await p.waitForSelector('.ad-table tbody tr');
  await p.click('nav >> text=Réglages'); await p.waitForSelector('.ad-form');
  await p.click('text=Déconnexion'); await p.waitForSelector('.admin-login'); await c.close();
});

await browser.close(); server.close(); await app.close(); stripeMock.close();
console.log(`\n${pass} réussis, ${fails.length} échecs — captures : ${SHOTS}`);
process.exit(fails.length ? 1 : 0);
