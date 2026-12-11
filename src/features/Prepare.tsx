import { useEffect, useRef, useState } from 'react';
import { Btn, CarPlayMockup, Screen, TopBar, useRequireConfig } from '../components/ui';
import { api } from '../lib/api';
import { buildExports, exportKey } from '../lib/exports';
import { navigate } from '../lib/router';
import { setState, useStore, getState } from '../lib/store';
import { progressFor } from '../lib/flow';

const LABELS = [
  'Vérification de ta personnalisation',
  'Rendu de tes widgets aux dimensions finales',
  'Contrôle de la qualité des fichiers',
  'Enregistrement de ta sélection',
];

export function Prepare() {
  useRequireConfig();
  const pub = useStore((s) => s.pub)!; const cfg = useStore((s) => s.config); const photo = useStore((s) => s.photo);
  const [done, setDone] = useState(0); const [err, setErr] = useState(''); const [run, setRun] = useState(0);
  const started = useRef(-1);
  const { p, label } = progressFor('/preparation');

  useEffect(() => {
    if (started.current === run) return; started.current = run; setErr(''); setDone(0);
    let alive = true;
    (async () => {
      try {
        const key = exportKey(cfg, photo);
        let files = getState().exports?.key === key ? getState().exports!.files : null;
        if (files) setDone(3);
        else {
          files = await buildExports(pub, cfg, photo, (i) => alive && setDone(i));
          setState({ exports: { key, files } });
        }
        await api('PUT', '/api/session', { selections: cfg, answers: cfg.answers });
        if (!alive) return; setDone(4);
        await new Promise((r) => setTimeout(r, 700));
        if (!alive) return;
        const scratch = Boolean(pub.settings['scratch.enabled']);
        navigate(scratch && !getState().discount ? '/gratter' : '/offre', true);
      } catch (e: any) { if (alive) setErr(e.message || 'Une erreur est survenue'); }
    })();
    return () => { alive = false; };
  }, [run]); // eslint-disable-line

  return (
    <Screen className="prep">
      <TopBar progress={p} label={label} onBack={() => navigate('/studio')} />
      <h1 className="mega md">On prépare <em>tes fichiers</em> 🎬</h1>
      <CarPlayMockup cfg={cfg} photoSrc={photo} max={3} />
      <div className="bar"><i style={{ width: `${(done / 4) * 100}%` }} /></div>
      <ul className="checklist" aria-live="polite">
        {LABELS.map((l, i) => (
          <li key={l} className={done > i ? 'ok' : done === i && !err ? 'run' : ''}>
            <span className="tick" aria-hidden>{done > i ? '✓' : ''}</span>{l}
          </li>
        ))}
      </ul>
      {err ? (
        <div className="alert" role="alert"><p>{err}</p><div className="row"><Btn variant="dark" onClick={() => setRun((r) => r + 1)}>Réessayer</Btn><Btn variant="ghost" onClick={() => navigate('/studio')}>Retour au studio</Btn></div></div>
      ) : null}
    </Screen>
  );
}
