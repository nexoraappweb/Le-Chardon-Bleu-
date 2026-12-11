import { useEffect, useState } from 'react';
import { Btn, CarPlayMockup, Footer, Logo, Screen, WidgetCanvas, useImage } from '../components/ui';
import { items, resetConfig, useStore } from '../lib/store';
import { navigate } from '../lib/router';
import type { Config } from '../lib/types';

const DEMOS: Partial<Config>[] = [
  { style: 'tech', color: 'vert', ambiance: 'nuit', widgets: ['clock', 'weather', 'music'] },
  { style: 'luxe', color: 'or', ambiance: 'carbone', widgets: ['clock', 'calendar', 'music'] },
  { style: 'sport', color: 'rouge', ambiance: 'degrade', widgets: ['clock', 'weather', 'calendar'] },
  { style: 'festif', color: 'rose', ambiance: 'aurore', widgets: ['music', 'custom', 'weather'] },
];

export function Home() {
  const pub = useStore((s) => s.pub)!;
  const t = pub.texts;
  const [i, setI] = useState(0);
  useEffect(() => {
    if (matchMedia('(prefers-reduced-motion: reduce)').matches) return;
    const id = setInterval(() => setI((x) => (x + 1) % DEMOS.length), 3200); return () => clearInterval(id);
  }, []);
  const demo: Config = { widgets: [], format: 'medium', style: 'tech', color: 'vert', ambiance: 'nuit', answers: {}, customText: 'Bonne route', placements: {}, offerId: null, ...DEMOS[i] } as Config;
  const demoPhoto = useImage(null);
  const nStyles = items(pub, 'style').length, nWidgets = items(pub, 'widget').length;
  const start = () => { navigate('/configurer/1'); };

  const trust = [
    { big: String(nWidgets), small: 'types de widgets' },
    { big: String(nStyles), small: 'styles visuels' },
    { big: 'PNG', small: 'aux dimensions exactes' },
    { big: 'Stripe', small: 'paiement sécurisé' },
  ];
  return (
    <Screen className="home">
      <header className="home-head"><Logo /><button className="pill" onClick={start}>Configurer</button></header>
      <section className="hero">
        <h1 className="mega"><span>{t['home.title1']}</span><br /><em>{t['home.title2']}</em></h1>
        <p className="sub">{t['home.subtitle']}</p>
        <div className="trust" role="list">
          {trust.map((x) => <div role="listitem" className="trust-card" key={x.small}><b>{x.big}</b><span>{x.small}</span></div>)}
        </div>
        <CarPlayMockup cfg={demo} photoSrc={null} max={3} caption="Aperçu de démonstration — compose le tien en 2 minutes" />
        <Btn className="big" onClick={start}>{t['home.cta']} →</Btn>
        <p className="tiny muted center">Sans compte. Tu ne paies qu'après avoir vu ton aperçu.</p>
      </section>

      <section className="section">
        <h2 className="h2">Des widgets pour <em>tout ton écran</em></h2>
        <div className="showcase">
          {items(pub, 'widget').map((w) => (
            <figure key={w.id}>
              <WidgetCanvas pub={pub} cfg={{ ...demo, customText: 'Bonne route' }} widget={w.id} photo={demoPhoto} w={1014} h={474} width={300} />
              <figcaption>{w.emoji} {w.label}</figcaption>
            </figure>
          ))}
        </div>
      </section>

      <section className="section compat">
        <h2 className="h2">{t['compat.title']}</h2>
        <div className="card-dark"><p>{t['compat.text']}</p></div>
      </section>

      <section className="section">
        <h2 className="h2">{t['explain.title']}</h2>
        <ol className="how">
          <li><b>Compose</b><span>Widgets, format, style, couleur et ambiance, avec aperçu à chaque étape.</span></li>
          <li><b>Ajuste</b><span>Ajoute ta photo, cadre-la, vérifie le rendu jour et nuit.</span></li>
          <li><b>Reçois</b><span>Après paiement, télécharge ton pack de PNG aux dimensions exactes.</span></li>
        </ol>
        <Btn className="big" onClick={() => { resetConfig(); start(); }}>{t['home.cta']} →</Btn>
      </section>
      <Footer />
    </Screen>
  );
}
