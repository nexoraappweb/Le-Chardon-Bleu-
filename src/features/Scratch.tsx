import { useCallback, useEffect, useRef, useState } from 'react';
import { Btn, Confetti, Screen, useRequireConfig } from '../components/ui';
import { api } from '../lib/api';
import { navigate } from '../lib/router';
import { setState, useStore } from '../lib/store';
import type { Discount } from '../lib/types';

function useCountdown(iso?: string) {
  const [left, setLeft] = useState(() => (iso ? Date.parse(iso) - Date.now() : 0));
  useEffect(() => { if (!iso) return; const id = setInterval(() => setLeft(Date.parse(iso) - Date.now()), 1000); setLeft(Date.parse(iso) - Date.now()); return () => clearInterval(id); }, [iso]);
  const s = Math.max(0, Math.floor(left / 1000));
  return { expired: left <= 0, text: `${String(Math.floor(s / 60)).padStart(2, '0')}:${String(s % 60).padStart(2, '0')}` };
}

export function Scratch() {
  useRequireConfig();
  const enabled = useStore((s) => Boolean(s.pub?.settings['scratch.enabled']));
  const [discount, setDiscount] = useState<Discount | null>(null);
  const [already, setAlready] = useState(false);
  const [err, setErr] = useState('');
  const [revealed, setRevealed] = useState(false);
  const [fire, setFire] = useState(0);
  const cv = useRef<HTMLCanvasElement>(null);
  const drawing = useRef(false); const moves = useRef(0);
  const cd = useCountdown(discount?.expiresAt);

  useEffect(() => {
    if (!enabled) { navigate('/offre', true); return; }
    api<{ discount: Discount | null; already?: boolean }>('POST', '/api/scratch')
      .then((r) => { if (!r.discount) { navigate('/offre', true); return; } setDiscount(r.discount); setAlready(Boolean(r.already)); setState({ discount: r.discount }); if (r.already) setRevealed(true); })
      .catch((e) => setErr(e.message));
  }, [enabled]);

  // dessin de la couche à gratter
  useEffect(() => {
    const c = cv.current; if (!c || !discount || revealed) return;
    const g = c.getContext('2d')!; const w = c.width, h = c.height;
    const grad = g.createLinearGradient(0, 0, w, h); grad.addColorStop(0, '#c9ced3'); grad.addColorStop(0.5, '#f4f6f8'); grad.addColorStop(1, '#aeb4ba');
    g.fillStyle = grad; g.fillRect(0, 0, w, h);
    g.strokeStyle = 'rgba(0,0,0,.08)'; g.lineWidth = 2;
    for (let i = -h; i < w; i += 16) { g.beginPath(); g.moveTo(i, 0); g.lineTo(i + h, h); g.stroke(); }
    g.fillStyle = 'rgba(40,46,52,.75)'; g.font = '700 22px system-ui, sans-serif'; g.textAlign = 'center'; g.fillText('GRATTE ICI', w / 2, h / 2 + 8);
    g.globalCompositeOperation = 'destination-out';
  }, [discount, revealed]);

  const finish = useCallback(() => { setRevealed(true); setFire((f) => f + 1); if (navigator.vibrate) navigator.vibrate(30); }, []);
  const scratchAt = (e: React.PointerEvent) => {
    const c = cv.current!; const r = c.getBoundingClientRect(); const g = c.getContext('2d')!;
    const x = ((e.clientX - r.left) / r.width) * c.width, y = ((e.clientY - r.top) / r.height) * c.height;
    g.fillStyle = '#000'; g.beginPath(); g.arc(x, y, 26, 0, Math.PI * 2); g.fill();
    if (++moves.current % 6 === 0) {
      const d = g.getImageData(0, 0, c.width, c.height).data; let clear = 0; const step = 16;
      for (let i = 3; i < d.length; i += 4 * step) if (d[i] < 40) clear++;
      if (clear / (d.length / (4 * step)) > 0.5) finish();
    }
  };

  return (
    <Screen className="scratch">
      <Confetti fire={fire} />
      <h1 className="mega md center">Gratte pour découvrir <em>ta remise</em> 🎁</h1>
      <p className="sub center">Remise de bienvenue sur ta première commande DASHMADE</p>
      {err ? <div className="alert" role="alert"><p>{err}</p><Btn variant="dark" onClick={() => navigate('/offre')}>Continuer sans remise</Btn></div> : null}
      {discount ? (
        <>
          <div className={`ticket ${revealed ? 'revealed' : ''}`}>
            <div className="prize" aria-live="polite">
              <span className="pct">{discount.percent}<small>%</small></span>
              <span className="lbl">de réduction</span>
              <span className="dash" />
              <span className="valid">{cd.expired ? 'Remise expirée' : `Valable encore ${cd.text}`}</span>
            </div>
            {!revealed ? (
              <canvas ref={cv} width={300} height={190} className="cover" aria-label="Zone à gratter"
                onPointerDown={(e) => { drawing.current = true; (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId); scratchAt(e); }}
                onPointerMove={(e) => drawing.current && scratchAt(e)} onPointerUp={() => (drawing.current = false)} onPointerCancel={() => (drawing.current = false)} />
            ) : null}
          </div>
          {!revealed ? (
            <>
              <p className="tiny center muted">Gratte la carte avec ton doigt ou ta souris 👆</p>
              <button className="link center-link" onClick={finish}>Révéler sans gratter</button>
            </>
          ) : (
            <div className="confirm">
              <p className="center"><b>{already ? 'Ta remise est déjà enregistrée.' : 'Remise enregistrée sur ta session.'}</b><br /><span className="muted tiny">Elle s'applique automatiquement à ta commande et ne peut être utilisée qu'une fois.</span></p>
              <Btn onClick={() => navigate('/offre')}>Voir mon offre</Btn>
            </div>
          )}
        </>
      ) : !err ? <p className="center muted">Préparation de ta carte…</p> : null}
    </Screen>
  );
}
