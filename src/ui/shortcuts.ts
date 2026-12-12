import type { ColorTab, ToolName } from '../core/parser';
import type { ParamSpec } from '../core/shapeParams';
import { ALIGN_BUTTONS, DISTRIBUTE_BUTTONS, EXPORT_BUTTONS, COLOR_CHANNELS, COLOR_STEPS, MIRROR_BUTTONS, VIEW_LEVELS, colorStepPhrase, paramStepPhrase, type ColorMode } from './toolKeys';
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
  /** Suppression d'un design en attente de confirmation (Entrée confirme, Échap annule). */
  pendingDelete?: boolean;
  /** Forme en cours de pose (sa phrase) : Entrée la pose à une place libre, Échap annule. */
  placing?: string | null;
  /** Angle de rotation choisi dans l'inspecteur (degrés). */
  angle: number;
  /** Panneau d'outil ouvert (couleurs, aligner, miroir) : ses touches passent avant les autres. */
  tool?: ToolName | null;
  /** Onglet et mode du panneau des couleurs, quand il est ouvert. */
  colorTab?: ColorTab;
  colorMode?: ColorMode;
  /** Propriétés montrées dans le panneau Propriétés (une ligne chacune). */
  paramRows?: ParamSpec[];
  /** Éditeur d'esquisse ouvert (plein écran) : seules ses touches jouent. */
  sketch?: boolean;
}

type Entry = Omit<Shortcut, 'phrase'> & {
  phrase: string | ((ctx: ShortcutContext) => string | null);
  /** Touche active seulement dans ce contexte (sinon l'entrée suivante de même touche joue). */
  when?: (ctx: ShortcutContext) => boolean;
};

const inTool = (tool: ToolName) => (ctx: ShortcutContext) => ctx.tool === tool;
const inCustomColors = (ctx: ShortcutContext) => ctx.tool === 'couleurs' && ctx.colorTab === 'personnalise';

/** Touches − / + des trois premières propriétés du panneau Propriétés (même disposition). */
const PARAM_STEP_ENTRIES: Entry[] = [0, 1, 2].flatMap((index) =>
  COLOR_STEPS.map((step) => ({
    key: step.keyOf(index),
    shift: step.shift,
    label: `${step.shift ? 'Maj+' : ''}${step.keyOf(index)}`,
    phrase: (ctx: ShortcutContext) => {
      const spec = ctx.paramRows?.[index];
      if (!spec) return null;
      return paramStepPhrase(spec.key, Math.sign(step.delta) * (step.shift ? spec.bigStep : spec.step));
    },
    when: (ctx: ShortcutContext) => ctx.tool === 'proprietes',
  })),
);

/** Touches − / + des trois canaux de l'onglet Personnalisé (voir COLOR_STEPS). */
const COLOR_STEP_ENTRIES: Entry[] = [0, 1, 2].flatMap((index) =>
  COLOR_STEPS.map((step) => ({
    key: step.keyOf(index),
    shift: step.shift,
    label: `${step.shift ? 'Maj+' : ''}${step.keyOf(index)}`,
    phrase: (ctx: ShortcutContext) => colorStepPhrase(COLOR_CHANNELS[ctx.colorMode ?? 'rgb'][index].channel, step.delta),
    when: inCustomColors,
  })),
);

/** Touches des panneaux d'outils ouverts : avant les autres, qu'elles remplacent. */
const TOOL_ENTRIES: Entry[] = [
  ...ALIGN_BUTTONS.map((b) => ({ key: b.key, label: b.key, phrase: b.phrase, when: inTool('aligner') })),
  ...DISTRIBUTE_BUTTONS.map((b) => ({ key: b.key.toLowerCase(), label: b.key, phrase: b.phrase, when: inTool('aligner') })),
  ...MIRROR_BUTTONS.map((b) => ({ key: b.key.toLowerCase(), label: b.key, phrase: b.phrase, when: inTool('miroir') })),
  ...EXPORT_BUTTONS.map((b) => ({ key: b.key.toLowerCase(), label: b.key, phrase: b.phrase, when: inTool('exporter') })),
  ...VIEW_LEVELS.flatMap((level) =>
    level.buttons.map((b) => ({ key: b.key, shift: b.shift, alt: b.alt, label: b.label, phrase: b.phrase, when: inTool('vue') })),
  ),
  { key: 't', label: 'T', phrase: 'basculer transparent', when: inTool('couleurs') },
  { key: 'p', label: 'P', phrase: 'basculer onglet couleurs', when: inTool('couleurs') },
  ...COLOR_STEP_ENTRIES,
  { key: 'k', label: 'K', phrase: 'basculer mode couleurs', when: inCustomColors },
  ...PARAM_STEP_ENTRIES,
  { key: 'j', label: 'J', phrase: 'copier code couleur', when: inCustomColors },
  { key: 'i', label: 'I', phrase: 'saisir code couleur', when: inCustomColors },
  { key: 'u', label: 'U', phrase: 'basculer multicolore', when: inTool('couleurs') },
];

/** Touches de l'éditeur d'esquisse, seules actives quand il est ouvert. */
const SKETCH_ENTRIES: Entry[] = [
  { key: 'p', label: 'P', phrase: 'esquisse plume' },
  { key: 'a', label: 'A', phrase: 'esquisse modifier' },
  { key: '1', label: '1', phrase: 'esquisse anguleux' },
  { key: '2', label: '2', phrase: 'esquisse lisse' },
  { key: '3', label: '3', phrase: 'esquisse deconnecter' },
  { key: 'i', label: 'I', phrase: 'esquisse inserer' },
  { key: 'delete', label: 'Suppr', phrase: 'esquisse supprimer' },
  { key: 'backspace', label: 'Retour arrière', phrase: 'esquisse retirer' },
  { key: 'delete', ctrl: true, shift: true, label: 'Ctrl+Maj+Suppr', phrase: 'esquisse effacer' },
  { key: 'arrowleft', label: '←', phrase: 'esquisse gauche' },
  { key: 'arrowright', label: '→', phrase: 'esquisse droite' },
  { key: 'arrowup', label: '↑', phrase: 'esquisse haut' },
  { key: 'arrowdown', label: '↓', phrase: 'esquisse bas' },
  { key: 'n', shift: false, label: 'N', phrase: 'esquisse suivant' },
  { key: 'n', shift: true, label: 'Maj+N', phrase: 'esquisse precedent' },
  { key: '+', label: '+', phrase: 'esquisse zoomplus' },
  { key: '-', label: '−', phrase: 'esquisse zoommoins' },
  { key: 'home', label: 'Origine', phrase: 'esquisse accueil' },
  { key: 'f', label: 'F', phrase: 'esquisse cadrer' },
  { key: 'g', label: 'G', phrase: 'esquisse grille' },
  { key: 'z', ctrl: true, label: 'Ctrl+Z', phrase: 'esquisse annuler' },
  { key: 'y', ctrl: true, label: 'Ctrl+Y', phrase: 'esquisse retablir' },
  { key: 'z', ctrl: true, shift: true, label: 'Ctrl+Maj+Z', phrase: 'esquisse retablir' },
  { key: 'escape', shift: false, label: 'Échap', phrase: 'esquisse terminer' },
  { key: 'enter', label: 'Entrée', phrase: 'esquisse terminer' },
  { key: 'escape', shift: true, label: 'Maj+Échap', phrase: 'esquisse abandonner' },
  { key: 'f1', label: 'F1', phrase: 'aide' },
  { key: 'f11', label: 'F11', phrase: 'plein écran' },
];

const ENTRIES: Entry[] = [
  ...TOOL_ENTRIES,
  // Barre du haut
  { key: 'o', ctrl: true, shift: false, label: 'Ctrl+O', phrase: 'designs' },
  { key: 'n', alt: true, label: 'Alt+N', phrase: 'nouveau design' },
  { key: 's', ctrl: true, label: 'Ctrl+S', phrase: 'enregistrer' },
  { key: 'e', ctrl: true, shift: false, label: 'Ctrl+E', phrase: 'exporter' },
  { key: 'e', ctrl: true, shift: true, label: 'Ctrl+Maj+E', phrase: 'panneau exporter' },
  { key: 'i', ctrl: true, label: 'Ctrl+I', phrase: 'importer fichier' },
  { key: 'o', ctrl: true, shift: true, label: 'Ctrl+Maj+O', phrase: 'ouvrir dossier designs' },
  { key: 'd', ctrl: true, shift: true, label: 'Ctrl+Maj+D', phrase: 'changer dossier designs' },
  { key: 'z', ctrl: true, label: 'Ctrl+Z', phrase: 'annuler' },
  { key: 'y', ctrl: true, label: 'Ctrl+Y', phrase: 'rétablir' },
  { key: 'z', ctrl: true, shift: true, label: 'Ctrl+Maj+Z', phrase: 'rétablir' },
  { key: 'c', ctrl: true, label: 'Ctrl+C', phrase: 'copier' },
  { key: 'v', ctrl: true, label: 'Ctrl+V', phrase: 'coller' },
  { key: 'd', ctrl: true, label: 'Ctrl+D', phrase: 'dupliquer' },
  { key: 'delete', label: 'Suppr', phrase: 'supprimer' },
  { key: 'a', ctrl: true, label: 'Ctrl+A', phrase: 'tout sélectionner' },
  { key: 'g', ctrl: true, shift: false, label: 'Ctrl+G', phrase: 'regrouper' },
  { key: 'b', ctrl: true, label: 'Ctrl+B', phrase: 'regrouper en lot' },
  { key: 'g', ctrl: true, shift: true, label: 'Ctrl+Maj+G', phrase: 'dissocier' },
  { key: 'l', ctrl: true, label: 'Ctrl+L', phrase: 'verrouiller' },
  { key: 'h', ctrl: true, label: 'Ctrl+H', phrase: 'masquer' },
  { key: 'h', ctrl: true, shift: true, label: 'Ctrl+Maj+H', phrase: 'afficher les formes masquées' },
  {
    key: 'escape',
    label: 'Échap',
    phrase: (ctx) => {
      if (ctx.pendingDelete) return 'annuler suppression';
      if (ctx.placing) return 'annuler pose';
      if (ctx.pendingQuestion) return 'rester';
      if (ctx.tool) return 'fermer outil';
      if (ctx.pageOpen) return 'éditeur';
      if (ctx.hasSelection) return 'aucun';
      return ctx.viewerActive ? 'fermer tinkercad' : null;
    },
  },
  { key: 'enter', label: 'Entrée', phrase: 'confirmer suppression', when: (ctx) => !!ctx.pendingDelete },
  { key: 'enter', label: 'Entrée', phrase: (ctx) => ctx.placing ?? null, when: (ctx) => !!ctx.placing },
  { key: 'b', shift: false, label: 'B', phrase: 'bibliothèque' },
  { key: 'b', shift: true, label: 'Maj+B', phrase: 'groupe de formes suivant' },
  // Outils (panneaux) : aligner, miroir, couleurs
  { key: 'l', label: 'L', phrase: 'aligner', when: (ctx) => !ctx.viewerActive },
  { key: 'm', label: 'M', phrase: 'miroir' },
  { key: 'c', label: 'C', phrase: 'couleurs' },
  { key: 'v', label: 'V', phrase: 'directions' },
  { key: 'o', label: 'O', phrase: 'propriétés' },
  { key: 'n', label: 'N', phrase: 'saisir longueur' },
  { key: 'f1', label: 'F1', phrase: 'aide' },
  { key: 'f11', label: 'F11', phrase: 'plein écran' },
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
  { key: 'k', label: 'K', phrase: 'modifier l’esquisse' },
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
for (const entry of [...ENTRIES, ...SKETCH_ENTRIES]) {
  if (typeof entry.phrase === 'string' && !BY_PHRASE.has(entry.phrase)) BY_PHRASE.set(entry.phrase, entry.label);
}
BY_PHRASE.set('fermer tinkercad', 'Échap');
BY_PHRASE.set('fermer outil', 'Échap');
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

/** Le raccourci correspondant à une touche, avec sa phrase dans ce contexte. */
export function findShortcut(event: KeyboardEvent, ctx: ShortcutContext): Shortcut | null {
  const key = event.key.toLowerCase();
  // Clavier AZERTY : la touche « 1 » donne « & » sans Maj ; on se fie alors à sa position.
  const digit = /^(?:Digit|Numpad)(\d)$/.exec(event.code)?.[1];
  const ctrl = event.ctrlKey || event.metaKey;
  for (const entry of ctx.sketch ? SKETCH_ENTRIES : ENTRIES) {
    const sameKey = entry.key === key || (digit !== undefined && entry.key === digit);
    if (!sameKey || !!entry.ctrl !== ctrl || !!entry.alt !== event.altKey) continue;
    // Maj ne compte qu'avec Ctrl (Ctrl+Maj+Z) ou quand l'entrée le précise (R / Maj+R) :
    // « + » ou un chiffre demandent Maj sur certains claviers.
    if ((ctrl || entry.shift !== undefined) && !!entry.shift !== event.shiftKey) continue;
    if (entry.when && !entry.when(ctx)) continue;
    const phrase = typeof entry.phrase === 'function' ? entry.phrase(ctx) : entry.phrase;
    return { ...entry, phrase };
  }
  return null;
}
