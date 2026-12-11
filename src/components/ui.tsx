import { useEffect, useRef, useState, type ReactNode } from 'react';
import { drawWidget } from '../lib/render';
import { loadImage, specFor } from '../lib/exports';
import { useStore, items } from '../lib/store';
import type { Config, PublicData } from '../lib/types';
import { navigate } from '../lib/router';

export function useImage(src: string | null) {
  const [img, setImg] = useState<HTMLImageElement | null>(null);
  useEffect(() => {
    let alive = true;
    if (!src) { setImg(null); return; }
    loadImage(src).then((i) => alive && setImg(i)).catch(() => alive && setImg(null));
    return () => { alive = false; };
  }, [src]);
  return img;
}

export function Logo({ size = 22 }: { size?: number }) {
  const logo = useStore((s) => s.pub?.assets.logo);
  const name = useStore((s) => String(s.pub?.settings['shop.name'] || 'DASHMADE'));
  if (logo) return <img className="logo-img" src={logo} alt={name} style={{ height: size * 1.6, width: 'auto' }} />;
  return <span className="wordmark" style={{ fontSize: size }} aria-label={name}>{name}</span>;
}

export function Btn({ children, onClick, variant = 'primary', disabled, type = 'button', className = '', busy, ...rest }:
  { children: ReactNode; onClick?: () => void; variant?: 'primary' | 'ghost' | 'dark'; disabled?: boolean; type?: 'button' | 'submit'; className?: string; busy?: boolean; [k: string]: any }) {
  return (
    <button type={type} className={`btn btn-${variant} ${className}`} onClick={onClick} disabled={disabled || busy} aria-busy={busy} {...rest}>
      {busy ? <span className="spinner" aria-hidden /> : null}{children}
    </button>
  );
}

export function TopBar({ progress, label, onBack }: { progress: number; label?: string; onBack?: () => void }) {
  return (
    <header className="topbar">
      <button className="back" onClick={onBack || (() => history.back())} aria-label="Retour">‹</button>
      <div className="progress" role="progressbar" aria-valuenow={Math.round(progress * 100)} aria-valuemin={0} aria-valuemax={100}><i style={{ width: `${Math.max(4, progress * 100)}%` }} /></div>
      <span className="step-label">{label}</span>
    </header>
  );
}

export function Stars({ n }: { n: number }) {
  return <span className="stars" aria-label={`${n} sur 5`}>{'★'.repeat(n)}<i>{'★'.repeat(5 - n)}</i></span>;
}

/** Widget dessiné par le moteur de rendu (identique à l'export). */
export function WidgetCanvas({ pub, cfg, widget, photo, mode = 'night', w, h, width = 420, className = '' }:
  { pub: PublicData; cfg: Config; widget: string; photo: HTMLImageElement | null; mode?: 'night' | 'day'; w: number; h: number; width?: number; className?: string }) {
  const ref = useRef<HTMLCanvasElement>(null);
  const cw = Math.min(width, w); const ch = Math.round((cw * h) / w);
  useEffect(() => {
    const c = ref.current; if (!c) return;
    const dpr = Math.min(2, window.devicePixelRatio || 1);
    c.width = Math.round(cw * dpr); c.height = Math.round(ch * dpr);
    drawWidget(c.getContext('2d')!, c.width, c.height, specFor(pub, cfg, widget, photo, mode));
  }, [pub, cfg, widget, photo, mode, cw, ch]);
  return <canvas ref={ref} className={`wcanvas ${className}`} style={{ aspectRatio: `${w} / ${h}` }} role="img" aria-label={`Aperçu du widget ${widget}`} />;
}

const NAV_ICONS = ['#34c759', '#ff375f', '#30d158', '#8e8e93'];

/** Écran CarPlay (cadre dessiné en CSS, widgets rendus par le moteur). */
export function CarPlayMockup({ cfg, photoSrc, mode = 'night', max = 4, caption }: { cfg: Config; photoSrc: string | null; mode?: 'night' | 'day'; max?: number; caption?: string }) {
  const pub = useStore((s) => s.pub)!;
  const photo = useImage(photoSrc);
  const fmt = pub.catalog.find((c) => c.id === cfg.format) || pub.catalog.find((c) => c.kind === 'format')!;
  const w = fmt.meta.w || 1014, h = fmt.meta.h || 474;
  const cols = fmt.id === 'small' ? 3 : 2;
  const shown = (cfg.widgets.length ? cfg.widgets : ['clock', 'weather']).slice(0, max);
  return (
    <figure className={`carplay ${mode}`} aria-label="Aperçu sur écran CarPlay">
      <div className="cp-frame">
        <div className="cp-side" aria-hidden>
          <span className="cp-time">9:41</span>
          {NAV_ICONS.map((c, i) => <i key={i} style={{ background: c }} />)}
        </div>
        <div className="cp-screen" style={{ gridTemplateColumns: `repeat(${cols}, 1fr)` }}>
          {shown.map((wd) => <WidgetCanvas key={wd} pub={pub} cfg={cfg} widget={wd} photo={photo} mode={mode} w={w} h={h} width={360} />)}
        </div>
      </div>
      {caption ? <figcaption>{caption}</figcaption> : null}
    </figure>
  );
}

export function Confetti({ fire }: { fire: number }) {
  const ref = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    if (!fire) return;
    const c = ref.current!; const ctx = c.getContext('2d')!;
    const dpr = window.devicePixelRatio || 1; c.width = innerWidth * dpr; c.height = innerHeight * dpr; ctx.scale(dpr, dpr);
    const cols = ['#39ff6a', '#ffffff', '#f5c451', '#3aa0ff', '#ff5fb0', '#a56bff'];
    const ps = Array.from({ length: 140 }, () => ({ x: innerWidth / 2, y: innerHeight * 0.42, vx: (Math.random() - 0.5) * 14, vy: -Math.random() * 14 - 4, s: 5 + Math.random() * 6, r: Math.random() * 6, vr: (Math.random() - 0.5) * 0.4, c: cols[(Math.random() * cols.length) | 0] }));
    let raf = 0; let t = 0;
    const reduce = matchMedia('(prefers-reduced-motion: reduce)').matches;
    const tick = () => {
      ctx.clearRect(0, 0, innerWidth, innerHeight); t++;
      for (const p of ps) { p.vy += 0.38; p.x += p.vx; p.y += p.vy; p.r += p.vr; ctx.save(); ctx.translate(p.x, p.y); ctx.rotate(p.r); ctx.fillStyle = p.c; ctx.globalAlpha = Math.max(0, 1 - t / 130); ctx.fillRect(-p.s / 2, -p.s / 3, p.s, p.s * 0.6); ctx.restore(); }
      if (t < 130) raf = requestAnimationFrame(tick); else ctx.clearRect(0, 0, innerWidth, innerHeight);
    };
    if (!reduce) raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [fire]);
  return <canvas ref={ref} className="confetti" aria-hidden />;
}

export function Footer() {
  const pub = useStore((s) => s.pub);
  const email = String(pub?.settings['support.email'] || '');
  return (
    <footer className="footer">
      <Logo size={20} />
      <p className="muted">{pub?.texts['legal.disclaimer']}</p>
      <nav>
        <a href="#/">Accueil</a><a href="#/configurer/1">Configurer</a>
        {email ? <a href={`mailto:${email}`}>Support</a> : null}
        <a href="#/admin">Administration</a>
      </nav>
    </footer>
  );
}

export function Screen({ children, className = '' }: { children: ReactNode; className?: string }) {
  return <main className={`screen ${className}`}>{children}</main>;
}

export function useRequireConfig(minStep: 'widgets' | 'full' = 'full') {
  const cfg = useStore((s) => s.config);
  useEffect(() => {
    if (minStep === 'widgets' ? !cfg.widgets.length : !(cfg.widgets.length && cfg.format && cfg.style && cfg.color && cfg.ambiance)) navigate('/configurer/1', true);
  }, []); // eslint-disable-line
}
export { items };
