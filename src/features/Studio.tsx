import { useEffect, useMemo, useRef, useState } from 'react';
import { Btn, CarPlayMockup, Screen, TopBar, WidgetCanvas, useImage, useRequireConfig } from '../components/ui';
import { itemById, setState, updateConfig, useStore } from '../lib/store';
import { navigate } from '../lib/router';
import { progressFor } from '../lib/flow';
import { needsPhoto, normalizePhoto } from '../lib/exports';
import { SAMPLE_PHOTOS, makeSamplePhoto, panRange } from '../lib/render';
import type { Placement } from '../lib/types';

const ID: Placement = { zoom: 1, x: 0, y: 0 };
const clamp = (v: number, a: number, b: number) => Math.min(b, Math.max(a, v));

/** Cadrage : glisser pour repositionner, curseur / molette pour zoomer. */
function Cropper({ target }: { target: 'photo' | 'bg' }) {
  const pub = useStore((s) => s.pub)!; const cfg = useStore((s) => s.config); const photoSrc = useStore((s) => s.photo);
  const img = useImage(photoSrc); const fmt = itemById(pub, cfg.format)!;
  const w = fmt.meta.w!, h = fmt.meta.h!; const pl = cfg.placements[target] || ID;
  const drag = useRef<{ x: number; y: number; p: Placement } | null>(null);
  const box = useRef<HTMLDivElement>(null);
  // cadre réellement déplacé : le widget photo laisse une marge, le fond occupe tout
  const m = target === 'photo' && cfg.style !== 'minimal' ? Math.min(w, h) * 0.06 : 0;
  const fw = w - 2 * m, fh = h - 2 * m;
  const set = (p: Placement) => updateConfig({ placements: { ...cfg.placements, [target]: { zoom: clamp(p.zoom, 1, 4), x: clamp(p.x, -1, 1), y: clamp(p.y, -1, 1) } } });
  const down = (e: React.PointerEvent) => { (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId); drag.current = { x: e.clientX, y: e.clientY, p: pl }; };
  const move = (e: React.PointerEvent) => {
    if (!drag.current || !img || !box.current) return;
    const r = box.current.getBoundingClientRect(); const k = w / r.width; // px logiques par px affichés
    const [rx, ry] = panRange(img, fw, fh, drag.current.p.zoom);
    set({ ...drag.current.p, x: drag.current.p.x + ((e.clientX - drag.current.x) * k) / rx, y: drag.current.p.y + ((e.clientY - drag.current.y) * k) / ry });
  };
  const widget = target === 'photo' ? 'photo' : 'clock';
  return (
    <div className="cropper">
      <div ref={box} className="crop-box" onPointerDown={down} onPointerMove={move} onPointerUp={() => (drag.current = null)} onPointerCancel={() => (drag.current = null)}
        onWheel={(e) => set({ ...pl, zoom: pl.zoom - e.deltaY * 0.002 })} tabIndex={0} aria-label="Zone de cadrage : glisse pour repositionner la photo"
        onKeyDown={(e) => { const s = 0.05; if (e.key === 'ArrowLeft') set({ ...pl, x: pl.x - s }); if (e.key === 'ArrowRight') set({ ...pl, x: pl.x + s }); if (e.key === 'ArrowUp') set({ ...pl, y: pl.y - s }); if (e.key === 'ArrowDown') set({ ...pl, y: pl.y + s }); }}>
        <WidgetCanvas pub={pub} cfg={cfg} widget={widget} photo={img} w={w} h={h} width={520} />
        <span className="crop-hint">✥ Glisse pour cadrer</span>
      </div>
      <label className="zoom"><span>Zoom</span>
        <input type="range" min={1} max={4} step={0.01} value={pl.zoom} onChange={(e) => set({ ...pl, zoom: Number(e.target.value) })} aria-label="Zoom" />
      </label>
      <button className="link" onClick={() => set(ID)}>Recentrer</button>
    </div>
  );
}

export function Studio() {
  useRequireConfig();
  const pub = useStore((s) => s.pub)!; const cfg = useStore((s) => s.config); const photo = useStore((s) => s.photo);
  const { p, label } = progressFor('/studio');
  const needs = needsPhoto(pub, cfg);
  const hasCustom = cfg.widgets.some((w) => itemById(pub, w)?.meta.needsText);
  const targets = useMemo(() => [...(cfg.widgets.includes('photo') ? ['photo' as const] : []), ...(cfg.ambiance === 'photofond' ? ['bg' as const] : [])], [cfg.widgets, cfg.ambiance]);
  const [target, setTarget] = useState<'photo' | 'bg'>(targets[0] || 'photo');
  const [mode, setMode] = useState<'night' | 'day'>('night');
  const [err, setErr] = useState('');
  const [samples, setSamples] = useState<Record<string, string>>({});
  const file = useRef<HTMLInputElement>(null);
  useEffect(() => { if (targets.length && !targets.includes(target)) setTarget(targets[0]); }, [targets, target]);
  useEffect(() => { if (needs && cfg.answers.ownPhotos === false) setSamples(Object.fromEntries(SAMPLE_PHOTOS.map((s) => [s.id, makeSamplePhoto(s.id)]))); }, [needs, cfg.answers.ownPhotos]);

  const onFile = async (f?: File) => {
    if (!f) return; setErr('');
    try { setState({ photo: await normalizePhoto(f) }); updateConfig({ placements: { ...cfg.placements, photo: ID, bg: ID } }); }
    catch (e: any) { setErr(e.message); }
  };
  const canContinue = (!needs || Boolean(photo)) && (!hasCustom || cfg.customText.trim().length > 0);

  return (
    <Screen className="studio">
      <TopBar progress={p} label={label} onBack={() => navigate('/questions/3')} />
      <h1 className="mega md">Ajuste ton rendu <span aria-hidden>🎚️</span></h1>
      <p className="sub left">Vérifie chaque détail : c'est exactement ce qui sera exporté.</p>

      <CarPlayMockup cfg={cfg} photoSrc={photo} mode={mode} max={4} />
      {cfg.answers.dayNight ? (
        <div className="seg" role="tablist" aria-label="Version affichée">
          <button role="tab" aria-selected={mode === 'night'} className={mode === 'night' ? 'on' : ''} onClick={() => setMode('night')}>🌙 Nuit</button>
          <button role="tab" aria-selected={mode === 'day'} className={mode === 'day' ? 'on' : ''} onClick={() => setMode('day')}>☀️ Jour</button>
        </div>
      ) : null}

      {hasCustom ? (
        <div className="panel">
          <label htmlFor="ct"><b>Ton texte</b> <small className="muted">({cfg.customText.length}/40)</small></label>
          <input id="ct" className="input" maxLength={40} value={cfg.customText} placeholder="Ex. Bonne route, Thomas" onChange={(e) => updateConfig({ customText: e.target.value })} />
        </div>
      ) : null}

      {needs ? (
        <div className="panel">
          <b>Ta photo</b>
          <div className="row">
            <Btn variant="dark" onClick={() => file.current?.click()}>{photo ? 'Changer la photo' : '📷 Importer une photo'}</Btn>
            {photo ? <button className="link" onClick={() => setState({ photo: null })}>Retirer</button> : null}
            <input ref={file} type="file" accept="image/*" hidden onChange={(e) => { onFile(e.target.files?.[0]); e.target.value = ''; }} />
          </div>
          {Object.keys(samples).length ? (
            <>
              <p className="tiny muted">Ou choisis une image fournie (libre de droits) :</p>
              <div className="samples">{SAMPLE_PHOTOS.map((s) => (
                <button key={s.id} className={`sample ${photo === samples[s.id] ? 'on' : ''}`} onClick={() => { setState({ photo: samples[s.id] }); updateConfig({ placements: { ...cfg.placements, photo: ID, bg: ID } }); }}>
                  <img src={samples[s.id]} alt={s.label} /><span>{s.label}</span>
                </button>))}</div>
            </>
          ) : null}
          <p className="note" role="alert">{err}</p>
          {photo && targets.length ? (
            <>
              {targets.length > 1 ? (
                <div className="seg"><button className={target === 'photo' ? 'on' : ''} onClick={() => setTarget('photo')}>Widget photo</button><button className={target === 'bg' ? 'on' : ''} onClick={() => setTarget('bg')}>Fond</button></div>
              ) : null}
              <Cropper target={target} />
            </>
          ) : null}
          {!photo ? <p className="tiny warn">Une photo est nécessaire pour ce choix de widget ou d'ambiance.</p> : null}
        </div>
      ) : (
        <div className="panel"><b>Rien à importer</b><p className="tiny muted">Tes widgets n'utilisent aucune photo. Tu peux passer à la suite.</p></div>
      )}
      <div className="dock"><Btn disabled={!canContinue} onClick={() => navigate('/preparation')}>Valider ma personnalisation</Btn></div>
    </Screen>
  );
}
