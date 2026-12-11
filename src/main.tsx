import { StrictMode, useEffect } from 'react';
import { createRoot } from 'react-dom/client';
import './styles/app.css';
import { boot, useStore } from './lib/store';
import { useRoute } from './lib/router';
import { Home } from './features/Home';
import { Grid, Presentation, Question } from './features/Configurator';
import { Studio } from './features/Studio';
import { Prepare } from './features/Prepare';
import { Scratch } from './features/Scratch';
import { Offer } from './features/Offer';
import { Checkout, Thanks } from './features/Checkout';
import { Admin } from './admin/Admin';
import { Btn } from './components/ui';
import { navigate } from './lib/router';

function Router() {
  const path = useRoute();
  let m: RegExpMatchArray | null;
  if (path === '/') return <Home />;
  if ((m = path.match(/^\/configurer\/([1-5])$/))) return <Grid key={m[1]} step={Number(m[1])} />;
  if (path === '/presentation') return <Presentation />;
  if ((m = path.match(/^\/questions\/([1-3])$/))) return <Question key={m[1]} n={Number(m[1])} />;
  if (path === '/studio') return <Studio />;
  if (path === '/preparation') return <Prepare />;
  if (path === '/gratter') return <Scratch />;
  if (path === '/offre') return <Offer />;
  if (path === '/commande') return <Checkout />;
  if (path === '/merci') return <Thanks />;
  if (path.startsWith('/admin')) return <Admin />;
  return <main className="screen center"><h1 className="mega md">Page <em>introuvable</em></h1><Btn onClick={() => navigate('/')}>Retour à l'accueil</Btn></main>;
}

function App() {
  const pub = useStore((s) => s.pub); const err = useStore((s) => s.loadError);
  useEffect(() => { boot(); }, []);
  if (err) return <main className="screen center"><h1 className="mega md">Oups</h1><p className="sub">{err}</p><Btn onClick={() => boot()}>Réessayer</Btn></main>;
  if (!pub) return <main className="screen center"><div className="spinner big" aria-label="Chargement" /></main>;
  return <Router />;
}

createRoot(document.getElementById('root')!).render(<StrictMode><App /></StrictMode>);
