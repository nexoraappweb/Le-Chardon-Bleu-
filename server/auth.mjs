// Authentification administrateur : un compte défini par variables d'environnement,
// mot de passe vérifié avec scrypt, session = jeton signé HMAC dans un cookie HttpOnly.
import crypto from 'node:crypto';
import { b64u, safeEqual, HttpError } from './util.mjs';

export function hashPassword(pw) {
  const salt = crypto.randomBytes(16);
  const h = crypto.scryptSync(pw, salt, 64, { N: 16384, r: 8, p: 1 });
  return `scrypt$${salt.toString('base64url')}$${h.toString('base64url')}`;
}

function verifyHash(pw, stored) {
  const [alg, salt, hash] = stored.split('$');
  if (alg !== 'scrypt' || !salt || !hash) return false;
  const h = crypto.scryptSync(pw, Buffer.from(salt, 'base64url'), 64, { N: 16384, r: 8, p: 1 });
  return safeEqual(h.toString('base64url'), hash);
}

export function createAuth(env) {
  const email = (env.ADMIN_EMAIL || '').toLowerCase();
  const secret = env.SESSION_SECRET || '';
  const enabled = Boolean(email && secret.length >= 32 && (env.ADMIN_PASSWORD_HASH || env.ADMIN_PASSWORD));
  const sign = (p) => crypto.createHmac('sha256', secret).update(p).digest('base64url');
  return {
    enabled,
    login(e, pw) {
      if (!enabled) throw new HttpError(503, 'Administration non configurée (ADMIN_EMAIL, ADMIN_PASSWORD_HASH, SESSION_SECRET)');
      const okEmail = safeEqual((e || '').toLowerCase(), email);
      const okPw = typeof pw === 'string' && (env.ADMIN_PASSWORD_HASH ? verifyHash(pw, env.ADMIN_PASSWORD_HASH) : safeEqual(pw, env.ADMIN_PASSWORD));
      if (!okEmail || !okPw) throw new HttpError(401, 'Identifiants incorrects');
      const payload = b64u(JSON.stringify({ e: email, exp: Date.now() + 8 * 3600_000 }));
      return `${payload}.${sign(payload)}`;
    },
    verify(token) {
      if (!enabled || !token) return null;
      const [p, s] = token.split('.');
      if (!p || !s || !safeEqual(sign(p), s)) return null;
      try {
        const d = JSON.parse(Buffer.from(p, 'base64url').toString());
        return d.exp > Date.now() ? d : null;
      } catch { return null; }
    },
  };
}
