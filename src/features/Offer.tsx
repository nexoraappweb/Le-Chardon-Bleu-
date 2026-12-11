import { useEffect, useMemo, useState } from 'react';
import { Btn, CarPlayMockup, Footer, Screen, Stars, WidgetCanvas, useImage, useRequireConfig } from '../components/ui';
import { eur } from '../lib/api';
import { itemById, updateConfig, useStore } from '../lib/store';
import { navigate } from '../lib/router';
import type { Discount, Offer as OfferT } from '../lib/types';

export const usable = (d: Discount | null) => (d && !d.consumed && Date.parse(d.expiresAt) > Date.now() ? d : null);
export function priceOf(o: OfferT, d: Discount | null) {
  const u = usable(d); const off = u ? Math.round((o.price_cents * u.percent) / 100) : 0;
  return { subtotal: o.price_cents, off, total: o.price_cents - off, percent: u?.percent || 0 };
}

function Timer({ d }: { d: Discount }) {
  const [, tick] = useState(0);
  useEffect(() => { const id = setInterval(() => tick((x) => x + 1), 1000); return () => clearInterval(id); }, []);
  const s = Math.max(0, Math.floor((Date.parse(d.expiresAt) - Date.now()) / 1000));
  if (!s) return null;
  return <div className="promo-bar" role="status">Remise {d.percent} % réservée pendant <b className="mono">{String(Math.floor(s / 60)).padStart(2, '0')}:{String(s % 60).padStart(2, '0')}</b></div>;
}

export function Offer() {
  useRequireConfig();
  const pub = useStore((s) => s.pub)!; const cfg = useStore((s) => s.config); const photo = useStore((s) => s.photo); const discount = useStore((s) => s.discount);
  const [mode, setMode] = useState<'night' | 'day'>('night');
  const [open, setOpen] = useState<string | null>(null);
  const photoImg = useImage(photo);
  const fmt = itemById(pub, cfg.format);
  const offers = pub.offers.slice().sort((a, b) => a.sort - b.sort);
  const fits = (o: OfferT) => o.max_widgets >= cfg.widgets.length;
  const recommended = useMemo(() => offers.find((o) => fits(o) && (!cfg.answers.dayNight || o.variants)) || offers.find(fits) || null, [offers, cfg]); // eslint-disable-line
  const sel = offers.find((o) => o.id === cfg.offerId && fits(o)) || recommended;
  useEffect(() => { if (sel && cfg.offerId !== sel.id) updateConfig({ offerId: sel.id }); }, [sel?.id]); // eslint-disable-line
  const pr = sel ? priceOf(sel, discount) : null;
  const d = usable(discount);
  const testimonials = pub.testimonials.filter((t) => pub.devMode || t.verified);
  const files = cfg.widgets.length * (cfg.answers.dayNight && sel?.variants ? 2 : 1);
  const email = String(pub.settings['support.email'] || ''), phone = String(pub.settings['support.phone'] || ''), hours = String(pub.settings['support.hours'] || '');
  const style = itemById(pub, cfg.style)?.label, color = itemById(pub, cfg.color)?.label, amb = itemById(pub, cfg.ambiance)?.label;
  const dayNightLost = cfg.answers.dayNight && sel && !sel.variants;
  const go = () => { if (sel) navigate('/commande'); };

  if (!sel) return <Screen><p className="center">Aucune formule ne correspond à {cfg.widgets.length} widgets. <a href="#/configurer/1">Modifier ma sélection</a></p></Screen>;
  return (
    <Screen className="offer has-bar">
      {discount && d ? <Timer d={discount} /> : null}
      <h1 className="mega md center">{pub.texts['offer.title'].split(',')[0]},<br /><em>{pub.texts['offer.title'].split(',').slice(1).join(',').trim()}</em> 🎛️</h1>
      <CarPlayMockup cfg={cfg} photoSrc={photo} mode={mode} max={4} />
      <div className="trust3">
        <div className="trust-card"><b>PNG</b><span>aux dimensions exactes</span></div>
        <div className="trust-card"><b>Instantané</b><span>téléchargement après paiement</span></div>
        <div className="trust-card"><b>Stripe</b><span>paiement sécurisé</span></div>
      </div>

      <h2 className="h2">Ta <em>personnalisation</em></h2>
      <div className="card-dark summary">
        <ul>
          <li><span>Widgets</span><b>{cfg.widgets.map((w) => itemById(pub, w)?.label).join(', ')}</b></li>
          <li><span>Format</span><b>{fmt?.label} · {fmt?.meta.w}×{fmt?.meta.h}</b></li>
          <li><span>Style</span><b>{style}</b></li>
          <li><span>Couleur</span><b>{color}</b></li>
          <li><span>Ambiance</span><b>{amb}</b></li>
        </ul>
        <a className="link" href="#/configurer/1">Modifier</a>
      </div>

      <h2 className="h2">Démonstration <em>visuelle</em></h2>
      {cfg.answers.dayNight ? (
        <div className="seg"><button className={mode === 'night' ? 'on' : ''} onClick={() => setMode('night')}>🌙 Nuit</button><button className={mode === 'day' ? 'on' : ''} onClick={() => setMode('day')}>☀️ Jour</button></div>
      ) : null}
      <div className="demo-row">
        {cfg.widgets.map((w) => fmt && <WidgetCanvas key={w} pub={pub} cfg={cfg} widget={w} photo={photoImg} mode={mode} w={fmt.meta.w!} h={fmt.meta.h!} width={320} />)}
      </div>

      <h2 className="h2">Ce que tu <em>gagnes</em></h2>
      <div className="grid cols2 info">
        {[['📐', 'Dimensions exactes, sans calcul'], ['🎯', 'Cadrage guidé avec aperçu'], ['🌗', cfg.answers.dayNight ? 'Versions jour et nuit' : 'Rendu optimisé nuit'], ['⚡', 'Fichiers prêts juste après paiement']].map(([e, t]) =>
          <div className="card-dark" key={t}><span className="em">{e}</span><b>{t}</b></div>)}
      </div>

      <h2 className="h2" id="formules">Choisis ta <em>formule</em></h2>
      <div className="offers" role="radiogroup" aria-label="Formules">
        {offers.map((o) => {
          const p = priceOf(o, discount); const ok = fits(o); const on = sel.id === o.id;
          return (
            <button key={o.id} role="radio" aria-checked={on} disabled={!ok} className={`offer-card ${on ? 'on' : ''} ${o.popular ? 'pop' : ''}`} onClick={() => updateConfig({ offerId: o.id })}>
              {o.badge ? <span className="badge">✓ {o.badge}</span> : null}
              <span className="radio" aria-hidden />
              <span className="oc-main"><b>{o.name}</b><small>{o.tagline}</small>
                <ul>{o.features.map((f) => <li key={f}>{f}</li>)}</ul>
                {!ok ? <em className="warn">Limité à {o.max_widgets} widget{o.max_widgets > 1 ? 's' : ''} (tu en as {cfg.widgets.length})</em> : null}
              </span>
              <span className="oc-price">{p.off ? <s>{eur(p.subtotal)}</s> : null}<b>{eur(p.total)}</b>{p.off ? <small>−{p.percent} %</small> : <small>paiement unique</small>}</span>
            </button>
          );
        })}
      </div>
      {dayNightLost ? <p className="note">Tu as demandé des versions jour et nuit : elles sont incluses à partir d'une autre formule. Cette formule fournit la version nuit uniquement.</p> : null}
      {pub.devMode && sel.provisional ? <p className="dev-flag">Tarif provisoire (développement) — à valider dans l'administration.</p> : null}

      <h2 className="h2">Tes <em>économies</em></h2>
      <div className="card-dark savings">
        {pr && pr.off > 0 ? (
          <ul>
            <li><span>Prix de la formule</span><b>{eur(pr.subtotal)}</b></li>
            <li className="good"><span>Remise de bienvenue ({pr.percent} %)</span><b>−{eur(pr.off)}</b></li>
            <li className="total"><span>Tu paies</span><b>{eur(pr.total)}</b></li>
          </ul>
        ) : <p>Pas de remise active sur cette commande. Prix tout compris, paiement unique, sans abonnement : <b>{eur(sel.price_cents)}</b>.</p>}
      </div>

      {testimonials.length ? (
        <>
          <h2 className="h2">Ils ont <em>personnalisé</em></h2>
          <div className="hscroll">
            {testimonials.map((t) => (
              <article className="review" key={t.id}>
                <Stars n={t.stars} /><p>{t.body}</p><small>{t.author}{t.source ? ` · ${t.source}` : ''}</small>
                {!t.verified ? <span className="example">Exemple de présentation</span> : null}
              </article>
            ))}
          </div>
        </>
      ) : null}

      <h2 className="h2">Avant / <em>après</em></h2>
      <div className="compare">
        <div className="card-dark bad"><h3>Personnalisation classique</h3>
          {['Chercher les bonnes dimensions à la main', 'Recadrer chaque image soi-même', 'Tester, rater, recommencer', 'Fichiers au mauvais format'].map((x) => <p key={x}><i>✕</i>{x}</p>)}</div>
        <div className="card-dark good"><h3>Avec DASHMADE</h3>
          {['Dimensions exactes calculées pour toi', 'Cadrage guidé avec aperçu CarPlay', 'Rendu vérifié avant paiement', 'Pack PNG prêt à utiliser'].map((x) => <p key={x}><i>✓</i>{x}</p>)}</div>
      </div>

      <h2 className="h2">Ce que tu <em>reçois</em></h2>
      <div className="card-dark receive">
        <ul>
          <li>✓ <b>{files} image{files > 1 ? 's' : ''} PNG</b> en {fmt?.meta.w}×{fmt?.meta.h} px</li>
          {cfg.answers.dayNight && sel.variants ? <li>✓ Versions jour et nuit de chaque widget</li> : null}
          <li>✓ Un pack ZIP téléchargeable + fichier de réglages et mode d'emploi</li>
        </ul>
        <h3>Ce que tu ne reçois pas</h3>
        <ul className="no"><li>✕ Aucune lecture de vidéos ou de streaming sur CarPlay</li><li>✕ Pas d'application Apple : l'affichage CarPlay dépend de ton iOS et de ton véhicule</li></ul>
      </div>

      {pub.settings['guarantee.enabled'] && String(pub.settings['guarantee.text']) ? (
        <div className="card-dark guarantee"><b>🛡️ Garantie</b><p>{String(pub.settings['guarantee.text'])}</p></div>
      ) : pub.devMode ? <div className="card-dark dev-flag"><b>🛡️ Garantie</b><p>Section masquée en production tant que les conditions ne sont pas validées dans l'administration.</p></div> : null}

      <h2 className="h2">Questions <em>fréquentes</em></h2>
      <div className="faq">
        {pub.faqs.map((f) => (
          <div key={f.id} className={`faq-item ${open === f.id ? 'open' : ''}`}>
            <button aria-expanded={open === f.id} onClick={() => setOpen(open === f.id ? null : f.id)}>{f.question}<i aria-hidden>{open === f.id ? '−' : '+'}</i></button>
            <div className="faq-a" hidden={open !== f.id}><p>{f.answer}</p></div>
          </div>
        ))}
      </div>

      <h2 className="h2">Un souci ? <em>On est là</em></h2>
      <div className="card-dark support">
        {email || phone ? (<>
          {email ? <p>✉️ <a href={`mailto:${email}`}>{email}</a></p> : null}
          {phone ? <p>📞 <a href={`tel:${phone.replace(/\s/g, '')}`}>{phone}</a></p> : null}
          {hours ? <p className="muted tiny">{hours}</p> : null}
        </>) : <p className={pub.devMode ? 'dev-flag' : ''}>Coordonnées de support à renseigner dans l'administration.</p>}
      </div>

      <Btn className="big" onClick={go}>Commander · {pr ? eur(pr.total) : ''}</Btn>
      <Footer />

      <div className="buybar" role="region" aria-label="Commande">
        <div><b>{pr ? eur(pr.total) : ''}</b><small>{sel.name}{pr?.off ? ` · −${pr.percent} %` : ''}</small></div>
        <Btn onClick={go}>Commander</Btn>
      </div>
    </Screen>
  );
}
