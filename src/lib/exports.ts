// Génération des fichiers finaux (PNG aux dimensions exactes) à partir de la configuration.
import type { CatalogItem, Config, PublicData } from './types';
import { renderToCanvas, type RenderSpec } from './render';

export function loadImage(src: string): Promise<HTMLImageElement> {
  return new Promise((res, rej) => { const i = new Image(); i.onload = () => res(i); i.onerror = () => rej(new Error('Image illisible')); i.src = src; });
}

/** Réduit une image importée (≤ 1800 px, JPEG) pour rester léger tout en gardant une bonne qualité d'export. */
export async function normalizePhoto(file: File): Promise<string> {
  if (!/^image\/(png|jpe?g|webp|heic|heif)$/i.test(file.type) && !file.type.startsWith('image/')) throw new Error('Ce fichier n\'est pas une image.');
  if (file.size > 25_000_000) throw new Error('Image trop lourde (25 Mo maximum).');
  const url = URL.createObjectURL(file);
  try {
    const img = await loadImage(url); const max = 1800;
    const s = Math.min(1, max / Math.max(img.naturalWidth, img.naturalHeight));
    const c = document.createElement('canvas'); c.width = Math.round(img.naturalWidth * s); c.height = Math.round(img.naturalHeight * s);
    c.getContext('2d')!.drawImage(img, 0, 0, c.width, c.height);
    return c.toDataURL('image/jpeg', 0.88);
  } catch { throw new Error('Impossible de lire cette image (format non pris en charge par ton navigateur).'); }
  finally { URL.revokeObjectURL(url); }
}

export function specFor(pub: PublicData, cfg: Config, widget: string, photo: HTMLImageElement | null, mode: 'night' | 'day'): RenderSpec {
  const color = pub.catalog.find((c) => c.id === cfg.color);
  return {
    widget, style: cfg.style || 'minimal', accent: color?.meta.hex || '#39ff6a', ambiance: cfg.ambiance || 'nuit', mode,
    highContrast: Boolean(cfg.answers.sun), text: cfg.customText, photo,
    placement: cfg.placements.photo, bgPlacement: cfg.placements.bg,
  };
}

export const needsPhoto = (pub: PublicData, cfg: Config) =>
  cfg.widgets.some((w) => pub.catalog.find((c) => c.id === w)?.meta.needsImage) || pub.catalog.find((c) => c.id === cfg.ambiance)?.meta.needsImage === true;

export function exportKey(cfg: Config, photo: string | null) {
  return JSON.stringify([cfg.widgets, cfg.format, cfg.style, cfg.color, cfg.ambiance, cfg.answers, cfg.customText, cfg.placements, photo ? photo.length : 0]);
}

/** Vérifie qu'un rendu n'est pas vide (au moins quelques pixels différents). */
export function looksValid(c: HTMLCanvasElement) {
  const g = c.getContext('2d')!; const s = 16; const d = g.getImageData(0, 0, c.width, c.height);
  const seen = new Set<number>();
  for (let i = 0; i < 400; i++) { const p = (Math.floor((i * 7919) % (d.data.length / 4))) * 4; seen.add((d.data[p] << 16) | (d.data[p + 1] << 8) | d.data[p + 2]); }
  return seen.size > s / 2 && d.data[3] !== undefined;
}

export type Step = { id: string; label: string };
export async function buildExports(
  pub: PublicData, cfg: Config, photoSrc: string | null, onStep: (i: number) => void,
): Promise<Record<string, string>> {
  const fmt = pub.catalog.find((c) => c.id === cfg.format) as CatalogItem | undefined;
  if (!fmt?.meta.w || !fmt.meta.h) throw new Error('Format inconnu');
  onStep(0);
  if (!cfg.widgets.length || !cfg.style || !cfg.color || !cfg.ambiance) throw new Error('Personnalisation incomplète');
  if (needsPhoto(pub, cfg) && !photoSrc) throw new Error('Ajoute une photo pour continuer');
  const photo = photoSrc ? await loadImage(photoSrc) : null;
  await new Promise((r) => setTimeout(r, 120));
  onStep(1);
  const out: Record<string, string> = {};
  const modes: ('night' | 'day')[] = cfg.answers.dayNight ? ['day', 'night'] : ['night'];
  for (const w of cfg.widgets) {
    for (const m of modes) {
      const canvas = renderToCanvas(fmt.meta.w, fmt.meta.h, specFor(pub, cfg, w, photo, m));
      if (!looksValid(canvas)) throw new Error(`Rendu invalide pour « ${w} »`);
      const name = cfg.answers.dayNight ? `${w}-${cfg.format}-${m === 'day' ? 'jour' : 'nuit'}.png` : `${w}-${cfg.format}.png`;
      out[name] = canvas.toDataURL('image/png');
      await new Promise((r) => setTimeout(r, 0));
    }
  }
  onStep(2);
  for (const [n, u] of Object.entries(out)) if (u.length < 500 || u.length > 5_300_000) throw new Error(`Fichier ${n} hors limites`);
  await new Promise((r) => setTimeout(r, 120));
  onStep(3);
  return out;
}
