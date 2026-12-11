// Données initiales DASHMADE. Utilisées par le magasin fichier (dev) et converties en SQL (npm run seed:sql).
// Tous les tarifs, remises, avis et textes de garantie sont PROVISOIRES : à valider dans l'administration.

export function buildSeed({ demo = false } = {}) {
  const ci = (id, kind, label, description, emoji, sort, meta = {}) => ({
    id, kind, label, description, emoji, meta, active: true, sort,
  });

  const catalog_items = [
    // Widgets
    ci('clock', 'widget', 'Horloge', 'Heure en grand, lisible d\'un coup d\'œil', '🕘', 1),
    ci('calendar', 'widget', 'Calendrier', 'Date du jour et prochain rendez-vous', '📅', 2),
    ci('weather', 'widget', 'Météo', 'Température et conditions', '⛅', 3),
    ci('music', 'widget', 'Musique', 'Pochette, titre et barre de lecture', '🎵', 4),
    ci('photo', 'widget', 'Photo', 'Ta photo, cadrée à la bonne taille', '🖼️', 5, { needsImage: true }),
    ci('custom', 'widget', 'Texte perso', 'Ton message, ton prénom, ta devise', '✨', 6, { needsText: true }),
    // Formats (px = export @3x pour un iPhone récent ; à valider selon vos appareils cibles)
    ci('small', 'format', 'Petit', 'Carré — 474 × 474 px', '◻️', 1, { w: 474, h: 474 }),
    ci('medium', 'format', 'Large', 'Horizontal — 1014 × 474 px', '▭', 2, { w: 1014, h: 474 }),
    ci('large', 'format', 'Grand', 'Haut — 1014 × 1062 px', '⬜', 3, { w: 1014, h: 1062 }),
    // Styles
    ci('luxe', 'style', 'Luxe', 'Or, serif, finitions fines', '👑', 1),
    ci('sport', 'style', 'Sport auto', 'Lignes obliques, chiffres épais', '🏁', 2),
    ci('minimal', 'style', 'Minimaliste', 'Épuré, beaucoup d\'air', '⚪', 3),
    ci('tech', 'style', 'Tech', 'Grille, mono, lueurs', '🔷', 4),
    ci('festif', 'style', 'Festif', 'Formes joyeuses et couleurs vives', '🎉', 5),
    ci('creatif', 'style', 'Créatif', 'Formes organiques et contrastes', '🎨', 6),
    // Couleurs
    ci('vert', 'color', 'Vert néon', '', '🟢', 1, { hex: '#39ff6a' }),
    ci('bleu', 'color', 'Bleu', '', '🔵', 2, { hex: '#3aa0ff' }),
    ci('rouge', 'color', 'Rouge', '', '🔴', 3, { hex: '#ff3b4e' }),
    ci('or', 'color', 'Or', '', '🟡', 4, { hex: '#f5c451' }),
    ci('violet', 'color', 'Violet', '', '🟣', 5, { hex: '#a56bff' }),
    ci('orange', 'color', 'Orange', '', '🟠', 6, { hex: '#ff8a2b' }),
    ci('rose', 'color', 'Rose', '', '🌸', 7, { hex: '#ff5fb0' }),
    ci('blanc', 'color', 'Blanc', '', '⚪', 8, { hex: '#f4f4f5' }),
    // Ambiances (fonds générés)
    ci('nuit', 'ambiance', 'Nuit urbaine', 'Dégradé profond et halos', '🌃', 1),
    ci('aurore', 'ambiance', 'Aurore', 'Rideaux de lumière', '🌌', 2),
    ci('carbone', 'ambiance', 'Carbone', 'Texture carbone et reflets', '⬛', 3),
    ci('degrade', 'ambiance', 'Dégradé', 'Deux teintes fluides', '🌈', 4),
    ci('grain', 'ambiance', 'Grain argentique', 'Grain fin sur fond sombre', '🎞️', 5),
    ci('photofond', 'ambiance', 'Ma photo en fond', 'Utilise ta photo comme fond', '📷', 6, { needsImage: true }),
  ];

  const offers = [
    {
      id: 'essentiel', name: 'Essentiel', tagline: 'Pour démarrer', price_cents: 499, compare_cents: null,
      badge: '', popular: false, max_widgets: 2, variants: false,
      features: ['Jusqu\'à 2 widgets', 'Export PNG aux bonnes dimensions', 'Fichiers téléchargeables'],
      active: true, sort: 1, provisional: true,
    },
    {
      id: 'complet', name: 'Complet', tagline: 'Le plus choisi', price_cents: 699, compare_cents: null,
      badge: 'Le plus populaire', popular: true, max_widgets: 4, variants: true,
      features: ['Jusqu\'à 4 widgets', 'Versions jour et nuit', 'Export PNG aux bonnes dimensions', 'Fichiers téléchargeables'],
      active: true, sort: 2, provisional: true,
    },
    {
      id: 'studio', name: 'Studio', tagline: 'Tout l\'écran', price_cents: 999, compare_cents: null,
      badge: '', popular: false, max_widgets: 6, variants: true,
      features: ['Les 6 types de widgets', 'Versions jour et nuit', 'Export PNG aux bonnes dimensions', 'Fichiers téléchargeables'],
      active: true, sort: 3, provisional: true,
    },
  ];

  const discount_rules = [
    { id: 'r5', label: '5 % de réduction', percent: 5, weight: 50, active: demo },
    { id: 'r10', label: '10 % de réduction', percent: 10, weight: 35, active: demo },
    { id: 'r15', label: '15 % de réduction', percent: 15, weight: 15, active: demo },
  ];

  const testimonials = [
    { id: 't1', author: 'Exemple A.', source: 'Exemple de présentation', stars: 5, verified: false, active: true, sort: 1,
      body: 'Texte d\'exemple (développement) : à remplacer par un avis client authentique.' },
    { id: 't2', author: 'Exemple B.', source: 'Exemple de présentation', stars: 5, verified: false, active: true, sort: 2,
      body: 'Texte d\'exemple (développement) : à remplacer par un avis client authentique.' },
    { id: 't3', author: 'Exemple C.', source: 'Exemple de présentation', stars: 4, verified: false, active: true, sort: 3,
      body: 'Texte d\'exemple (développement) : à remplacer par un avis client authentique.' },
  ];

  const faqs = [
    { id: 'f1', sort: 1, active: true, question: 'Que vends-tu exactement ?',
      answer: 'Un service de personnalisation : tu choisis tes widgets, ton style et tes couleurs, tu ajoutes tes photos, puis tu récupères des images finales aux bonnes dimensions, prêtes pour tes widgets WidgetKit.' },
    { id: 'f2', sort: 2, active: true, question: 'Est-ce que je peux regarder Netflix ou YouTube sur CarPlay ?',
      answer: 'Non. DASHMADE ne propose pas la lecture de vidéos sur CarPlay. Nous créons uniquement des visuels de widgets personnalisés.' },
    { id: 'f3', sort: 3, active: true, question: 'Comment je récupère mes fichiers ?',
      answer: 'Juste après le paiement, tu télécharges un pack ZIP contenant tes images finales. Le lien reste disponible sur la page de confirmation.' },
    { id: 'f4', sort: 4, active: true, question: 'Quels formats d\'image sont fournis ?',
      answer: 'Des PNG exportés aux dimensions du format choisi (petit, large ou grand).' },
    { id: 'f5', sort: 5, active: true, question: 'Comment sont gérés mes paiements ?',
      answer: 'Le paiement est traité par Stripe. DASHMADE ne stocke aucune donnée bancaire. Apple Pay est proposé lorsqu\'il est disponible sur ton appareil.' },
    { id: 'f6', sort: 6, active: true, question: 'Qu\'est-ce que je dois savoir sur CarPlay ?',
      answer: 'L\'affichage de widgets sur l\'écran de la voiture dépend de ta version d\'iOS et de ton véhicule. DASHMADE fournit les visuels, pas la fonctionnalité Apple.' },
  ];

  const texts = {
    'home.title1': 'Ton CarPlay,',
    'home.title2': 'à ton image.',
    'home.subtitle': 'Choisis tes widgets, ton style et tes photos. Récupère des visuels parfaitement cadrés, prêts pour WidgetKit.',
    'home.cta': 'Configurer mon CarPlay',
    'compat.title': 'Compatibilité',
    'compat.text': 'Fonctionne avec un iPhone et un écran Apple CarPlay. L\'affichage des widgets sur la voiture dépend de ta version d\'iOS et de ton véhicule. DASHMADE n\'est pas affilié à Apple.',
    'explain.title': 'Comment ça marche',
    'offer.title': 'Ton univers personnalisé, directement sur ton écran CarPlay',
    'legal.disclaimer': 'DASHMADE est un service indépendant. Apple, CarPlay et WidgetKit sont des marques d\'Apple Inc.',
  };

  const settings = {
    'shop.name': 'DASHMADE',
    'support.email': '',
    'support.phone': '',
    'support.hours': '',
    'scratch.enabled': demo,
    'scratch.validMinutes': 30,
    'scratch.perIpPerDay': 5,
    'guarantee.enabled': false,
    'guarantee.text': '',
    'currency': 'eur',
  };

  return { catalog_items, offers, discount_rules, testimonials, faqs, texts, settings };
}
