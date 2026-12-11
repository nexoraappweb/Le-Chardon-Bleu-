// Séquence du parcours : sert à calculer la progression et la navigation.
export const GRID_STEPS = [
  { kind: 'widget', title: 'Quels widgets veux-tu sur ton écran ?', sub: 'Choisis tout ce que tu veux utiliser.', multi: true, emoji: '🧩' },
  { kind: 'format', title: 'Quelle taille de widget ?', sub: 'Les images seront exportées aux dimensions exactes.', multi: false, emoji: '📐' },
  { kind: 'style', title: 'Quel style te ressemble ?', sub: 'Typographie, formes et décors.', multi: false, emoji: '🎨' },
  { kind: 'color', title: 'Quelle couleur d\'accent ?', sub: 'Elle sera utilisée sur tous tes widgets.', multi: false, emoji: '🌈' },
  { kind: 'ambiance', title: 'Quelle ambiance de fond ?', sub: 'Le décor derrière tes widgets.', multi: false, emoji: '🌌' },
] as const;

export const QUESTIONS = [
  { key: 'sun', emoji: '☀️', text: 'Tu roules souvent en plein soleil ?', hint: 'Oui : on renforce le contraste pour que tout reste lisible.' },
  { key: 'ownPhotos', emoji: '📷', text: 'Tu as déjà tes propres photos à utiliser ?', hint: 'Non : on te propose des images fournies, libres de droits.' },
  { key: 'dayNight', emoji: '🌗', text: 'Tu veux une version jour et une version nuit ?', hint: 'Oui : tu reçois deux fichiers par widget (selon la formule).' },
] as const;

const TOTAL = GRID_STEPS.length + 1 + QUESTIONS.length + 2; // grilles + présentation + questions + studio + préparation
export function progressFor(path: string): { p: number; label: string } {
  let n = 1;
  const m = path.match(/^\/configurer\/(\d)/); const q = path.match(/^\/questions\/(\d)/);
  if (m) n = Number(m[1]);
  else if (path === '/presentation') n = GRID_STEPS.length + 1;
  else if (q) n = GRID_STEPS.length + 1 + Number(q[1]);
  else if (path === '/studio') n = TOTAL - 1;
  else if (path === '/preparation') n = TOTAL;
  return { p: n / TOTAL, label: `${n}/${TOTAL}` };
}
