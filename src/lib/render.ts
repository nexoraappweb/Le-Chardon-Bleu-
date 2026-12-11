// Moteur de rendu unique : l'aperçu à l'écran ET les fichiers exportés sont dessinés par le même code.
import type { Placement } from './types';

export interface RenderSpec {
  widget: string;
  style: string;
  accent: string;
  ambiance: string;
  mode: 'night' | 'day';
  highContrast: boolean;
  text: string;
  photo: CanvasImageSource | null;
  placement?: Placement;
  bgPlacement?: Placement;
}

type Ctx = CanvasRenderingContext2D;

// ---------- utilitaires ----------
function hexToRgb(hex: string) {
  const n = parseInt(hex.replace('#', ''), 16);
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255] as const;
}
const rgba = (hex: string, a: number) => { const [r, g, b] = hexToRgb(hex); return `rgba(${r},${g},${b},${a})`; };
function rotateHue(hex: string, deg: number) {
  const [r0, g0, b0] = hexToRgb(hex).map((v) => v / 255);
  const max = Math.max(r0, g0, b0), min = Math.min(r0, g0, b0); const l = (max + min) / 2; const d = max - min;
  let h = 0; const s = d === 0 ? 0 : d / (1 - Math.abs(2 * l - 1));
  if (d) { if (max === r0) h = ((g0 - b0) / d) % 6; else if (max === g0) h = (b0 - r0) / d + 2; else h = (r0 - g0) / d + 4; }
  h = (h * 60 + deg + 360) % 360;
  const c = (1 - Math.abs(2 * l - 1)) * s; const x = c * (1 - Math.abs(((h / 60) % 2) - 1)); const m = l - c / 2;
  const [r, g, b] = h < 60 ? [c, x, 0] : h < 120 ? [x, c, 0] : h < 180 ? [0, c, x] : h < 240 ? [0, x, c] : h < 300 ? [x, 0, c] : [c, 0, x];
  return `rgb(${Math.round((r + m) * 255)},${Math.round((g + m) * 255)},${Math.round((b + m) * 255)})`;
}
function rng(seed: number) { let s = seed >>> 0; return () => { s = (s * 1664525 + 1013904223) >>> 0; return s / 4294967296; }; }
function rr(ctx: Ctx, x: number, y: number, w: number, h: number, r: number) {
  const k = Math.min(r, w / 2, h / 2);
  ctx.beginPath(); ctx.moveTo(x + k, y); ctx.arcTo(x + w, y, x + w, y + h, k); ctx.arcTo(x + w, y + h, x, y + h, k);
  ctx.arcTo(x, y + h, x, y, k); ctx.arcTo(x, y, x + w, y, k); ctx.closePath();
}
function imgSize(img: CanvasImageSource) {
  const a = img as HTMLImageElement & HTMLCanvasElement;
  return [a.naturalWidth || a.width, a.naturalHeight || a.height] as const;
}
export function drawCover(ctx: Ctx, img: CanvasImageSource, x: number, y: number, w: number, h: number, p: Placement = { zoom: 1, x: 0, y: 0 }) {
  const [iw, ih] = imgSize(img);
  const s = Math.max(w / iw, h / ih) * p.zoom; const dw = iw * s, dh = ih * s;
  const px = (dw - w) / 2, py = (dh - h) / 2;
  ctx.save(); ctx.beginPath(); ctx.rect(x, y, w, h); ctx.clip();
  ctx.drawImage(img, x + w / 2 - dw / 2 + p.x * px, y + h / 2 - dh / 2 + p.y * py, dw, dh);
  ctx.restore();
}
/** Plage de déplacement maximale (en pixels du cadre) pour convertir un glissé en placement. */
export function panRange(img: CanvasImageSource, w: number, h: number, zoom: number) {
  const [iw, ih] = imgSize(img); const s = Math.max(w / iw, h / ih) * zoom;
  return [Math.max(1, (iw * s - w) / 2), Math.max(1, (ih * s - h) / 2)] as const;
}

// ---------- styles ----------
interface StyleDef { font: string; weight: string; radius: number; track: number; italic?: boolean }
const STYLES: Record<string, StyleDef> = {
  luxe: { font: 'Georgia, "Times New Roman", serif', weight: '500', radius: 0.12, track: 0.02 },
  sport: { font: '"Arial Black", Impact, "Helvetica Neue", sans-serif', weight: '900', radius: 0.08, track: 0, italic: true },
  minimal: { font: '-apple-system, "SF Pro Display", "Helvetica Neue", Arial, sans-serif', weight: '300', radius: 0.18, track: -0.01 },
  tech: { font: 'ui-monospace, "SF Mono", Menlo, Consolas, monospace', weight: '600', radius: 0.06, track: 0.01 },
  festif: { font: '"Trebuchet MS", "Avenir Next", system-ui, sans-serif', weight: '800', radius: 0.22, track: 0 },
  creatif: { font: '"Avenir Next", "Gill Sans", "Segoe UI", system-ui, sans-serif', weight: '700', radius: 0.3, track: 0 },
};
const sdef = (s: string) => STYLES[s] || STYLES.minimal;

function palette(spec: RenderSpec) {
  const night = spec.mode === 'night';
  return {
    bg0: night ? '#04060a' : '#f6f8f7', bg1: night ? '#0d1511' : '#dde6e1',
    fg: night ? '#ffffff' : '#0a0f0d', sub: night ? 'rgba(255,255,255,.68)' : 'rgba(10,15,13,.62)',
    line: night ? 'rgba(255,255,255,.14)' : 'rgba(10,15,13,.14)', night,
  };
}

// ---------- fonds ----------
function drawBackground(ctx: Ctx, w: number, h: number, spec: RenderSpec) {
  const P = palette(spec); const u = Math.min(w, h); const a = spec.accent; const r = rng(7);
  const base = ctx.createLinearGradient(0, 0, w, h); base.addColorStop(0, P.bg0); base.addColorStop(1, P.bg1);
  ctx.fillStyle = base; ctx.fillRect(0, 0, w, h);
  const halo = (cx: number, cy: number, rad: number, al: number) => {
    const g = ctx.createRadialGradient(cx, cy, 0, cx, cy, rad); g.addColorStop(0, rgba(a, al)); g.addColorStop(1, rgba(a, 0));
    ctx.fillStyle = g; ctx.fillRect(0, 0, w, h);
  };
  const k = P.night ? 1 : 0.55;
  switch (spec.ambiance) {
    case 'nuit':
      halo(w * 0.85, h * 0.1, u * 0.9, 0.32 * k); halo(w * 0.05, h * 1, u * 0.8, 0.18 * k);
      ctx.fillStyle = P.night ? 'rgba(255,255,255,.55)' : 'rgba(0,0,0,.25)';
      for (let i = 0; i < 26; i++) { const s = r() * u * 0.006 + u * 0.002; ctx.fillRect(r() * w, r() * h * 0.6, s, s); }
      break;
    case 'aurore': {
      const b = rotateHue(a, 70);
      for (let i = 0; i < 3; i++) {
        const g = ctx.createLinearGradient(0, h * 0.1, 0, h * 0.9); const c = i === 1 ? b : a;
        g.addColorStop(0, rgba(a, 0)); g.addColorStop(0.5, c.startsWith('#') ? rgba(c, 0.32 * k) : c.replace('rgb', 'rgba').replace(')', `,${0.32 * k})`)); g.addColorStop(1, rgba(a, 0));
        ctx.fillStyle = g; ctx.beginPath(); ctx.moveTo(0, h);
        for (let x = 0; x <= w; x += w / 24) ctx.lineTo(x, h * (0.35 + i * 0.08) + Math.sin(x / (u * 0.28) + i * 1.7) * u * 0.14);
        ctx.lineTo(w, h); ctx.closePath(); ctx.fill();
      }
      break;
    }
    case 'carbone': {
      const t = Math.max(4, u / 55); ctx.save(); ctx.globalAlpha = P.night ? 0.5 : 0.18; ctx.strokeStyle = P.night ? '#1c2420' : '#9aa6a0'; ctx.lineWidth = t / 2;
      for (let x = -h; x < w + h; x += t) { ctx.beginPath(); ctx.moveTo(x, 0); ctx.lineTo(x + h, h); ctx.stroke(); ctx.beginPath(); ctx.moveTo(x, h); ctx.lineTo(x + h, 0); ctx.stroke(); }
      ctx.restore();
      const g = ctx.createLinearGradient(0, 0, w, h); g.addColorStop(0.3, 'rgba(255,255,255,0)'); g.addColorStop(0.5, rgba(a, 0.16 * k)); g.addColorStop(0.7, 'rgba(255,255,255,0)');
      ctx.fillStyle = g; ctx.fillRect(0, 0, w, h);
      break;
    }
    case 'degrade': {
      const g = ctx.createLinearGradient(0, h, w, 0); const b = rotateHue(a, 50);
      g.addColorStop(0, P.night ? rgba(a, 0.85) : rgba(a, 0.55)); g.addColorStop(1, P.night ? b.replace('rgb', 'rgba').replace(')', ',.55)') : b.replace('rgb', 'rgba').replace(')', ',.35)'));
      ctx.fillStyle = g; ctx.fillRect(0, 0, w, h);
      ctx.fillStyle = P.night ? 'rgba(0,0,0,.35)' : 'rgba(255,255,255,.2)'; ctx.fillRect(0, 0, w, h);
      break;
    }
    case 'grain': {
      halo(w * 0.5, h * 0.4, u * 0.9, 0.16 * k);
      const gw = Math.max(1, Math.ceil(w / 2)), gh = Math.max(1, Math.ceil(h / 2));
      const id = ctx.createImageData(gw, gh);
      for (let i = 0; i < id.data.length; i += 4) { const v = r() * 255; id.data[i] = id.data[i + 1] = id.data[i + 2] = v; id.data[i + 3] = P.night ? 22 : 16; }
      const c = document.createElement('canvas'); c.width = gw; c.height = gh; c.getContext('2d')!.putImageData(id, 0, 0);
      ctx.imageSmoothingEnabled = false; ctx.drawImage(c, 0, 0, w, h); ctx.imageSmoothingEnabled = true;
      break;
    }
    case 'photofond':
      if (spec.photo) {
        drawCover(ctx, spec.photo, 0, 0, w, h, spec.bgPlacement);
        const g = ctx.createLinearGradient(0, 0, 0, h);
        g.addColorStop(0, P.night ? 'rgba(0,0,0,.25)' : 'rgba(255,255,255,.18)'); g.addColorStop(1, P.night ? 'rgba(0,0,0,.7)' : 'rgba(255,255,255,.5)');
        ctx.fillStyle = g; ctx.fillRect(0, 0, w, h);
      } else halo(w / 2, h / 2, u, 0.2);
      break;
  }
  if (spec.highContrast && spec.ambiance !== 'photofond') { ctx.fillStyle = P.night ? 'rgba(0,0,0,.28)' : 'rgba(255,255,255,.25)'; ctx.fillRect(0, 0, w, h); }
  if (spec.highContrast && spec.ambiance === 'photofond') { ctx.fillStyle = P.night ? 'rgba(0,0,0,.25)' : 'rgba(255,255,255,.25)'; ctx.fillRect(0, 0, w, h); }
}

// ---------- décors par style ----------
function drawDeco(ctx: Ctx, w: number, h: number, spec: RenderSpec) {
  const u = Math.min(w, h); const a = spec.accent; const P = palette(spec); const lw = Math.max(2, u * 0.008);
  ctx.save(); ctx.lineWidth = lw;
  switch (spec.style) {
    case 'luxe': {
      const m = u * 0.045; ctx.strokeStyle = rgba(a, 0.85); rr(ctx, m, m, w - 2 * m, h - 2 * m, u * 0.07); ctx.stroke();
      ctx.strokeStyle = rgba(a, 0.3); const m2 = m * 1.7; rr(ctx, m2, m2, w - 2 * m2, h - 2 * m2, u * 0.05); ctx.stroke();
      break;
    }
    case 'sport': {
      ctx.fillStyle = rgba(a, 0.9); const bw = u * 0.05;
      ctx.beginPath(); ctx.moveTo(w * 0.62, 0); ctx.lineTo(w * 0.62 + bw, 0); ctx.lineTo(w * 0.62 - h * 0.35 + bw, h); ctx.lineTo(w * 0.62 - h * 0.35, h); ctx.fill();
      ctx.fillStyle = rgba(a, 0.4);
      ctx.beginPath(); ctx.moveTo(w * 0.62 + bw * 1.8, 0); ctx.lineTo(w * 0.62 + bw * 2.4, 0); ctx.lineTo(w * 0.62 - h * 0.35 + bw * 2.4, h); ctx.lineTo(w * 0.62 - h * 0.35 + bw * 1.8, h); ctx.fill();
      break;
    }
    case 'tech': {
      ctx.strokeStyle = P.night ? 'rgba(255,255,255,.05)' : 'rgba(0,0,0,.06)'; ctx.lineWidth = 1;
      const g = u / 8; for (let x = 0; x < w; x += g) { ctx.beginPath(); ctx.moveTo(x, 0); ctx.lineTo(x, h); ctx.stroke(); }
      for (let y = 0; y < h; y += g) { ctx.beginPath(); ctx.moveTo(0, y); ctx.lineTo(w, y); ctx.stroke(); }
      ctx.strokeStyle = a; ctx.lineWidth = lw * 1.4; const m = u * 0.06, L = u * 0.12;
      for (const [cx, cy, dx, dy] of [[m, m, 1, 1], [w - m, m, -1, 1], [m, h - m, 1, -1], [w - m, h - m, -1, -1]] as const) {
        ctx.beginPath(); ctx.moveTo(cx + dx * L, cy); ctx.lineTo(cx, cy); ctx.lineTo(cx, cy + dy * L); ctx.stroke();
      }
      break;
    }
    case 'festif': {
      const r = rng(3); const cols = [a, rotateHue(a, 60), rotateHue(a, 180), rotateHue(a, 270)];
      for (let i = 0; i < 16; i++) { ctx.fillStyle = cols[i % 4]; ctx.globalAlpha = 0.55; ctx.beginPath(); ctx.arc(r() * w, r() * h, u * (0.01 + r() * 0.025), 0, Math.PI * 2); ctx.fill(); }
      ctx.globalAlpha = 1; ctx.strokeStyle = rgba(a, 0.9); ctx.lineWidth = lw * 1.6; rr(ctx, lw * 2, lw * 2, w - lw * 4, h - lw * 4, u * 0.2); ctx.stroke();
      break;
    }
    case 'creatif': {
      ctx.fillStyle = rgba(a, 0.22); ctx.beginPath(); ctx.ellipse(w * 0.88, h * 0.12, u * 0.38, u * 0.3, 0.5, 0, Math.PI * 2); ctx.fill();
      ctx.fillStyle = rgba(a, 0.12); ctx.beginPath(); ctx.ellipse(w * 0.05, h * 0.95, u * 0.34, u * 0.22, -0.4, 0, Math.PI * 2); ctx.fill();
      break;
    }
    default: break; // minimal : volontairement vide
  }
  ctx.restore();
}

// ---------- texte ----------
function setFont(ctx: Ctx, spec: RenderSpec, size: number, weightOverride?: string) {
  const d = sdef(spec.style); const wt = weightOverride || (spec.highContrast && Number(d.weight) < 700 ? '700' : d.weight);
  ctx.font = `${d.italic ? 'italic ' : ''}${wt} ${size}px ${d.font}`;
  try { (ctx as any).letterSpacing = `${(d.track * size).toFixed(2)}px`; } catch { /* non supporté */ }
}
function fitText(ctx: Ctx, spec: RenderSpec, text: string, maxW: number, size: number, weight?: string) {
  setFont(ctx, spec, size, weight);
  const m = ctx.measureText(text).width; return m > maxW ? size * (maxW / m) : size;
}
function icon(ctx: Ctx, kind: string, cx: number, cy: number, s: number, color: string) {
  ctx.save(); ctx.fillStyle = color; ctx.strokeStyle = color; ctx.lineWidth = s * 0.08; ctx.lineCap = 'round';
  if (kind === 'sun') {
    ctx.beginPath(); ctx.arc(cx, cy, s * 0.22, 0, Math.PI * 2); ctx.fill();
    for (let i = 0; i < 8; i++) { const an = (i * Math.PI) / 4; ctx.beginPath(); ctx.moveTo(cx + Math.cos(an) * s * 0.34, cy + Math.sin(an) * s * 0.34); ctx.lineTo(cx + Math.cos(an) * s * 0.46, cy + Math.sin(an) * s * 0.46); ctx.stroke(); }
  } else if (kind === 'play') {
    ctx.beginPath(); ctx.moveTo(cx - s * 0.2, cy - s * 0.28); ctx.lineTo(cx + s * 0.3, cy); ctx.lineTo(cx - s * 0.2, cy + s * 0.28); ctx.closePath(); ctx.fill();
  } else if (kind === 'prev' || kind === 'next') {
    const d = kind === 'next' ? 1 : -1;
    ctx.beginPath(); ctx.moveTo(cx - d * s * 0.2, cy - s * 0.2); ctx.lineTo(cx + d * s * 0.1, cy); ctx.lineTo(cx - d * s * 0.2, cy + s * 0.2); ctx.closePath(); ctx.fill();
    ctx.fillRect(cx + d * s * 0.16 - s * 0.025, cy - s * 0.2, s * 0.05, s * 0.4);
  } else if (kind === 'image') {
    rr(ctx, cx - s * 0.4, cy - s * 0.3, s * 0.8, s * 0.6, s * 0.08); ctx.stroke();
    ctx.beginPath(); ctx.arc(cx - s * 0.18, cy - s * 0.1, s * 0.07, 0, Math.PI * 2); ctx.fill();
    ctx.beginPath(); ctx.moveTo(cx - s * 0.36, cy + s * 0.26); ctx.lineTo(cx - s * 0.05, cy - s * 0.02); ctx.lineTo(cx + s * 0.38, cy + s * 0.26); ctx.stroke();
  }
  ctx.restore();
}

// ---------- widgets ----------
function drawClock(ctx: Ctx, w: number, h: number, spec: RenderSpec) {
  const P = palette(spec); const u = Math.min(w, h); const wide = w / h > 1.6;
  ctx.textBaseline = 'alphabetic';
  if (wide) {
    const size = fitText(ctx, spec, '09:41', w * 0.5, h * 0.62, spec.style === 'minimal' ? '200' : undefined);
    setFont(ctx, spec, size, spec.style === 'minimal' ? '200' : undefined); ctx.fillStyle = P.fg; ctx.textAlign = 'left'; ctx.fillText('09:41', w * 0.08, h * 0.62);
    const s2 = fitText(ctx, spec, '10 DÉCEMBRE', w * 0.24, h * 0.1); setFont(ctx, spec, s2); ctx.fillStyle = spec.accent; ctx.textAlign = 'right';
    ctx.fillText('JEUDI', w * 0.92, h * 0.42); ctx.fillStyle = P.sub; ctx.fillText('10 DÉCEMBRE', w * 0.92, h * 0.42 + s2 * 1.5);
  } else {
    const size = fitText(ctx, spec, '09:41', w * 0.8, u * 0.3, spec.style === 'minimal' ? '200' : undefined);
    setFont(ctx, spec, size, spec.style === 'minimal' ? '200' : undefined); ctx.fillStyle = P.fg; ctx.textAlign = 'center'; ctx.fillText('09:41', w / 2, h * 0.52);
    setFont(ctx, spec, u * 0.065); ctx.fillStyle = spec.accent; ctx.fillText('JEUDI 10 DÉCEMBRE', w / 2, h * 0.52 + u * 0.12);
  }
}
function drawCalendar(ctx: Ctx, w: number, h: number, spec: RenderSpec) {
  const P = palette(spec); const u = Math.min(w, h); const wide = w / h > 1.6;
  ctx.textAlign = 'left'; ctx.textBaseline = 'alphabetic';
  const x = w * (wide ? 0.08 : 0.1);
  setFont(ctx, spec, u * 0.08); ctx.fillStyle = spec.accent; ctx.fillText('DÉCEMBRE', x, h * 0.2 + (wide ? 0 : u * 0.03));
  const big = fitText(ctx, spec, '10', w * 0.4, u * (wide ? 0.62 : 0.4)); setFont(ctx, spec, big); ctx.fillStyle = P.fg; ctx.fillText('10', x, h * (wide ? 0.78 : 0.5));
  const ex = wide ? w * 0.5 : x; const ey = wide ? h * 0.42 : h * 0.72;
  ctx.fillStyle = spec.accent; rr(ctx, ex, ey - u * 0.06, u * 0.018, u * 0.2, u * 0.01); ctx.fill();
  setFont(ctx, spec, u * 0.075); ctx.fillStyle = P.fg; ctx.fillText('Rendez-vous', ex + u * 0.05, ey + u * 0.02);
  setFont(ctx, spec, u * 0.062, '400'); ctx.fillStyle = P.sub; ctx.fillText('14:30 – 15:30', ex + u * 0.05, ey + u * 0.12);
}
function drawWeather(ctx: Ctx, w: number, h: number, spec: RenderSpec) {
  const P = palette(spec); const u = Math.min(w, h); const wide = w / h > 1.6;
  icon(ctx, 'sun', wide ? w * 0.2 : w * 0.5, wide ? h * 0.5 : h * 0.28, u * (wide ? 0.62 : 0.4), spec.accent);
  ctx.textBaseline = 'alphabetic';
  const tx = wide ? w * 0.42 : w / 2; ctx.textAlign = wide ? 'left' : 'center';
  const size = fitText(ctx, spec, '18°', w * (wide ? 0.3 : 0.6), u * (wide ? 0.5 : 0.3)); setFont(ctx, spec, size); ctx.fillStyle = P.fg;
  ctx.fillText('18°', tx, wide ? h * 0.58 : h * 0.66);
  setFont(ctx, spec, u * 0.07, '500'); ctx.fillStyle = P.sub; ctx.fillText('Ensoleillé · H 21° B 12°', tx, wide ? h * 0.78 : h * 0.82);
}
function drawMusic(ctx: Ctx, w: number, h: number, spec: RenderSpec) {
  const P = palette(spec); const u = Math.min(w, h); const wide = w / h > 1.6; const a = spec.accent;
  const art = wide ? h * 0.62 : Math.min(w, h) * 0.46; const ax = wide ? h * 0.19 : (w - art) / 2; const ay = wide ? (h - art) / 2 : h * 0.1;
  const g = ctx.createLinearGradient(ax, ay, ax + art, ay + art); g.addColorStop(0, a); g.addColorStop(1, rotateHue(a, 80));
  ctx.fillStyle = g; rr(ctx, ax, ay, art, art, art * 0.14); ctx.fill();
  ctx.fillStyle = 'rgba(255,255,255,.35)'; ctx.beginPath(); ctx.arc(ax + art / 2, ay + art / 2, art * 0.2, 0, Math.PI * 2); ctx.fill();
  ctx.fillStyle = 'rgba(0,0,0,.45)'; ctx.beginPath(); ctx.arc(ax + art / 2, ay + art / 2, art * 0.05, 0, Math.PI * 2); ctx.fill();
  const tx = wide ? ax + art + h * 0.12 : w * 0.1; const tw = wide ? w - tx - w * 0.07 : w * 0.8;
  ctx.textAlign = 'left'; ctx.textBaseline = 'alphabetic';
  const ty = wide ? h * 0.36 : ay + art + u * 0.12;
  const s1 = fitText(ctx, spec, 'Titre du morceau', tw, u * 0.1); setFont(ctx, spec, s1); ctx.fillStyle = P.fg; ctx.fillText('Titre du morceau', tx, ty);
  setFont(ctx, spec, u * 0.07, '400'); ctx.fillStyle = P.sub; ctx.fillText('Nom de l\'artiste', tx, ty + u * 0.1);
  const by = wide ? h * 0.58 : ty + u * 0.2; ctx.fillStyle = P.line; rr(ctx, tx, by, tw, u * 0.025, u); ctx.fill();
  ctx.fillStyle = a; rr(ctx, tx, by, tw * 0.38, u * 0.025, u); ctx.fill();
  const cy = by + u * (wide ? 0.14 : 0.12); const mid = tx + tw / 2;
  icon(ctx, 'prev', mid - u * 0.2, cy, u * 0.14, P.fg); icon(ctx, 'play', mid, cy, u * 0.16, a); icon(ctx, 'next', mid + u * 0.2, cy, u * 0.14, P.fg);
}
function drawPhoto(ctx: Ctx, w: number, h: number, spec: RenderSpec) {
  const u = Math.min(w, h); const d = sdef(spec.style); const m = spec.style === 'minimal' ? 0 : u * 0.06;
  const x = m, y = m, iw = w - 2 * m, ih = h - 2 * m; const rad = spec.style === 'tech' ? 0 : u * d.radius * 0.9;
  ctx.save(); rr(ctx, x, y, iw, ih, spec.style === 'minimal' ? 0 : rad); ctx.clip();
  if (spec.photo) drawCover(ctx, spec.photo, x, y, iw, ih, spec.placement);
  else {
    ctx.fillStyle = palette(spec).night ? '#111a16' : '#e5ece8'; ctx.fillRect(x, y, iw, ih);
    icon(ctx, 'image', w / 2, h / 2 - u * 0.04, u * 0.34, palette(spec).sub);
    ctx.textAlign = 'center'; setFont(ctx, spec, u * 0.065, '500'); ctx.fillStyle = palette(spec).sub; ctx.fillText('Ajoute ta photo', w / 2, h / 2 + u * 0.22);
  }
  ctx.restore();
  ctx.save(); ctx.strokeStyle = spec.accent; ctx.lineWidth = Math.max(3, u * (spec.style === 'festif' ? 0.022 : 0.012));
  if (spec.style !== 'minimal') { rr(ctx, x, y, iw, ih, rad); ctx.stroke(); }
  ctx.restore();
}
function drawCustom(ctx: Ctx, w: number, h: number, spec: RenderSpec) {
  const P = palette(spec); const u = Math.min(w, h); const text = (spec.text || 'Ton texte ici').slice(0, 40);
  const words = text.split(/\s+/); const lines: string[] = [];
  if (words.length > 1 && text.length > 12) { const half = Math.ceil(words.length / 2); lines.push(words.slice(0, half).join(' '), words.slice(half).join(' ')); } else lines.push(text);
  const maxW = w * 0.8; let size = u * 0.28;
  for (const l of lines) size = Math.min(size, fitText(ctx, spec, l, maxW, size));
  ctx.textAlign = 'center'; ctx.textBaseline = 'middle'; setFont(ctx, spec, size);
  const lh = size * 1.12; const y0 = h / 2 - ((lines.length - 1) * lh) / 2 - u * 0.04;
  lines.forEach((l, i) => { ctx.fillStyle = i === lines.length - 1 && lines.length > 1 ? spec.accent : P.fg; ctx.fillText(l, w / 2, y0 + i * lh); });
  ctx.fillStyle = spec.accent; rr(ctx, w / 2 - u * 0.12, y0 + ((lines.length - 1) * lh) / 2 + size * 0.75, u * 0.24, u * 0.02, u); ctx.fill();
  ctx.textBaseline = 'alphabetic';
}
const WIDGETS: Record<string, (ctx: Ctx, w: number, h: number, spec: RenderSpec) => void> = {
  clock: drawClock, calendar: drawCalendar, weather: drawWeather, music: drawMusic, photo: drawPhoto, custom: drawCustom,
};

export function drawWidget(ctx: Ctx, w: number, h: number, spec: RenderSpec) {
  ctx.save(); ctx.clearRect(0, 0, w, h);
  drawBackground(ctx, w, h, spec);
  if (spec.widget !== 'photo') drawDeco(ctx, w, h, spec);
  (WIDGETS[spec.widget] || drawClock)(ctx, w, h, spec);
  ctx.restore();
}

export function renderToCanvas(w: number, h: number, spec: RenderSpec) {
  const c = document.createElement('canvas'); c.width = w; c.height = h;
  drawWidget(c.getContext('2d')!, w, h, spec); return c;
}

// ---------- photos fournies (générées, libres de droits) ----------
export const SAMPLE_PHOTOS = [
  { id: 'route', label: 'Route de nuit' }, { id: 'soleil', label: 'Coucher de soleil' },
  { id: 'neon', label: 'Néons' }, { id: 'montagne', label: 'Montagnes' },
];
export function makeSamplePhoto(id: string): string {
  const W = 1200, H = 900; const c = document.createElement('canvas'); c.width = W; c.height = H; const x = c.getContext('2d')!; const r = rng(id.length * 99 + id.charCodeAt(0));
  const sky = (a: string, b: string, c2?: string) => { const g = x.createLinearGradient(0, 0, 0, H * 0.7); g.addColorStop(0, a); if (c2) g.addColorStop(0.55, c2); g.addColorStop(1, b); x.fillStyle = g; x.fillRect(0, 0, W, H); };
  if (id === 'route') {
    sky('#02040a', '#0d2a3d'); x.fillStyle = '#fff'; for (let i = 0; i < 90; i++) x.fillRect(r() * W, r() * H * 0.5, 2, 2);
    x.fillStyle = '#05080c'; x.beginPath(); x.moveTo(0, H); x.lineTo(W * 0.46, H * 0.55); x.lineTo(W * 0.54, H * 0.55); x.lineTo(W, H); x.fill();
    x.strokeStyle = '#f5c451'; x.lineWidth = 6; x.setLineDash([40, 30]); x.beginPath(); x.moveTo(W * 0.5, H * 0.56); x.lineTo(W * 0.5, H); x.stroke(); x.setLineDash([]);
  } else if (id === 'soleil') {
    sky('#2b1055', '#ffb347', '#d4457a'); x.fillStyle = '#ffe9a8'; x.beginPath(); x.arc(W / 2, H * 0.58, 130, 0, Math.PI * 2); x.fill();
    x.fillStyle = '#1a0d2e'; x.fillRect(0, H * 0.66, W, H); x.beginPath(); x.moveTo(0, H * 0.66); for (let i = 0; i <= 12; i++) x.lineTo((W / 12) * i, H * 0.62 - r() * 50); x.lineTo(W, H * 0.66); x.fill();
  } else if (id === 'neon') {
    sky('#0b0220', '#1b0a3a'); for (let i = 0; i < 9; i++) { const bw = 90 + r() * 80, bh = 200 + r() * 380, bx = i * (W / 9); x.fillStyle = '#080414'; x.fillRect(bx, H - bh, bw, bh); x.fillStyle = ['#39ff6a', '#ff3bd4', '#3ad1ff'][i % 3]; x.fillRect(bx + 12, H - bh + 26, bw - 24, 6); for (let k = 0; k < 6; k++) x.fillRect(bx + 14 + (k % 3) * 22, H - bh + 60 + Math.floor(k / 3) * 36, 12, 18); }
  } else {
    sky('#0b1d33', '#e9b872', '#7a6fb0'); const layer = (col: string, base: number, amp: number) => { x.fillStyle = col; x.beginPath(); x.moveTo(0, H); for (let i = 0; i <= 16; i++) x.lineTo((W / 16) * i, base - Math.abs(Math.sin(i * 1.3 + base)) * amp - r() * 30); x.lineTo(W, H); x.fill(); };
    layer('#3b3a6b', H * 0.62, 190); layer('#201f45', H * 0.75, 160); layer('#0c0b24', H * 0.88, 110);
  }
  return c.toDataURL('image/jpeg', 0.85);
}
