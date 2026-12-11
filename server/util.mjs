import crypto from 'node:crypto';

export class HttpError extends Error {
  constructor(status, message) { super(message); this.status = status; }
}

export async function readBody(req, limit = 1_000_000, raw = false) {
  const chunks = [];
  let size = 0;
  for await (const c of req) {
    size += c.length;
    if (size > limit) throw new HttpError(413, 'Requête trop volumineuse');
    chunks.push(c);
  }
  const buf = Buffer.concat(chunks);
  if (raw) return buf;
  if (!buf.length) return {};
  try { return JSON.parse(buf.toString('utf8')); } catch { throw new HttpError(400, 'JSON invalide'); }
}

export function send(res, status, body, headers = {}) {
  const isBuf = Buffer.isBuffer(body);
  const payload = isBuf ? body : JSON.stringify(body ?? {});
  res.writeHead(status, {
    'Content-Type': isBuf ? 'application/octet-stream' : 'application/json; charset=utf-8',
    'Cache-Control': 'no-store',
    ...headers,
  });
  res.end(payload);
}

export function parseCookies(req) {
  const out = {};
  for (const part of (req.headers.cookie || '').split(';')) {
    const i = part.indexOf('=');
    if (i > 0) out[part.slice(0, i).trim()] = decodeURIComponent(part.slice(i + 1).trim());
  }
  return out;
}

export function cookie(name, value, { maxAge, secure } = {}) {
  return [`${name}=${encodeURIComponent(value)}`, 'Path=/', 'HttpOnly', 'SameSite=Strict',
    maxAge != null ? `Max-Age=${maxAge}` : '', secure ? 'Secure' : ''].filter(Boolean).join('; ');
}

export const b64u = (b) => Buffer.from(b).toString('base64url');
export const sha256 = (s) => crypto.createHash('sha256').update(s).digest('hex');
export const rid = (n = 24) => crypto.randomBytes(n).toString('base64url');

export function safeEqual(a, b) {
  const A = Buffer.from(String(a)); const B = Buffer.from(String(b));
  return A.length === B.length && crypto.timingSafeEqual(A, B);
}

const buckets = new Map();
/** Limiteur de débit en mémoire : `limit` appels par `windowMs` et par clé. */
export function rateLimit(key, limit, windowMs) {
  const t = Date.now();
  const b = (buckets.get(key) || []).filter((x) => t - x < windowMs);
  if (b.length >= limit) { buckets.set(key, b); throw new HttpError(429, 'Trop de tentatives, réessaie plus tard'); }
  b.push(t); buckets.set(key, b);
}
setInterval(() => { const t = Date.now(); for (const [k, v] of buckets) if (!v.some((x) => t - x < 3_600_000)) buckets.delete(k); }, 600_000).unref();

export const isEmail = (s) => typeof s === 'string' && s.length <= 254 && /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(s);
export const str = (v, max = 200) => (typeof v === 'string' ? v.trim().slice(0, max) : '');

const DATA_URL = /^data:(image\/(?:png|jpeg|webp));base64,([A-Za-z0-9+/=]+)$/;
export function parseImageDataUrl(u, maxBytes) {
  const m = typeof u === 'string' && DATA_URL.exec(u);
  if (!m) throw new HttpError(400, 'Image invalide (PNG, JPEG ou WebP attendus)');
  const buf = Buffer.from(m[2], 'base64');
  if (buf.length > maxBytes) throw new HttpError(413, 'Image trop lourde');
  const sig = buf.subarray(0, 4).toString('hex');
  const ok = (m[1] === 'image/png' && sig === '89504e47') || (m[1] === 'image/jpeg' && sig.startsWith('ffd8')) || (m[1] === 'image/webp' && buf.subarray(0, 4).toString() === 'RIFF');
  if (!ok) throw new HttpError(400, 'Contenu de l\'image incohérent');
  return { mime: m[1], buf };
}
