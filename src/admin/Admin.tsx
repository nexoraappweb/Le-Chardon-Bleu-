import { useCallback, useEffect, useState } from 'react';
import { api, ApiError, eur } from '../lib/api';
import { Logo } from '../components/ui';
import { boot } from '../lib/store';

type Field = { key: string; label: string; type: 'text' | 'area' | 'int' | 'bool' | 'cents' | 'lines' | 'hex' | 'select'; opts?: string[]; hint?: string; meta?: boolean };
interface Spec { table: string; title: string; fields: Field[]; cols: string[]; blank: Record<string, any>; create?: boolean; remove?: boolean; idField?: boolean; help?: string }

const SPECS: Record<string, Spec> = {
  offers: {
    table: 'offers', title: 'Offres & tarifs', create: true, remove: true, cols: ['name', 'price_cents', 'max_widgets', 'active'],
    help: 'Les tarifs sont ceux appliqués au paiement (vérifiés côté serveur). Décoche « provisoire » une fois le prix validé.',
    fields: [
      { key: 'name', label: 'Nom', type: 'text' }, { key: 'tagline', label: 'Accroche', type: 'text' },
      { key: 'price_cents', label: 'Prix (€)', type: 'cents' }, { key: 'compare_cents', label: 'Prix barré (€, facultatif)', type: 'cents' },
      { key: 'badge', label: 'Badge', type: 'text' }, { key: 'max_widgets', label: 'Widgets max', type: 'int' },
      { key: 'variants', label: 'Inclut versions jour/nuit', type: 'bool' }, { key: 'popular', label: 'Mise en avant', type: 'bool' },
      { key: 'features', label: 'Contenu (une ligne par élément)', type: 'lines' }, { key: 'sort', label: 'Ordre', type: 'int' },
      { key: 'provisional', label: 'Tarif provisoire (à valider)', type: 'bool' }, { key: 'active', label: 'Actif', type: 'bool' },
    ],
    blank: { name: '', tagline: '', price_cents: 0, compare_cents: null, badge: '', popular: false, max_widgets: 1, variants: false, features: [], sort: 9, provisional: true, active: false },
  },
  discount_rules: {
    table: 'discount_rules', title: 'Réductions (carte à gratter)', create: true, remove: true, cols: ['label', 'percent', 'weight', 'active'],
    help: 'La remise est tirée au sort côté serveur selon le poids. Probabilité = poids / somme des poids actifs. Activez le jeu dans Réglages.',
    fields: [{ key: 'label', label: 'Libellé', type: 'text' }, { key: 'percent', label: 'Réduction (%)', type: 'int' }, { key: 'weight', label: 'Poids (probabilité relative)', type: 'int' }, { key: 'active', label: 'Active', type: 'bool' }],
    blank: { label: '', percent: 10, weight: 10, active: false },
  },
  catalog_items: {
    table: 'catalog_items', title: 'Catalogue (widgets, styles, couleurs…)', create: true, remove: true, idField: true, cols: ['kind', 'label', 'emoji', 'active'],
    help: 'Tu peux renommer, réordonner, activer/désactiver tout élément. Seules les couleurs peuvent être créées ici : un nouveau widget, style ou format demande un rendu codé.',
    fields: [{ key: 'label', label: 'Nom', type: 'text' }, { key: 'description', label: 'Description', type: 'text' }, { key: 'emoji', label: 'Emoji', type: 'text' },
      { key: 'hex', label: 'Couleur (#rrggbb, pour les couleurs)', type: 'hex', meta: true }, { key: 'sort', label: 'Ordre', type: 'int' }, { key: 'active', label: 'Actif', type: 'bool' }],
    blank: { kind: 'color', label: '', description: '', emoji: '🎨', meta: { hex: '#20e0d0' }, sort: 20, active: true },
  },
  testimonials: {
    table: 'testimonials', title: 'Témoignages', create: true, remove: true, cols: ['author', 'stars', 'verified', 'active'],
    help: 'Seuls les avis cochés « authentique » sont affichés en production. Les autres sont des exemples visibles uniquement en développement.',
    fields: [{ key: 'author', label: 'Auteur', type: 'text' }, { key: 'source', label: 'Source', type: 'text' }, { key: 'stars', label: 'Étoiles (1-5)', type: 'int' }, { key: 'body', label: 'Avis', type: 'area' },
      { key: 'verified', label: 'Avis authentique', type: 'bool' }, { key: 'sort', label: 'Ordre', type: 'int' }, { key: 'active', label: 'Actif', type: 'bool' }],
    blank: { author: '', source: '', stars: 5, body: '', verified: false, sort: 9, active: true },
  },
  faqs: {
    table: 'faqs', title: 'FAQ', create: true, remove: true, cols: ['question', 'active'],
    fields: [{ key: 'question', label: 'Question', type: 'text' }, { key: 'answer', label: 'Réponse', type: 'area' }, { key: 'sort', label: 'Ordre', type: 'int' }, { key: 'active', label: 'Active', type: 'bool' }],
    blank: { question: '', answer: '', sort: 9, active: true },
  },
};

const SETTING_LABELS: Record<string, string> = {
  'shop.name': 'Nom de la boutique', 'support.email': 'E-mail de support', 'support.phone': 'Téléphone de support', 'support.hours': 'Horaires de support',
  'scratch.enabled': 'Activer la carte à gratter', 'scratch.validMinutes': 'Validité de la remise (minutes)', 'scratch.perIpPerDay': 'Cartes max. par connexion et par jour',
  'guarantee.enabled': 'Afficher la garantie (conditions validées)', 'guarantee.text': 'Texte de la garantie', currency: 'Devise (code ISO, ex. eur)',
};

function useLoad<T>(fn: () => Promise<T>, deps: any[] = []) {
  const [data, setData] = useState<T | null>(null); const [err, setErr] = useState('');
  const reload = useCallback(() => { fn().then(setData).catch((e) => setErr(e.message)); }, deps); // eslint-disable-line
  useEffect(reload, [reload]);
  return { data, err, reload, setData };
}

function Editor({ spec, row, onSave, onCancel }: { spec: Spec; row: any; onSave: (r: any) => Promise<void>; onCancel: () => void }) {
  const [v, setV] = useState<any>(() => ({ ...row, features: Array.isArray(row.features) ? row.features.join('\n') : row.features }));
  const [err, setErr] = useState(''); const [busy, setBusy] = useState(false);
  const get = (f: Field) => (f.meta ? v.meta?.[f.key] ?? '' : v[f.key] ?? '');
  const put = (f: Field, val: any) => setV(f.meta ? { ...v, meta: { ...(v.meta || {}), [f.key]: val } } : { ...v, [f.key]: val });
  async function submit(e: React.FormEvent) {
    e.preventDefault(); setBusy(true); setErr('');
    try { const out = { ...v }; if (typeof out.features === 'string') out.features = out.features.split('\n').map((s: string) => s.trim()).filter(Boolean); await onSave(out); }
    catch (e: any) { setErr(e.message); } finally { setBusy(false); }
  }
  const isNew = !row.created_at;
  return (
    <form className="ad-form" onSubmit={submit}>
      {isNew && spec.idField ? <label>Identifiant (minuscules, tirets)<input className="input" value={v.id || ''} onChange={(e) => setV({ ...v, id: e.target.value })} required /></label> : null}
      {spec.table === 'catalog_items' && isNew ? <p className="tiny muted">Type : couleur</p> : null}
      {spec.fields.filter((f) => !(f.key === 'hex' && v.kind && v.kind !== 'color')).map((f) => (
        <label key={f.key} className={f.type === 'bool' ? 'check-row' : ''}>
          {f.type === 'bool' ? <input type="checkbox" checked={Boolean(get(f))} onChange={(e) => put(f, e.target.checked)} /> : null}
          <span>{f.label}</span>
          {f.type === 'text' || f.type === 'hex' ? <input className="input" value={get(f)} onChange={(e) => put(f, e.target.value)} /> : null}
          {f.type === 'area' || f.type === 'lines' ? <textarea className="input" rows={f.type === 'lines' ? 5 : 4} value={get(f)} onChange={(e) => put(f, e.target.value)} /> : null}
          {f.type === 'int' ? <input className="input" type="number" min={0} value={get(f)} onChange={(e) => put(f, e.target.value === '' ? '' : Number(e.target.value))} /> : null}
          {f.type === 'cents' ? <input className="input" type="number" min={0} step="0.01" value={get(f) === null || get(f) === '' ? '' : (Number(get(f)) / 100).toFixed(2)} onChange={(e) => put(f, e.target.value === '' ? null : Math.round(Number(e.target.value) * 100))} /> : null}
        </label>
      ))}
      {err ? <p className="alert" role="alert">{err}</p> : null}
      <div className="row"><button className="btn btn-primary" disabled={busy}>Enregistrer</button><button type="button" className="btn btn-ghost" onClick={onCancel}>Annuler</button></div>
    </form>
  );
}

function Crud({ spec }: { spec: Spec }) {
  const { data, err, reload } = useLoad(() => api<any[]>('GET', `/api/admin/${spec.table}`), [spec.table]);
  const [edit, setEdit] = useState<any>(null);
  const afterSave = () => { setEdit(null); reload(); boot(); };
  async function save(r: any) {
    const body = { ...r }; delete body.created_at;
    if (r.created_at) await api('PUT', `/api/admin/${spec.table}/${r.id}`, body); else await api('POST', `/api/admin/${spec.table}`, body);
    afterSave();
  }
  async function del(r: any) { if (!confirm('Supprimer définitivement ?')) return; try { await api('DELETE', `/api/admin/${spec.table}/${r.id}`); afterSave(); } catch (e: any) { alert(e.message); } }
  const cell = (r: any, c: string) => {
    const v = r[c];
    if (typeof v === 'boolean') return v ? '✓' : '—';
    if (c === 'price_cents') return eur(v) + (r.provisional ? ' (provisoire)' : '');
    return String(v ?? '');
  };
  return (
    <section>
      <h2>{spec.title}</h2>
      {spec.help ? <p className="muted tiny">{spec.help}</p> : null}
      {err ? <p className="alert">{err}</p> : null}
      {spec.create ? <button className="btn btn-dark" onClick={() => setEdit({ ...spec.blank })}>+ Ajouter</button> : null}
      {edit ? <Editor spec={spec} row={edit} onSave={save} onCancel={() => setEdit(null)} /> : null}
      <div className="ad-table-wrap"><table className="ad-table"><thead><tr>{spec.cols.map((c) => <th key={c}>{c}</th>)}<th /></tr></thead>
        <tbody>{(data || []).map((r) => (
          <tr key={r.id}>{spec.cols.map((c) => <td key={c}>{cell(r, c)}</td>)}
            <td className="act"><button className="link" onClick={() => setEdit({ ...r })}>Modifier</button>{spec.remove ? <button className="link danger" onClick={() => del(r)}>Supprimer</button> : null}</td></tr>))}</tbody></table></div>
    </section>
  );
}

function KV({ table, title, labels, help }: { table: 'settings' | 'texts'; title: string; labels?: Record<string, string>; help?: string }) {
  const { data, err } = useLoad(() => api<Record<string, any>>('GET', `/api/admin/${table}`), [table]);
  const [v, setV] = useState<Record<string, any>>({}); const [msg, setMsg] = useState('');
  useEffect(() => { if (data) setV(data); }, [data]);
  async function save(e: React.FormEvent) {
    e.preventDefault(); setMsg('');
    try { await api('PUT', `/api/admin/${table}`, v); setMsg('Enregistré ✓'); boot(); } catch (e: any) { setMsg(e.message); }
  }
  return (
    <section><h2>{title}</h2>{help ? <p className="muted tiny">{help}</p> : null}{err ? <p className="alert">{err}</p> : null}
      <form className="ad-form" onSubmit={save}>
        {Object.entries(v).map(([k, val]) => (
          <label key={k} className={typeof val === 'boolean' ? 'check-row' : ''}>
            {typeof val === 'boolean' ? <input type="checkbox" checked={val} onChange={(e) => setV({ ...v, [k]: e.target.checked })} /> : null}
            <span>{labels?.[k] || k} <small className="muted mono">{k}</small></span>
            {typeof val === 'number' ? <input className="input" type="number" value={val} onChange={(e) => setV({ ...v, [k]: Number(e.target.value) })} /> : null}
            {typeof val === 'string' ? (val.length > 70 || k.includes('text') ? <textarea className="input" rows={3} value={val} onChange={(e) => setV({ ...v, [k]: e.target.value })} /> : <input className="input" value={val} onChange={(e) => setV({ ...v, [k]: e.target.value })} />) : null}
          </label>))}
        <div className="row"><button className="btn btn-primary">Enregistrer</button><span role="status">{msg}</span></div>
      </form></section>
  );
}

function Orders() {
  const { data, err, reload } = useLoad(() => api<any[]>('GET', '/api/admin/orders'));
  const [sel, setSel] = useState<any>(null);
  async function open(id: string) { setSel(await api('GET', `/api/admin/orders/${id}`)); }
  async function status(id: string, s: string) { await api('PUT', `/api/admin/orders/${id}`, { status: s }); reload(); if (sel) open(id); }
  return (
    <section><h2>Commandes</h2>{err ? <p className="alert">{err}</p> : null}
      <div className="ad-table-wrap"><table className="ad-table"><thead><tr><th>Date</th><th>Client</th><th>Formule</th><th>Total</th><th>Statut</th><th /></tr></thead>
        <tbody>{(data || []).map((o) => (
          <tr key={o.id}><td>{new Date(o.created_at).toLocaleString('fr-FR')}</td><td>{o.name}<br /><small className="muted">{o.email}</small></td><td>{o.offer_name}</td>
            <td>{eur(o.total_cents, o.currency)}{o.discount_percent ? <small className="muted"> (−{o.discount_percent}%)</small> : null}</td>
            <td><span className={`st st-${o.status}`}>{o.status}</span></td><td className="act"><button className="link" onClick={() => open(o.id)}>Détail</button></td></tr>))}</tbody></table></div>
      {sel ? (
        <div className="ad-detail card-dark">
          <h3>Commande {sel.id.slice(0, 8)}</h3>
          <p>{sel.name} · {sel.email} {sel.phone ? `· ${sel.phone}` : ''}</p>
          <p>Statut : <select value={sel.status} onChange={(e) => status(sel.id, e.target.value)}>{['pending', 'paid', 'failed', 'canceled', 'refunded'].map((s) => <option key={s}>{s}</option>)}</select>
            <small className="muted"> — modifier le statut ici ne déclenche aucun remboursement Stripe.</small></p>
          <p>Sous-total {eur(sel.subtotal_cents)} · remise {sel.discount_percent}% · <b>total {eur(sel.total_cents)}</b></p>
          <pre className="mono">{JSON.stringify(sel.config, null, 2)}</pre>
          <p>Fichiers : {sel.files.map((f: any) => f.name).join(', ') || '—'}</p>
          {sel.files.length ? <a className="btn btn-dark" href={`/api/admin/orders/${sel.id}/pack.zip`}>Télécharger le pack ZIP</a> : null}
          <button className="link" onClick={() => setSel(null)}>Fermer</button>
        </div>) : null}
    </section>
  );
}

function Customers() {
  const { data, err } = useLoad(() => api<any[]>('GET', '/api/admin/customers'));
  return (<section><h2>Clients</h2>{err ? <p className="alert">{err}</p> : null}
    <div className="ad-table-wrap"><table className="ad-table"><thead><tr><th>Nom</th><th>E-mail</th><th>Téléphone</th><th>Commandes payées</th><th>Depuis</th></tr></thead>
      <tbody>{(data || []).map((c) => <tr key={c.id}><td>{c.name}</td><td>{c.email}</td><td>{c.phone}</td><td>{c.orders_count}</td><td>{new Date(c.created_at).toLocaleDateString('fr-FR')}</td></tr>)}</tbody></table></div></section>);
}

function Visuals() {
  const { data, err, reload } = useLoad(() => api<any[]>('GET', '/api/admin/assets'));
  const [msg, setMsg] = useState('');
  async function upload(kind: string, f?: File) {
    if (!f) return; setMsg('');
    if (!/^image\/(png|jpeg|webp)$/.test(f.type)) { setMsg('PNG, JPEG ou WebP uniquement.'); return; }
    const dataUrl: string = await new Promise((res) => { const r = new FileReader(); r.onload = () => res(String(r.result)); r.readAsDataURL(f); });
    try { await api('POST', '/api/admin/assets', { kind, name: f.name, dataUrl }); setMsg('Visuel enregistré ✓'); reload(); boot(); } catch (e: any) { setMsg(e.message); }
  }
  const logo = (data || []).find((a) => a.kind === 'logo');
  return (<section><h2>Visuels</h2><p className="muted tiny">Le logo officiel est affiché sans déformation dans l'accueil, le configurateur, l'offre, la commande, le pied de page et l'administration. Sans logo importé, le nom de la boutique est affiché en texte.</p>
    {err ? <p className="alert">{err}</p> : null}
    <div className="card-dark"><h3>Logo (PNG ou WebP transparent recommandé, 3 Mo max)</h3>
      {logo ? <img src={`/api/assets/${logo.id}`} alt="Logo actuel" style={{ maxHeight: 64, background: '#111', padding: 8, borderRadius: 8 }} /> : <p className="muted">Aucun logo importé.</p>}
      <input type="file" accept="image/png,image/jpeg,image/webp" onChange={(e) => upload('logo', e.target.files?.[0])} />
      {logo ? <button className="link danger" onClick={async () => { await api('DELETE', `/api/admin/assets/${logo.id}`); reload(); boot(); }}>Retirer le logo</button> : null}
      <p role="status">{msg}</p></div></section>);
}

function Dashboard() {
  const { data, err } = useLoad(() => api<any>('GET', '/api/admin/stats'));
  if (err) return <p className="alert">{err}</p>; if (!data) return <p>Chargement…</p>;
  const tiles = [['Commandes payées', data.paid], ['En attente', data.pending], ['Chiffre d\'affaires', eur(data.revenue_cents)], ['Visiteurs configurés', data.sessions], ['Cartes grattées', data.scratched], ['Clients', data.customers]];
  return (<section><h2>Tableau de bord</h2>
    <div className="grid cols3 tiles">{tiles.map(([l, v]) => <div className="card-dark tile" key={String(l)}><small className="muted">{l}</small><b>{v}</b></div>)}</div>
    <h3>État des intégrations</h3>
    <ul className="status">
      <li className={data.stripeEnabled ? 'ok' : 'ko'}>Stripe : {data.stripeEnabled ? 'clé configurée' : 'non configuré (STRIPE_SECRET_KEY)'}</li>
      <li className={data.webhookEnabled ? 'ok' : 'ko'}>Webhook Stripe : {data.webhookEnabled ? 'secret configuré' : 'non configuré (STRIPE_WEBHOOK_SECRET) — le retour client reste vérifié auprès de Stripe'}</li>
      <li className={data.storeMode === 'supabase' ? 'ok' : 'ko'}>Données : {data.storeMode === 'supabase' ? 'Supabase' : 'fichier local (développement uniquement)'}</li>
      <li className={data.provisionalOffers ? 'ko' : 'ok'}>Tarifs : {data.provisionalOffers ? `${data.provisionalOffers} offre(s) encore marquée(s) provisoire(s)` : 'tous validés'}</li>
    </ul></section>);
}

const TABS: [string, string][] = [['dash', 'Tableau de bord'], ['orders', 'Commandes'], ['customers', 'Clients'], ['catalog_items', 'Catalogue'], ['offers', 'Offres & tarifs'], ['discount_rules', 'Réductions'],
  ['testimonials', 'Témoignages'], ['faqs', 'FAQ'], ['texts', 'Textes'], ['visuals', 'Visuels'], ['settings', 'Réglages']];

export function Admin() {
  const [me, setMe] = useState<{ admin: boolean; configured: boolean; email: string | null } | null>(null);
  const [tab, setTab] = useState('dash');
  const [f, setF] = useState({ email: '', password: '' }); const [err, setErr] = useState('');
  useEffect(() => { api('GET', '/api/admin/me').then(setMe).catch(() => setMe({ admin: false, configured: false, email: null })); }, []);
  async function login(e: React.FormEvent) {
    e.preventDefault(); setErr('');
    try { await api('POST', '/api/admin/login', f); setMe(await api('GET', '/api/admin/me')); } catch (e: any) { setErr(e instanceof ApiError ? e.message : 'Erreur'); }
  }
  if (!me) return <main className="screen"><p>Chargement…</p></main>;
  if (!me.admin) return (
    <main className="screen admin-login"><Logo /><h1 className="h2">Administration</h1>
      {!me.configured ? <p className="alert">Administration non configurée : définis ADMIN_EMAIL, ADMIN_PASSWORD_HASH et SESSION_SECRET (32 caractères min.) côté serveur.</p> : null}
      <form className="panel" onSubmit={login}>
        <label>E-mail<input className="input" type="email" autoComplete="username" value={f.email} onChange={(e) => setF({ ...f, email: e.target.value })} required /></label>
        <label>Mot de passe<input className="input" type="password" autoComplete="current-password" value={f.password} onChange={(e) => setF({ ...f, password: e.target.value })} required /></label>
        {err ? <p className="alert" role="alert">{err}</p> : null}
        <button className="btn btn-primary">Se connecter</button>
      </form><a href="#/">← Retour au site</a></main>);
  return (
    <div className="admin">
      <aside><Logo size={18} /><nav>{TABS.map(([k, l]) => <button key={k} className={tab === k ? 'on' : ''} onClick={() => setTab(k)}>{l}</button>)}</nav>
        <button className="link" onClick={async () => { await api('POST', '/api/admin/logout'); setMe({ ...me, admin: false }); }}>Déconnexion</button><a href="#/">← Site</a></aside>
      <main>
        {tab === 'dash' ? <Dashboard /> : tab === 'orders' ? <Orders /> : tab === 'customers' ? <Customers /> : tab === 'visuals' ? <Visuals /> :
          tab === 'settings' ? <KV table="settings" title="Réglages de la boutique" labels={SETTING_LABELS} /> :
          tab === 'texts' ? <KV table="texts" title="Textes du site" help="Les textes de l'accueil, de la compatibilité et des mentions légales." /> :
          <Crud key={tab} spec={SPECS[tab]} />}
      </main>
    </div>);
}
