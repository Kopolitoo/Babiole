/**
 * Raccourcis clavier, comme dans Tinkercad : chaque touche envoie la phrase de son bouton.
 * L'infobulle des boutons montre la touche (voir buttons.ts) et l'aide en donne la liste.
 */
export interface Shortcut {
  /** Touche telle que la donne KeyboardEvent.key (en minuscule pour les lettres). */
  key: string;
  ctrl?: boolean;
  alt?: boolean;
  shift?: boolean;
  /** Ce qu'affiche l'infobulle, par exemple « Ctrl+S » ou « F ». */
  label: string;
  /** Phrase envoyée, ou null si la touche ne fait rien dans ce contexte. */
  phrase: string | null;
}

/** Contexte dont dépendent quelques touches (Échap, Page précédente…). */
export interface ShortcutContext {
  viewerActive: boolean;
  pageOpen: boolean;
  hasSelection: boolean;
  pendingQuestion: boolean;
  /** Angle de rotation choisi dans l'inspecteur (degrés). */
  angle: number;
}

type Entry = Omit<Shortcut, 'phrase'> & { phrase: string | ((ctx: ShortcutContext) => string | null) };

const ENTRIES: Entry[] = [
  // Barre du haut
  { key: 'o', ctrl: true, label: 'Ctrl+O', phrase: 'designs' },
  { key: 'n', alt: true, label: 'Alt+N', phrase: 'nouveau design' },
  { key: 's', ctrl: true, label: 'Ctrl+S', phrase: 'enregistrer' },
  { key: 'z', ctrl: true, label: 'Ctrl+Z', phrase: 'annuler' },
  { key: 'y', ctrl: true, label: 'Ctrl+Y', phrase: 'rétablir' },
  { key: 'z', ctrl: true, shift: true, label: 'Ctrl+Maj+Z', phrase: 'rétablir' },
  { key: 'c', ctrl: true, label: 'Ctrl+C', phrase: 'copier' },
  { key: 'v', ctrl: true, label: 'Ctrl+V', phrase: 'coller' },
  { key: 'd', ctrl: true, label: 'Ctrl+D', phrase: 'dupliquer' },
  { key: 'delete', label: 'Suppr', phrase: 'supprimer' },
  { key: 'a', ctrl: true, label: 'Ctrl+A', phrase: 'tout sélectionner' },
  { key: 'g', ctrl: true, label: 'Ctrl+G', phrase: 'regrouper' },
  { key: 'g', ctrl: true, shift: true, label: 'Ctrl+Maj+G', phrase: 'dissocier' },
  {
    key: 'escape',
    label: 'Échap',
    phrase: (ctx) => {
      if (ctx.pendingQuestion) return 'rester';
      if (ctx.pageOpen) return 'éditeur';
      if (ctx.hasSelection) return 'aucun';
      return ctx.viewerActive ? 'fermer tinkercad' : null;
    },
  },
  { key: 'b', label: 'B', phrase: 'bibliothèque' },
  { key: 'f1', label: 'F1', phrase: 'aide' },
  // Colonne de gauche (caméra)
  { key: 'home', label: 'Origine', phrase: 'vue iso' },
  { key: 'f', label: 'F', phrase: 'cadrer' },
  { key: '+', label: '+', phrase: 'zoom avant' },
  { key: '-', label: '−', phrase: 'zoom arrière' },
  { key: '1', label: '1', phrase: 'vue dessus' },
  { key: '2', label: '2', phrase: 'vue face' },
  { key: '3', label: '3', phrase: 'vue droite' },
  { key: '5', label: '5', phrase: 'projection' },
  // Inspecteur
  { key: 'h', label: 'H', phrase: 'trou' },
  { key: 's', label: 'S', phrase: 'solide' },
  // Inspecteur : rotation (Maj pour l'autre sens), de l'angle choisi
  { key: 'r', shift: false, label: 'R', phrase: (ctx) => `tourner z ${ctx.angle}` },
  { key: 'r', shift: true, label: 'Maj+R', phrase: (ctx) => `tourner z -${ctx.angle}` },
  { key: 't', shift: false, label: 'T', phrase: (ctx) => `tourner x ${ctx.angle}` },
  { key: 't', shift: true, label: 'Maj+T', phrase: (ctx) => `tourner x -${ctx.angle}` },
  { key: 'g', shift: false, label: 'G', phrase: (ctx) => `tourner y ${ctx.angle}` },
  { key: 'g', shift: true, label: 'Maj+G', phrase: (ctx) => `tourner y -${ctx.angle}` },
  { key: 'r', alt: true, label: 'Alt+R', phrase: 'redresser' },
  // Aperçu Tinkercad et page des designs
  { key: 'e', label: 'E', phrase: 'modifier' },
  { key: 'l', label: 'L', phrase: 'liste' },
  { key: 'pageup', label: 'Page préc.', phrase: (ctx) => (ctx.pageOpen ? 'page précédente' : ctx.viewerActive ? 'précédent' : null) },
  { key: 'pagedown', label: 'Page suiv.', phrase: (ctx) => (ctx.pageOpen ? 'page suivante' : ctx.viewerActive ? 'suivant' : null) },
  { key: '1', alt: true, label: 'Alt+1', phrase: 'mode pièces' },
  { key: '2', alt: true, label: 'Alt+2', phrase: 'mode final' },
  { key: '3', alt: true, label: 'Alt+3', phrase: 'mode calculé' },
];

/** Raccourci d'un bouton, d'après sa phrase (pour l'infobulle). */
const BY_PHRASE = new Map<string, string>();
for (const entry of ENTRIES) {
  if (typeof entry.phrase === 'string' && !BY_PHRASE.has(entry.phrase)) BY_PHRASE.set(entry.phrase, entry.label);
}
BY_PHRASE.set('fermer tinkercad', 'Échap');
BY_PHRASE.set('éditeur', 'Échap');
BY_PHRASE.set('aucun', 'Échap');
BY_PHRASE.set('rester', 'Échap');
BY_PHRASE.set('précédent', 'Page préc.');
BY_PHRASE.set('suivant', 'Page suiv.');
BY_PHRASE.set('page précédente', 'Page préc.');
BY_PHRASE.set('page suivante', 'Page suiv.');
BY_PHRASE.set('vue 2D', '5');
BY_PHRASE.set('perspective', '5');
for (const [word, key] of [['gauche', '←'], ['droite', '→'], ['arrière', '↑'], ['avant', '↓'], ['monter', 'Ctrl+↑'], ['descendre', 'Ctrl+↓']]) {
  BY_PHRASE.set(word, key);
}

export function shortcutLabel(phrase: string): string | null {
  return BY_PHRASE.get(phrase) ?? BY_PHRASE.get(phrase.split(' ')[0]) ?? null;
}

/** Touche sans Ctrl ni Alt qui écrit un caractère (lettre, chiffre, + ou −). */
export function isPrintable(shortcut: Pick<Shortcut, 'key' | 'ctrl' | 'alt'>): boolean {
  return !shortcut.ctrl && !shortcut.alt && shortcut.key.length === 1;
}

/** Le raccourci correspondant à une touche, avec sa phrase dans ce contexte. */
export function findShortcut(event: KeyboardEvent, ctx: ShortcutContext): Shortcut | null {
  const key = event.key.toLowerCase();
  // Clavier AZERTY : la touche « 1 » donne « & » sans Maj ; on se fie alors à sa position.
  const digit = /^(?:Digit|Numpad)(\d)$/.exec(event.code)?.[1];
  const ctrl = event.ctrlKey || event.metaKey;
  for (const entry of ENTRIES) {
    const sameKey = entry.key === key || (digit !== undefined && entry.key === digit);
    if (!sameKey || !!entry.ctrl !== ctrl || !!entry.alt !== event.altKey) continue;
    // Maj ne compte qu'avec Ctrl (Ctrl+Maj+Z) ou quand l'entrée le précise (R / Maj+R) :
    // « + » ou un chiffre demandent Maj sur certains claviers.
    if ((ctrl || entry.shift !== undefined) && !!entry.shift !== event.shiftKey) continue;
    const phrase = typeof entry.phrase === 'function' ? entry.phrase(ctx) : entry.phrase;
    return { ...entry, phrase };
  }
  return null;
}
