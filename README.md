# DASHMADE V2.0

Application web de personnalisation de widgets CarPlay : le client compose ses widgets, son style et ses photos, vérifie l'aperçu, paie, puis télécharge un pack de PNG aux dimensions exactes.

Projet entièrement neuf (aucun code de l'ancienne application ni de la référence).

## Architecture

```
src/                    Frontend React 19 + TypeScript
  main.tsx              Routeur (hash) et chargement des données publiques
  lib/render.ts         Moteur de rendu canvas UNIQUE (aperçu = export)
  lib/exports.ts        Génération des PNG, import et réduction des photos
  lib/store.ts          État global (useSyncExternalStore) + sauvegarde session
  lib/flow.ts           Séquence du parcours / progression
  features/             Home, Configurator (grilles, présentation, questions), Studio,
                        Prepare, Scratch, Offer, Checkout (+ Thanks)
  components/ui.tsx     Mockup CarPlay, barre de progression, confettis, etc.
  admin/Admin.tsx       Back-office
server/                 Serveur Node SANS dépendance
  api.mjs               Routes publiques + admin, règles métier (prix, remises, fichiers)
  store.mjs             Magasin fichier (dev) OU Supabase (PostgREST) — même interface
  stripe.mjs            Stripe Checkout via l'API REST + vérification de signature webhook
  auth.mjs              Admin : scrypt + jeton HMAC en cookie HttpOnly
  zip.mjs               Écriture ZIP
supabase/migrations/    Schéma SQL (RLS activée, aucune politique publique)
supabase/seed.sql       Données initiales (généré : npm run seed:sql)
tests/                  api.test.mjs (20 tests) et e2e.test.mjs (22 tests, Chromium)
```

Principe de sécurité : le navigateur ne parle qu'au serveur DASHMADE. Seul le serveur détient la clé `service_role` Supabase et la clé secrète Stripe. Les prix, remises et fichiers sont validés côté serveur.

## Installation

Prérequis : Node 22.2 ou plus.

```bash
npm install
cp .env.example .env        # puis renseigner les variables (voir plus bas)
npm run build               # génère dist/
npm start                   # http://localhost:3000
```

Développement rapide avec données de démonstration (remises et carte à gratter actives) :

```bash
SEED_DEMO=1 npm run dev
```

Le serveur lit les variables d'environnement du processus (chargez `.env` avec votre hébergeur, `node --env-file=.env server/index.mjs`, ou Docker).

### Supabase

1. Créer un projet Supabase.
2. Exécuter `supabase/migrations/0001_init.sql` puis `supabase/seed.sql` (SQL Editor ou CLI).
3. Renseigner `SUPABASE_URL` et `SUPABASE_SERVICE_ROLE_KEY` (Settings → API). Ne jamais exposer cette clé au navigateur.

### Stripe

1. Renseigner `STRIPE_SECRET_KEY` (clé `sk_test_…` pour commencer).
2. Dashboard Stripe → Webhooks : endpoint `https://votre-domaine/api/stripe/webhook`, événements `checkout.session.completed`, `checkout.session.async_payment_succeeded`, `checkout.session.async_payment_failed`, `checkout.session.expired`. Copier le secret dans `STRIPE_WEBHOOK_SECRET`.
3. Apple Pay : activer le moyen de paiement et enregistrer le domaine dans le Dashboard Stripe. La page Stripe Checkout le propose alors automatiquement sur les appareils compatibles.

### Administration

Définir `ADMIN_EMAIL`, `SESSION_SECRET` (32+ caractères) et `ADMIN_PASSWORD_HASH` (`npm run admin:hash -- "mot de passe"`). Accès : `https://votre-domaine/#/admin`. Sans ces variables l'administration est désactivée (aucun identifiant par défaut).

À faire avant la mise en ligne, dans l'administration :
- Offres : fixer les vrais tarifs et décocher « provisoire » (les seeds sont des exemples).
- Réductions : définir les règles validées, puis activer la carte à gratter dans Réglages.
- Témoignages : saisir de vrais avis (seuls les avis « authentiques » s'affichent en production).
- Réglages : e-mail / téléphone / horaires de support ; garantie (texte et activation) uniquement si les conditions sont validées.
- Visuels : importer le logo officiel.

## Hébergement

L'application nécessite le serveur Node (API, paiement, administration) : elle ne peut pas être déployée seule sur un hébergement statique (GitHub Pages). Tout hébergeur Node convient (Railway, Render, Fly.io, VPS, Docker).

## Tests

```bash
npm test      # API puis parcours navigateur (Playwright + Chromium)
```

Voir `RAPPORT.md` pour les résultats et les limites.
