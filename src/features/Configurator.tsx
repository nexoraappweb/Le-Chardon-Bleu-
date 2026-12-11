import { useEffect, useMemo, useState } from 'react';
import { Btn, CarPlayMockup, Screen, TopBar, WidgetCanvas, useImage, useRequireConfig } from '../components/ui';
import { itemById, items, updateConfig, useStore } from '../lib/store';
import { navigate } from '../lib/router';
import { GRID_STEPS, QUESTIONS, progressFor } from '../lib/flow';
import type { CatalogItem, Config, PublicData } from '../lib/types';

function Thumb({ pub, item, cfg }: { pub: PublicData; item: CatalogItem; cfg: Config }) {
  const base: Config = { ...cfg, format: 'medium', style: cfg.style || 'tech', color: cfg.color || 'vert', ambiance: cfg.ambiance || 'nuit', customText: cfg.customText || 'Ton texte' };
  if (item.kind === 'color') return <span className="swatch" style={{ background: item.meta.hex }} />;
  if (item.kind === 'format') {
    const w = item.meta.w || 1, h = item.meta.h || 1; const s = 54;
    return <span className="fmt" style={{ width: (w / Math.max(w, h)) * s, height: (h / Math.max(w, h)) * s }} />;
  }
  const o: Config = item.kind === 'widget' ? base : item.kind === 'style' ? { ...base, style: item.id } : { ...base, ambiance: item.id };
  return <WidgetCanvas pub={pub} cfg={o} widget={item.kind === 'widget' ? item.id : 'clock'} photo={null} w={1014} h={474} width={170} className="thumb-canvas" />;
}

export function Grid({ step }: { step: number }) {
  const pub = useStore((s) => s.pub)!;
  const cfg = useStore((s) => s.config);
  const def = GRID_STEPS[step - 1];
  const list = items(pub, def.kind);
  const maxW = Math.max(...pub.offers.map((o) => o.max_widgets), 1);
  const [note, setNote] = useState('');
  const value = def.kind === 'widget' ? cfg.widgets : cfg[def.kind as 'format' | 'style' | 'color' | 'ambiance'];
  const isSel = (id: string) => (Array.isArray(value) ? value.includes(id) : value === id);
  const ok = Array.isArray(value) ? value.length > 0 : Boolean(value);
  const { p, label } = progressFor(`/configurer/${step}`);

  useEffect(() => { if (step > 1 && !cfg.widgets.length) navigate('/configurer/1', true); }, []); // eslint-disable-line

  const pick = (id: string) => {
    setNote('');
    if (def.kind === 'widget') {
      const has = cfg.widgets.includes(id);
      if (!has && cfg.widgets.length >= maxW) { setNote(`${maxW} widgets maximum avec nos formules.`); return; }
      updateConfig({ widgets: has ? cfg.widgets.filter((w) => w !== id) : [...cfg.widgets, id] });
    } else updateConfig({ [def.kind]: id } as Partial<Config>);
  };
  const next = () => (step < GRID_STEPS.length ? navigate(`/configurer/${step + 1}`) : navigate('/presentation'));

  return (
    <Screen className="grid-screen" key={step}>
      <TopBar progress={p} label={label} onBack={() => (step > 1 ? navigate(`/configurer/${step - 1}`) : navigate('/'))} />
      <h1 className="mega md">{def.title} <span aria-hidden>{def.emoji}</span></h1>
      <p className="sub left">{def.sub}</p>
      <div className={`grid cols3 kind-${def.kind}`} role={def.multi ? 'group' : 'radiogroup'} aria-label={def.title}>
        {list.map((it) => {
          const sel = isSel(it.id);
          return (
            <button key={it.id} className={`pick ${sel ? 'on' : ''}`} role={def.multi ? 'checkbox' : 'radio'} aria-checked={sel} onClick={() => pick(it.id)}>
              {sel ? <span className="check" aria-hidden>✓</span> : null}
              <Thumb pub={pub} item={it} cfg={cfg} />
              <b>{it.label}</b>
              {it.description && def.kind !== 'color' ? <small>{it.description}</small> : null}
            </button>
          );
        })}
      </div>
      <p className="note" role="status">{note}</p>
      <div className="dock"><Btn disabled={!ok} onClick={next}>Continuer</Btn></div>
    </Screen>
  );
}

export function Presentation() {
  useRequireConfig();
  const pub = useStore((s) => s.pub)!; const cfg = useStore((s) => s.config); const photo = useStore((s) => s.photo);
  const [active, setActive] = useState<string>('all');
  const { p, label } = progressFor('/presentation');
  const show = useMemo(() => ({ ...cfg, widgets: active === 'all' ? cfg.widgets : [active] }), [cfg, active]);
  const fmt = itemById(pub, cfg.format);
  const dims = fmt ? `${fmt.meta.w} × ${fmt.meta.h} px` : '';
  const style = itemById(pub, cfg.style)?.label, color = itemById(pub, cfg.color)?.label, amb = itemById(pub, cfg.ambiance)?.label;
  const cards = [
    { e: '🧩', t: `${cfg.widgets.length} widget${cfg.widgets.length > 1 ? 's' : ''} sur mesure` },
    { e: '📐', t: `Export exact ${dims}` },
    { e: '🎨', t: `Style ${style} · ${color}` },
    { e: '🖼️', t: 'Aperçu avant de payer' },
  ];
  return (
    <Screen className="pres">
      <TopBar progress={p} label={label} onBack={() => navigate('/configurer/5')} />
      <h1 className="mega md center">{pub.texts['offer.title'].split(',')[0]},<br /><em>{pub.texts['offer.title'].split(',').slice(1).join(',').trim()}</em> 🎛️</h1>
      <CarPlayMockup cfg={show} photoSrc={photo} max={4} />
      <div className="chips" role="tablist" aria-label="Widget affiché">
        <button role="tab" aria-selected={active === 'all'} className={`chip ${active === 'all' ? 'on' : ''}`} onClick={() => setActive('all')}>Tous</button>
        {cfg.widgets.map((w) => <button key={w} role="tab" aria-selected={active === w} className={`chip ${active === w ? 'on' : ''}`} onClick={() => setActive(w)}>{itemById(pub, w)?.emoji}</button>)}
      </div>
      <p className="tiny muted center">Touche pour changer · {amb}</p>
      <div className="grid cols2 info">{cards.map((c) => <div className="card-dark" key={c.t}><span className="em">{c.e}</span><b>{c.t}</b></div>)}</div>
      <div className="dock"><Btn onClick={() => navigate('/questions/1')}>J'adore 😍</Btn></div>
    </Screen>
  );
}

export function Question({ n }: { n: number }) {
  useRequireConfig();
  const pub = useStore((s) => s.pub)!; const cfg = useStore((s) => s.config); const photo = useStore((s) => s.photo);
  const q = QUESTIONS[n - 1]; const { p, label } = progressFor(`/questions/${n}`);
  const [chosen, setChosen] = useState<boolean | null>(null);
  const answer = (v: boolean) => {
    if (chosen !== null) return;
    setChosen(v);
    updateConfig({ answers: { ...cfg.answers, [q.key]: v } });
    setTimeout(() => (n < QUESTIONS.length ? navigate(`/questions/${n + 1}`) : navigate('/studio')), 380);
  };
  return (
    <Screen className="question" key={n}>
      <TopBar progress={p} label={label} onBack={() => (n > 1 ? navigate(`/questions/${n - 1}`) : navigate('/presentation'))} />
      <div className="blur-bg" aria-hidden><CarPlayMockup cfg={cfg} photoSrc={photo} max={2} /></div>
      <div className="sheet" role="group" aria-labelledby="q-title">
        <h2 id="q-title">{q.text} <span aria-hidden>{q.emoji}</span></h2>
        <p className="muted tiny">{q.hint}</p>
        <div className="yn">
          <button className={`yn-btn ${chosen === false ? 'on-no' : ''}`} onClick={() => answer(false)} aria-pressed={chosen === false}>Non</button>
          <button className={`yn-btn yes ${chosen === true ? 'on' : ''}`} onClick={() => answer(true)} aria-pressed={chosen === true}>Oui</button>
        </div>
      </div>
    </Screen>
  );
}
