// Intégration Stripe Checkout via l'API REST (aucun SDK requis).
// Aucun paiement n'est jamais simulé : sans clé, les appels échouent explicitement.
import crypto from 'node:crypto';
import { HttpError, safeEqual } from './util.mjs';

export function createStripe(env) {
  const key = env.STRIPE_SECRET_KEY || '';
  const base = env.STRIPE_API_BASE || 'https://api.stripe.com';
  const whsec = env.STRIPE_WEBHOOK_SECRET || '';

  function form(obj, prefix = '', out = []) {
    for (const [k, v] of Object.entries(obj)) {
      const name = prefix ? `${prefix}[${k}]` : k;
      if (v && typeof v === 'object') form(v, name, out);
      else if (v !== undefined && v !== null) out.push(`${encodeURIComponent(name)}=${encodeURIComponent(v)}`);
    }
    return out;
  }
  async function call(method, path, body) {
    if (!key) throw new HttpError(503, 'Paiement non configuré (STRIPE_SECRET_KEY manquante)');
    const res = await fetch(base + path, {
      method,
      headers: { Authorization: `Bearer ${key}`, 'Content-Type': 'application/x-www-form-urlencoded' },
      body: body ? form(body).join('&') : undefined,
    });
    const json = await res.json().catch(() => ({}));
    if (!res.ok) throw new HttpError(502, `Stripe : ${json.error?.message || res.status}`);
    return json;
  }
  return {
    enabled: Boolean(key),
    webhookEnabled: Boolean(whsec),
    createCheckout({ orderId, amountCents, currency, productName, email, successUrl, cancelUrl }) {
      return call('POST', '/v1/checkout/sessions', {
        mode: 'payment',
        client_reference_id: orderId,
        customer_email: email,
        success_url: successUrl,
        cancel_url: cancelUrl,
        // Aucun payment_method_types : Stripe affiche les moyens activés dans le Dashboard, dont Apple Pay si compatible.
        line_items: [{ quantity: 1, price_data: { currency, unit_amount: amountCents, product_data: { name: productName } } }],
        metadata: { order_id: orderId },
        payment_intent_data: { metadata: { order_id: orderId } },
      });
    },
    retrieveCheckout: (id) => call('GET', `/v1/checkout/sessions/${encodeURIComponent(id)}`),
    verifyWebhook(rawBody, header) {
      if (!whsec) throw new HttpError(503, 'STRIPE_WEBHOOK_SECRET manquant');
      const parts = Object.fromEntries((header || '').split(',').map((p) => p.split('=')));
      const t = parts.t; const v1 = parts.v1;
      if (!t || !v1) throw new HttpError(400, 'Signature absente');
      const expected = crypto.createHmac('sha256', whsec).update(`${t}.${rawBody.toString('utf8')}`).digest('hex');
      if (!safeEqual(expected, v1) || Math.abs(Date.now() / 1000 - Number(t)) > 300) throw new HttpError(400, 'Signature invalide');
      return JSON.parse(rawBody.toString('utf8'));
    },
  };
}
