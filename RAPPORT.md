# Rapport de tests et état d'avancement — DASHMADE V2.0

## Résultats (exécutés dans cet environnement)

| Suite | Résultat |
|---|---|
| API (`tests/api.test.mjs`) | 20/20 |
| Navigateur Chromium (`tests/e2e.test.mjs`) | 22/22 |
| Build de production (esbuild) | OK — 270 Ko JS, 21 Ko CSS |

**Couvert par les tests :** navigation complète ; sélections multi/mono ; enregistrement des sélections en session côté serveur ; 3 questions et progression ; import/cadrage de photo (glisser + zoom) ; checklist de préparation (rendus réels) ; carte à gratter à la souris ; remise attribuée côté serveur, identique à chaque appel, limitée par connexion, consommée après paiement, non réutilisable avec le même e-mail ; prix recalculé côté serveur (le prix envoyé par le navigateur est ignoré) ; refus des widgets inconnus / trop nombreux / e-mails invalides ; noms de fichiers inattendus refusés ; webhook : signature invalide et montant incorrect rejetés ; un retour d'URL ne marque jamais une commande « payée » ; ZIP valide ; PNG aux dimensions exactes (1014×474) ; administration (connexion, accès fermé sans session, en-tête anti-CSRF, modification de tarif visible côté client, remises, réglages, logo) ; aucun débordement horizontal à 390, 430, 768, 1024, 1440 et 1920 px sur 8 écrans ; barre d'achat fixe qui ne masque pas le contenu ; une seule réponse FAQ ouverte ; aucune erreur JavaScript.

## Ce qui n'a PAS pu être testé réellement

- **Stripe réel / Apple Pay** : l'environnement n'a pas d'accès réseau. Les tests utilisent un faux serveur Stripe local : ils valident notre code d'intégration (montant, session, signature du webhook, relecture du statut), pas Stripe lui-même. À faire : un paiement en mode test avec vos clés `sk_test_…`, y compris sur un iPhone pour Apple Pay (domaine à enregistrer chez Stripe).
- **Supabase réel** : l'adaptateur PostgREST est écrit mais n'a jamais été exécuté contre un projet Supabase. Le schéma SQL n'a pas été joué sur Postgres. Tous les tests ont tourné sur le magasin fichier local. À faire : appliquer les migrations sur un projet de test et relancer `npm test` avec `SUPABASE_URL`/`SUPABASE_SERVICE_ROLE_KEY` (les tests créent leurs propres données).
- **Safari / iPhone réels** : seul Chromium (émulation iPhone 13) a été utilisé. À vérifier sur appareil : toucher du grattage, zones de sécurité, import de photos HEIC, rendu des polices.
- **Contrôle de types TypeScript (`npm run typecheck`)** : non exécuté (les paquets `@types/react` n'étaient pas installables hors ligne). Le build esbuild ne vérifie pas les types.
- **Performances** : pas d'audit Lighthouse ; bundle léger, aucune vidéo ni image lourde embarquée.
- **Dépendances** : `package.json` déclare React, esbuild, TypeScript, Playwright ; un `npm install` propre n'a pas été rejoué ici (les modules étaient préinstallés).

## Écarts et décisions à valider

1. **Logo** : aucun fichier de logo n'a été reçu. Un simple mot « DASHMADE » en texte est affiché ; l'import du logo officiel se fait dans Administration → Visuels et s'applique partout. Aucun logo n'a été inventé.
2. **Vidéo de référence** : analysée à partir de captures extraites ; le parcours reproduit est accueil → grille de sélection → présentation + « J'adore » → 3 questions Oui/Non → préparation → carte à gratter → page d'offre avec barre fixe. Les compositions sont recréées avec du code original, pas pixel par pixel.
3. **Ordre du parcours** : le studio (photo, cadrage, vérification) est inséré après les questions car il est indispensable à votre produit.
4. **Tarifs / remises / avis / garantie** : seeds provisoires (essentiel 4,99 €, complet 6,99 €, studio 9,99 € ; remises 5/10/15 % inactives par défaut hors mode démo). Rien n'est affiché comme validé : avis non authentiques masqués en production, garantie masquée tant qu'elle n'est pas activée, support affiché seulement si renseigné.
5. **Compte à rebours** : la remise est réellement limitée dans le temps (réglable, 30 min par défaut) et le compte à rebours reflète l'échéance appliquée par le serveur. Aucun faux compte à rebours.
6. **Contenu des exports** : chaque PNG est une composition complète (fond, style, couleur, éléments d'exemple : 09:41, 18°, etc.). **Question ouverte : voulez-vous plutôt des fonds sans texte d'exemple** (le widget WidgetKit affichant lui-même l'heure/la météo) ? C'est l'utilisation réelle de vos fichiers qui tranche ; le moteur (`src/lib/render.ts`) peut produire les deux.
7. **Formats** : 474×474, 1014×474, 1014×1062 px (valeurs usuelles @3x d'un iPhone récent). À confirmer selon vos appareils cibles ; modifiables dans Administration → Catalogue.
8. **Ajouts depuis l'administration** : on peut créer des couleurs, éditer ou désactiver tout élément du catalogue. Un nouveau type de widget, de style ou d'ambiance demande un rendu codé (`render.ts`).
9. **Anti-abus de la remise** : une carte par session (cookie HttpOnly), plafond par connexion et par jour, une seule remise consommée par e-mail. Un visiteur déterminé qui change d'appareil et d'e-mail peut obtenir une autre carte (limité par le plafond par IP). Aucune solution purement web n'est infaillible.
10. **Mentions légales / CGV / RGPD** : non fournies. Aucun lien légal n'est inventé. À ajouter avant la mise en ligne (la case d'acceptation des CGV n'est pas incluse).
11. **E-mail de confirmation** : non implémenté (aucun service d'envoi configuré). Le lien de téléchargement est affiché après paiement ; les commandes sont visibles dans l'administration.
12. **Remboursements** : le changement de statut dans l'administration n'appelle pas Stripe.

## Tâches restantes recommandées

- Paiement test Stripe + Apple Pay sur iPhone ; test Supabase réel.
- Importer le logo, fixer les tarifs, valider remises/garantie, saisir de vrais avis.
- Mentions légales, CGV, politique de confidentialité ; e-mail transactionnel ; suivi (analytics) si souhaité.
- Test sur Safari iOS réel ; `npm run typecheck` après `npm install`.
