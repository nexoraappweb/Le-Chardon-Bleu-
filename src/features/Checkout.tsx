import { useEffect, useRef, useState } from 'react';
import { Btn, CarPlayMockup, Screen, useRequireConfig } from '../components/ui';
import { api, eur } from '../lib/api';
import { buildExports, exportKey } from '../lib/exports';
import { navigate } from '../lib/router';
import { boot, getState, itemById, setState, useStore } from '../lib/store';
import { priceOf } from './Offer';

export function Checkout() {
  useRequireConfig();
  const pub = useStore((s) => s.pub)!; const cfg = useStore((s) => s.config); const photo = useStore((s) => s.photo); const discount = useStore((s) => s.discount);
  const offer = pub.offers.find((o) => o.id === cfg.offerId);
  const [form, setForm] = useState({ name: '', email: '', phone: '' });
  const [busy, setBusy] = useState(''); const [err, setErr] = useState(''); const [info, setInfo] = useState('');
  const shown = useRef<number | null>(null);
  useEffect(() => { if (!offer) navigate('/offre', true); }, [offer]);
  if (!offer) return null;
  const pr = priceOf(offer, discount); const fmt = itemById(pub, cfg.format);
  const set = (k: string) => (e: React.ChangeEvent<HTMLInputElement>) => setForm({ ...form, [k]: e.target.value });
  const valid = form.name.trim().length > 1 && /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(form.email);

  async function pay(e: React.FormEvent) {
    e.preventDefault(); setErr(''); setInfo('');
    try {
      setBusy('Préparation de tes fichiers…');
      const key = exportKey(cfg, photo);
      let files = getState().exports?.key === key ? getState().exports!.files : null;
      if (!files) { files = await buildExports(pub, cfg, photo, () => {}); setState({ exports: { key, files } }); }
      setBusy('Création de ta commande…');
      const o = await api<any>('POST', '/api/orders', { offerId: offer!.id, config: cfg, ...form });
      if (shown.current !== null && shown.current !== o.total_cents) { /* prix déjà confirmé */ }
      if (o.total_cents !== pr.total) {
        shown.current = o.total_cents;
        setInfo(`Le prix a été mis à jour par le serveur : ${eur(o.total_cents)}${o.discountNote ? ` (${o.discountNote.toLowerCase()})` : ''}. Vérifie puis valide à nouveau.`);
        if (o.discountNote) setState({ discount: null });
        await boot(); // recharge les tarifs publics (le serveur fait foi)
        setBusy(''); return;
      }
      setBusy('Envoi de ta personnalisation…');
      const payload = o.expectedFiles.map((name: string) => ({ name, dataUrl: files![name] }));
      if (payload.some((p: any) => !p.dataUrl)) throw new Error('Fichiers manquants, retourne au studio.');
      await api('POST', `/api/orders/${o.orderId}/files`, { files: payload });
      setBusy('Redirection vers le paiement sécurisé…');
      const { url } = await api<{ url: string }>('POST', `/api/orders/${o.orderId}/checkout`);
      window.location.assign(url);
    } catch (e: any) { setErr(e.message || 'Erreur'); setBusy(''); }
  }

  return (
    <Screen className="checkout has-bar-none">
      <header className="topbar"><button className="back" onClick={() => navigate('/offre')} aria-label="Retour">‹</button><h1 className="h2 grow">Ta commande</h1></header>
      <div className="card-dark"><CarPlayMockup cfg={cfg} photoSrc={photo} max={3} /></div>
      <div className="card-dark summary">
        <ul>
          <li><span>Formule</span><b>{offer.name}</b></li>
          <li><span>Widgets</span><b>{cfg.widgets.map((w) => itemById(pub, w)?.label).join(', ')}</b></li>
          <li><span>Format</span><b>{fmt?.label} · {fmt?.meta.w}×{fmt?.meta.h}</b></li>
          <li><span>Style · couleur</span><b>{itemById(pub, cfg.style)?.label} · {itemById(pub, cfg.color)?.label}</b></li>
          <li><span>Sous-total</span><b>{eur(pr.subtotal)}</b></li>
          {pr.off ? <li className="good"><span>Remise ({pr.percent} %)</span><b>−{eur(pr.off)}</b></li> : null}
          <li className="total"><span>Total</span><b>{eur(pr.total)}</b></li>
        </ul>
      </div>
      <form onSubmit={pay} className="panel" noValidate>
        <h2 className="h2">Tes coordonnées</h2>
        <label>Nom<input className="input" autoComplete="name" value={form.name} onChange={set('name')} required /></label>
        <label>E-mail<input className="input" type="email" autoComplete="email" inputMode="email" value={form.email} onChange={set('email')} required /></label>
        <label>Téléphone <small className="muted">(facultatif)</small><input className="input" type="tel" autoComplete="tel" inputMode="tel" value={form.phone} onChange={set('phone')} /></label>
        {!pub.stripeEnabled ? <p className="alert" role="alert">Le paiement n'est pas encore activé sur cette boutique. Aucune commande ne peut être payée pour le moment.</p> : null}
        {info ? <p className="note" role="status">{info}</p> : null}
        {err ? <p className="alert" role="alert">{err}</p> : null}
        <Btn type="submit" className="big" disabled={!valid || !pub.stripeEnabled} busy={Boolean(busy)}>{busy || `Payer ${eur(pr.total)}`}</Btn>
        <p className="tiny muted center">🔒 Paiement traité par Stripe (cartes, Apple Pay si disponible sur ton appareil). DASHMADE ne stocke aucune donnée bancaire.</p>
      </form>
    </Screen>
  );
}

export function Thanks() {
  const pub = useStore((s) => s.pub)!;
  const q = new URLSearchParams(location.search); const id = q.get('o') || ''; const tk = q.get('t') || '';
  const [data, setData] = useState<any>(null); const [err, setErr] = useState('');
  useEffect(() => {
    if (!id || !tk) { setErr('Lien de commande incomplet.'); return; }
    let alive = true; let tries = 0;
    const poll = async () => {
      try {
        const r = await api<any>('GET', `/api/orders/${id}/status?t=${encodeURIComponent(tk)}`); if (!alive) return; setData(r);
        if (r.status === 'pending' && tries++ < 30) setTimeout(poll, 2000);
      } catch (e: any) { if (alive) setErr(e.message); }
    };
    poll(); return () => { alive = false; };
  }, [id, tk]);
  const dl = (path: string) => `/api/orders/${id}/${path}${path.includes('?') ? '&' : '?'}t=${encodeURIComponent(tk)}`;
  return (
    <Screen className="thanks">
      {err ? <div className="alert"><p>{err}</p><a href="#/">Retour à l'accueil</a></div> : !data ? <p className="center muted">Vérification de ton paiement…</p> : data.status === 'paid' ? (
        <>
          <h1 className="mega md center">Merci ! <em>Ta commande est confirmée</em> ✅</h1>
          <p className="sub center">Un récapitulatif est associé à {data.email}. Récupère tes fichiers ci-dessous.</p>
          <a className="btn btn-primary big" href={dl('pack.zip')} download>Télécharger le pack ZIP</a>
          <h2 className="h2">Tes fichiers</h2>
          <ul className="files">{data.files.map((f: any) => <li key={f.id}><a href={dl(`files/${f.id}`)} download>{f.name}</a><small>{Math.round(f.size / 1024)} Ko</small></li>)}</ul>
          <div className="card-dark"><b>Comment les utiliser</b><p className="muted">Importe ces PNG comme visuels de tes widgets dans l'app de widgets WidgetKit de ton choix. L'affichage sur CarPlay dépend de ta version d'iOS et de ton véhicule. Garde cette page : le lien reste valable.</p></div>
        </>
      ) : data.status === 'pending' ? (
        <><h1 className="mega md center">Paiement <em>en attente</em> ⏳</h1><p className="sub center">Nous attendons la confirmation de Stripe. Cette page se met à jour automatiquement.</p></>
      ) : (
        <><h1 className="mega md center">Paiement <em>non abouti</em></h1><p className="sub center">Aucun débit n'a été confirmé pour cette commande.</p><a className="btn btn-primary big" href="#/offre">Reprendre ma commande</a></>
      )}
      <p className="tiny muted center">{pub.texts['legal.disclaimer']}</p>
    </Screen>
  );
}
