/**
 * Transforme une phrase dictée ou tapée (« cube 20 », « déplacer x 10 »)
 * en actions. Pensé pour Dragon : insensible aux accents, à la casse,
 * à la ponctuation ajoutée, et accepte les nombres écrits en lettres.
 */
import type { Point2 } from './profile';
import type { ShapeKind, Vec3 } from './document';
import type { DesignsTab, PageOp } from './designs';
import { SHAPE_WORDS } from './shapes';
import { findColor } from './colors';
import { PARAM_WORDS, type ParamKey } from './shapeParams';

export type Axis = 'x' | 'y' | 'z';
/** Perspective (3D) ou vue orthogonale (2D, sans effet de distance). */
export type Projection = 'perspective' | 'orthogonale';

export type ViewName = 'dessus' | 'dessous' | 'face' | 'arriere' | 'gauche' | 'droite' | 'iso';

export type Action =
  | { type: 'create'; kind: ShapeKind; dims: number[]; at?: Vec3; rotation?: Vec3 }
  /** « Clic pour poser » : la forme suit le pointeur (le regard) jusqu'au clic ; null : on arrête. */
  | { type: 'place'; kind: ShapeKind; dims: number[] }
  | { type: 'cancelPlace' }
  | { type: 'move'; axis: Axis; amount: number }
  /** Tourner autour d'un axe du monde (degrés) ; reset : remettre droit. */
  | { type: 'rotate'; axis: Axis; degrees: number }
  | { type: 'resetRotation' }
  | { type: 'group'; lot?: boolean }
  | { type: 'ungroup' }
  | { type: 'select'; ids: number[] }
  | { type: 'selectAll' }
  | { type: 'deselect' }
  | { type: 'delete' }
  | { type: 'undo' }
  | { type: 'redo' }
  | { type: 'view'; view: ViewName }
  | { type: 'zoom'; direction: 'in' | 'out' }
  /** Caméra regardant depuis une direction : x (−1 gauche, +1 droite), y (−1 avant, +1 arrière), z (−1 dessous, +1 dessus). */
  | { type: 'viewDirection'; direction: Vec3 }
  | { type: 'help' }
  /** Plein écran de la fenêtre (F11). */
  | { type: 'fullscreen' }
  | { type: 'duplicate' }
  | { type: 'copy' }
  | { type: 'paste' }
  | { type: 'hole'; hole: boolean }
  | { type: 'resize'; size: Partial<Vec3> }
  | { type: 'library'; visible: boolean | 'toggle'; tab?: LibraryTab }
  | { type: 'page'; op: PageOp }
  /** Réponse à la demande de suppression d'un design (deux confirmations). */
  | { type: 'deleteDesign'; confirm: boolean }
  | { type: 'save'; name?: string }
  | { type: 'newDesign' }
  | { type: 'rename'; name: string }
  /** Texte écrit par la forme Texte sélectionnée (« écrire « Bonjour » »), casse et accents gardés. */
  | { type: 'write'; text: string }
  | { type: 'projection'; mode: Projection | 'toggle' }
  /** Réponse à « enregistrer les modifications ? » : save passe par « enregistrer ». */
  | { type: 'confirm'; answer: 'discard' | 'cancel' }
  /** Centrer la vue et le zoom sur la sélection, ou sur toute la scène. */
  | { type: 'frame' }
  /** Couleur de la sélection (code « #rrggbb »). */
  | { type: 'color'; color: string }
  | { type: 'transparent'; transparent: boolean | 'toggle' }
  /** Groupe : chaque forme garde sa couleur, ou tout prend celle du groupe. */
  | { type: 'multicolor'; multicolor: boolean | 'toggle' }
  | { type: 'mirror'; axis: Axis }
  /** Verrouiller ou déverrouiller la sélection (bascule). */
  | { type: 'lock' }
  | { type: 'hide' }
  | { type: 'showAll' }
  /** Export STL (formes sélectionnées, sinon toute la scène). */
  | { type: 'exportStl' }
  /** Export de la sélection (sinon de tout) en OBJ. */
  | { type: 'exportObj' }
  /** Le design entier dans un fichier .babiole sur le disque. */
  | { type: 'exportDesign' }
  /** Choisir un fichier STL, OBJ ou .babiole à importer. */
  | { type: 'importFile' }
  /** Éditeur d'esquisse (extrusion) : ouvrir, outils, points, vue, terminer. */
  | { type: 'sketch'; op: SketchOp }
  /** Extrusion sélectionnée : nouveau contour (x y en mm, point après point). */
  | { type: 'profile'; points: Point2[] }
  | { type: 'align'; axis: Axis; to: AlignTo }
  /** Répartit la sélection (au moins trois formes) à espaces égaux le long d'un axe. */
  | { type: 'distribute'; axis: Axis }
  /** Ouvre, ferme ou bascule un panneau d'outil (couleurs, aligner, miroir). */
  | { type: 'tool'; tool: ToolName | null; toggle?: boolean; tab?: ColorOp }
  /** Règle un canal de la couleur de la sélection (« couleur rouge plus 10 »). */
  | { type: 'colorAdjust'; channel: ColorChannel; delta: number }
  /** Met le curseur dans un champ de l'inspecteur (pour taper ou dicter la valeur). */
  | { type: 'focusField'; field: 'longueur' | 'largeur' | 'hauteur' }
  /** Propriété de forme (« propriété côtés plus 1 », « propriété biseau 2 »). */
  | { type: 'shapeParam'; key: ParamKey; delta?: number; value?: number }
  | { type: 'tinkercad'; op: TinkercadOp };

/** Commandes de la visionneuse de designs Tinkercad sauvegardés. */
export type TinkercadOp =
  /** folder : choisir un dossier même si une sauvegarde est déjà importée. */
  | { kind: 'open'; folder?: true }
  | { kind: 'show'; query: string }
  | { kind: 'next' }
  | { kind: 'previous' }
  | { kind: 'mode'; mode: 'final' | 'calcule' | 'pieces' }
  | { kind: 'list' }
  /** Convertir le design affiché en design Babiole modifiable. */
  | { kind: 'edit' }
  | { kind: 'close' };

/** Panneaux d'outils de la barre du haut, comme dans Tinkercad. */
export type ToolName = 'couleurs' | 'aligner' | 'miroir' | 'vue' | 'proprietes' | 'exporter';
export type AlignTo = 'min' | 'centre' | 'max';
/** Onglets du panneau des couleurs, comme dans Tinkercad. */
export type ColorTab = 'predefinies' | 'personnalise';
/** Ce qu'on demande au panneau des couleurs : un onglet, le mode RGB/HSB, copier ou saisir le code. */
/** Opérations de l'éditeur d'esquisse (« esquisse plume », « esquisse lisse »…). */
export const SKETCH_OPS = [
  'ouvrir', 'terminer', 'abandonner', 'plume', 'modifier', 'anguleux', 'lisse', 'deconnecter', 'inserer', 'supprimer', 'retirer',
  'annuler', 'retablir', 'zoomplus', 'zoommoins', 'accueil', 'cadrer', 'grille', 'gauche', 'droite', 'haut', 'bas',
  'suivant', 'precedent', 'effacer',
] as const;
export type SketchOp = (typeof SKETCH_OPS)[number];

export type ColorOp = ColorTab | 'bascule' | 'rgb' | 'hsb' | 'mode' | 'copier' | 'saisir';
/** Canaux réglables de l'onglet Personnalisé (RGB ou HSB). */
export type ColorChannel = 'rouge' | 'vert' | 'bleu' | 'teinte' | 'saturation' | 'luminosite';

/** Onglets de la bibliothèque, à droite de l'écran. */
export type LibraryTab = 'formes' | 'babiole' | 'tinkercad' | 'tout' | 'suivant';

export type ParseResult = { ok: true; actions: Action[] } | { ok: false; error: string };

const CREATE_VERBS = new Set(['ajouter', 'ajoute', 'creer', 'cree', 'nouveau', 'nouvelle', 'un', 'une', 'insere', 'inserer']);

const MOVE_VERBS = new Set(['deplacer', 'deplace', 'bouger', 'bouge', 'decaler', 'decale', 'pousser', 'pousse']);

/** Directions parlées → axe et signe. « avant » rapproche de l'utilisateur (y négatif). */
const DIRECTIONS: Record<string, { axis: Axis; sign: 1 | -1 }> = {
  x: { axis: 'x', sign: 1 },
  y: { axis: 'y', sign: 1 },
  z: { axis: 'z', sign: 1 },
  droite: { axis: 'x', sign: 1 },
  gauche: { axis: 'x', sign: -1 },
  arriere: { axis: 'y', sign: 1 },
  fond: { axis: 'y', sign: 1 },
  avant: { axis: 'y', sign: -1 },
  haut: { axis: 'z', sign: 1 },
  monter: { axis: 'z', sign: 1 },
  monte: { axis: 'z', sign: 1 },
  bas: { axis: 'z', sign: -1 },
  descendre: { axis: 'z', sign: -1 },
  descends: { axis: 'z', sign: -1 },
  descend: { axis: 'z', sign: -1 },
};

/** Dragon peut écrire « ix », « i grec », « zed » pour les lettres. */
const AXIS_ALIASES: Record<string, string> = { ix: 'x', igrec: 'y', zed: 'z', zede: 'z' };

const VIEWS: Record<string, ViewName> = {
  dessus: 'dessus',
  haut: 'dessus',
  dessous: 'dessous',
  face: 'face',
  devant: 'face',
  avant: 'face',
  arriere: 'arriere',
  derriere: 'arriere',
  gauche: 'gauche',
  droite: 'droite',
  iso: 'iso',
  isometrique: 'iso',
  normale: 'iso',
};

const UNITS: Record<string, number> = {
  zero: 0, un: 1, une: 1, deux: 2, trois: 3, quatre: 4, cinq: 5, six: 6, sept: 7, huit: 8, neuf: 9,
  dix: 10, onze: 11, douze: 12, treize: 13, quatorze: 14, quinze: 15, seize: 16,
};
const TENS: Record<string, number> = {
  vingt: 20, vingts: 20, trente: 30, quarante: 40, cinquante: 50, soixante: 60,
};

const FILLER = new Set(['de', 'du', 'le', 'la', 'les', 'l', 'sur', 'en', 'mm', 'millimetre', 'millimetres', 'par', 'et', 'a', 'vers', 'objet', 'forme', 'numero', 'no', 'n']);

export function normalize(text: string): string {
  return text
    .toLowerCase()
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .replace(/(\d),(\d)/g, '$1.$2') // 2,5 → 2.5
    .replace(/i grec/g, 'igrec')
    .replace(/-(?=\d)/g, ' -') // « x-10 » → « x -10 »
    .replace(/[^a-z0-9.\- ]+/g, ' ') // ponctuation de Dragon, apostrophes, traits d'union entre mots
    .replace(/-(?!\d)/g, ' ') // « vingt-deux » → « vingt deux »
    .replace(/\.(?!\d)/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

/**
 * Lit un nombre à partir de tokens[start]. Gère « 20 », « -5 », « 2.5 »,
 * « moins cinq », « vingt deux », « soixante dix », « quatre vingt », « cent vingt ».
 */
export function readNumber(tokens: string[], start: number): { value: number; next: number } | null {
  let i = start;
  let sign = 1;
  if (tokens[i] === 'moins') {
    sign = -1;
    i++;
  }
  const token = tokens[i];
  if (token === undefined) return null;
  if (/^-?\d+(\.\d+)?$/.test(token)) return { value: sign * Number(token), next: i + 1 };

  // « deux trois » donne deux nombres, pas 5 : une unité ne suit jamais une unité.
  let total = 0;
  let current = 0;
  let last: 'none' | 'unit' | 'ten' | 'hundred' = 'none';
  while (i < tokens.length) {
    const t = tokens[i];
    if (t === 'cent' || t === 'cents') {
      if (last === 'hundred') break;
      current = (current || 1) * 100;
      last = 'hundred';
    } else if (t === 'mille') {
      total += (current || 1) * 1000;
      current = 0;
      last = 'hundred';
    } else if (t === 'quatre' && (tokens[i + 1] === 'vingt' || tokens[i + 1] === 'vingts') && last !== 'unit' && last !== 'ten') {
      current += 80;
      last = 'ten';
      i++;
    } else if (t in TENS) {
      if (last === 'unit' || last === 'ten') break;
      current += TENS[t];
      last = 'ten';
    } else if (t === 'et' && last === 'ten' && (tokens[i + 1] === 'un' || tokens[i + 1] === 'onze')) {
      // « vingt et un », « soixante et onze »
    } else if (t in UNITS) {
      const afterDix = tokens[i - 1] === 'dix' && ['sept', 'huit', 'neuf'].includes(t); // dix-sept
      if (last === 'unit' && !afterDix) break;
      current += UNITS[t];
      last = 'unit';
    } else if (t === 'virgule' && last !== 'none') {
      const decimal = tokens[i + 1];
      const digits = decimal && /^\d+$/.test(decimal) ? decimal : decimal && decimal in UNITS ? String(UNITS[decimal]) : null;
      if (digits === null) break;
      return { value: sign * (total + current + Number(`0.${digits}`)), next: i + 2 };
    } else {
      break;
    }
    i++;
  }
  const found = last !== 'none';
  if (!found) return null;
  return { value: sign * (total + current), next: i };
}

function readNumbers(tokens: string[], start: number): { values: number[]; next: number } {
  const values: number[] = [];
  let i = start;
  while (i < tokens.length) {
    if (tokens[i] === 'par' || tokens[i] === 'x' || tokens[i] === 'fois' || FILLER.has(tokens[i])) {
      i++;
      continue;
    }
    const n = readNumber(tokens, i);
    if (!n) break;
    values.push(n.value);
    i = n.next;
  }
  return { values, next: i };
}

function parseOne(phrase: string): Action | string {
  let tokens = joinDemi(phrase.split(' ').filter(Boolean).map((t) => AXIS_ALIASES[t] ?? t));
  if (tokens.length === 0) return 'Phrase vide';

  const first = tokens[0];
  const rest = tokens.slice(1).join(' ');

  // Pose au pointeur : « placer cube », puis le clic envoie « placer cube en 10 -5 0 ».
  if (['placer', 'place', 'poser', 'pose'].includes(first) && tokens[1] in SHAPE_WORDS) {
    const kind = SHAPE_WORDS[tokens[1]];
    const split = tokens.indexOf('en', 2);
    const head = split < 0 ? tokens : tokens.slice(0, split);
    const dims = readNumbers(head, 2);
    if (dims.next < head.length) return `Je n'ai pas compris « ${head.slice(dims.next).join(' ')} »`;
    if (dims.values.some((v) => v <= 0)) return 'Les dimensions doivent être positives';
    if (split < 0) return { type: 'place', kind, dims: dims.values };
    // Collée sur une face de côté : « placer cube en 10 -5 0 rotation 0 -90 0 ».
    const turn = tokens.indexOf('rotation', split + 1);
    const at = readNumbers(turn < 0 ? tokens : tokens.slice(0, turn), split + 1);
    if (at.values.length !== 3 || at.next < (turn < 0 ? tokens.length : turn)) return 'Position : trois nombres, par exemple « placer cube en 10 -5 0 »';
    const [x, y, z] = at.values;
    if (turn < 0) return { type: 'create', kind, dims: dims.values, at: { x, y, z } };
    const r = readNumbers(tokens, turn + 1);
    if (r.values.length !== 3 || r.next < tokens.length) return 'Rotation : trois angles, par exemple « rotation 0 -90 0 »';
    return { type: 'create', kind, dims: dims.values, at: { x, y, z }, rotation: { x: r.values[0], y: r.values[1], z: r.values[2] } };
  }
  if (tokens.join(' ') === 'annuler pose' || tokens.join(' ') === 'arreter pose') return { type: 'cancelPlace' };

  // Page des designs : avant « annuler » (qui prend « retour ») et la suppression (« effacer »).
  const page = parsePage(tokens);
  if (page) return page;
  const projection = parseProjection(tokens);
  if (projection) return projection;
  if (isFrame(tokens)) return { type: 'frame' };
  const answer = parseConfirm(tokens);
  if (answer) return answer;
  const tool = parseTools(tokens);
  if (tool) return tool;

  // Annuler / rétablir
  if (['annuler', 'annule', 'defaire', 'defais', 'retour'].includes(first)) return { type: 'undo' };
  if (['retablir', 'retablis', 'refaire', 'refais'].includes(first)) return { type: 'redo' };
  if (['aide', 'aider', 'commandes'].includes(first)) return { type: 'help' };
  if (first === 'plein' && tokens[1] === 'ecran' && tokens.length === 2) return { type: 'fullscreen' };

  if (['nouveau', 'nouvelle'].includes(first) && ['design', 'scene', 'projet', 'dessin'].includes(tokens[1]) && tokens.length === 2) {
    return { type: 'newDesign' };
  }

  // Bibliothèque (panneau de droite) : avant la visionneuse, qui prend « fermer ».
  const library = parseLibrary(tokens);
  if (library) return library;

  // Copie, trou ou solide, dimensions
  if (['dupliquer', 'duplique', 'cloner', 'clone'].includes(first)) return { type: 'duplicate' };
  if (['copier', 'copie'].includes(first) && tokens.length <= 2) return { type: 'copy' };
  if (['coller', 'colle'].includes(first) && tokens.length <= 2) return { type: 'paste' };
  const holeWord = ['mettre', 'met', 'transformer', 'transforme', 'rendre', 'rends'].includes(first) ? tokens[tokens.length - 1] : first;
  if (tokens.length <= 3 && holeWord in HOLE_WORDS) return { type: 'hole', hole: HOLE_WORDS[holeWord] };
  const resize = parseResize(tokens);
  if (resize) return resize;

  // Visionneuse Tinkercad
  const tinkercad = parseTinkercad(tokens);
  if (tinkercad) return tinkercad;

  // Suppression
  if (['supprimer', 'supprime', 'effacer', 'efface', 'enlever', 'enleve', 'detruire', 'detruis'].includes(first)) {
    return { type: 'delete' };
  }

  // Sélection
  if ((first === 'tout' && (tokens.length === 1 || rest.startsWith('selection'))) || phrase === 'selectionner tout' || phrase === 'selectionne tout') {
    return { type: 'selectAll' };
  }
  if (['aucun', 'deselectionner', 'deselectionne', 'rien'].includes(first)) return { type: 'deselect' };
  if (['selectionner', 'selectionne', 'choisir', 'choisis', 'prendre', 'prends', 'objet', 'forme', 'numero'].includes(first)) {
    const { values } = readNumbers(tokens, 1);
    if (values.length === 0) return 'Dites le numéro de la forme, par exemple « sélectionner 2 »';
    return { type: 'select', ids: values.map(Math.round) };
  }

  // Vues et zoom
  if (first === 'vue' && tokens[1] === 'direction') {
    const { values, next } = readNumbers(tokens, 2);
    if (values.length !== 3 || next < tokens.length || values.every((n) => n === 0)) return 'Direction de vue : trois nombres, par exemple « vue direction 1 -1 1 »';
    const [x, y, z] = values.map((n) => Math.sign(n));
    return { type: 'viewDirection', direction: { x, y, z } };
  }
  if (first === 'vue' || first === 'voir' || first === 'camera') {
    const word = tokens.slice(1).find((t) => !FILLER.has(t) && t !== 'de');
    const view = word && VIEWS[word];
    if (!view) return 'Vue inconnue. Essayez « vue dessus », « vue face », « vue droite » ou « vue iso »';
    return { type: 'view', view };
  }
  if (first === 'zoom' || first === 'zoomer') {
    const out = tokens.some((t) => ['arriere', 'moins', 'out', 'eloigner', 'dezoomer'].includes(t));
    return { type: 'zoom', direction: out ? 'out' : 'in' };
  }
  if (['rapprocher', 'rapproche', 'agrandir'].includes(first)) return { type: 'zoom', direction: 'in' };
  if (['eloigner', 'eloigne', 'dezoomer', 'dezoome', 'reculer', 'recule'].includes(first)) return { type: 'zoom', direction: 'out' };

  // Création : « cube 20 », « ajoute un cylindre 10 30 »
  let i = 0;
  while (i < tokens.length && CREATE_VERBS.has(tokens[i]) && !(tokens[i] in SHAPE_WORDS)) i++;
  if (tokens[i] in SHAPE_WORDS) {
    const kind = SHAPE_WORDS[tokens[i]];
    const { values, next } = readNumbers(tokens, i + 1);
    if (next < tokens.length) return `Je n'ai pas compris « ${tokens.slice(next).join(' ')} »`;
    if (values.some((v) => v <= 0)) return 'Les dimensions doivent être positives';
    return { type: 'create', kind, dims: values };
  }

  // Groupes : « regrouper », « dissocier »
  if (['regrouper', 'regroupe', 'grouper', 'groupe', 'groupez', 'regroupez'].includes(first) && tokens.includes('lot')) return { type: 'group', lot: true };
  if (tokens.length <= 3 && ['regrouper', 'regroupe', 'grouper', 'groupe', 'groupez', 'regroupez'].includes(first)) return { type: 'group' };
  if (tokens.length <= 3 && ['dissocier', 'dissocie', 'degrouper', 'degroupe', 'separer', 'separe'].includes(first)) return { type: 'ungroup' };

  // Rotation : « tourner 45 », « tourner x 90 », « pivoter de moins 15 degrés autour de y »
  const rotation = parseRotate(tokens);
  if (rotation) return rotation;

  // Déplacement : « déplacer x 10 », « droite 5 », « monter 3 », « déplacer gauche »
  tokens = MOVE_VERBS.has(first) ? tokens.slice(1) : tokens;
  const dirIndex = tokens.findIndex((t) => t in DIRECTIONS);
  if (dirIndex !== -1 && (MOVE_VERBS.has(first) || dirIndex === 0)) {
    const { axis, sign } = DIRECTIONS[tokens[dirIndex]];
    const others = tokens.filter((_, k) => k !== dirIndex);
    const { values, next } = readNumbers(others, 0);
    if (next < others.length) return `Je n'ai pas compris « ${others.slice(next).join(' ')} »`;
    const amount = values.length > 0 ? values[0] : 1;
    return { type: 'move', axis, amount: sign * amount };
  }
  if (MOVE_VERBS.has(first)) return 'Précisez la direction : x, y, z, gauche, droite, avant, arrière, haut ou bas';

  return `Commande inconnue : « ${phrase} ». Dites « aide » pour la liste`;
}

const HOLE_WORDS: Record<string, boolean> = {
  trou: true, troue: true, percage: true, percer: true, perce: true, creux: true, evider: true,
  solide: false, plein: false, pleine: false, remplir: false,
};

/** Côtés de l'encombrement, avec les noms de l'inspecteur de Tinkercad. */
const SIDE_WORDS: Record<string, (keyof Vec3)[]> = {
  longueur: ['x'],
  largeur: ['y'],
  profondeur: ['y'],
  hauteur: ['z'],
  diametre: ['x', 'y'],
};

/**
 * « demi sphère » (ou « demi-sphère », dont le trait d'union a été retiré) devient un seul mot,
 * de même « boîte arrondie », « pavé arrondi », « engrenage rond », « filetage libre », « tube cintré » et « tube conique ».
 */
function joinDemi(tokens: string[]): string[] {
  const out: string[] = [];
  for (let i = 0; i < tokens.length; i++) {
    if (tokens[i] === 'demi' && tokens[i + 1]) out.push(`demi${tokens[++i]}`);
    else if ((tokens[i] === 'boite' || tokens[i] === 'cube' || tokens[i] === 'pave') && (tokens[i + 1] === 'arrondie' || tokens[i + 1] === 'arrondi')) {
      out.push('boitearrondie');
      i++;
    } else if (tokens[i] === 'engrenage' && (tokens[i + 1] === 'rond' || tokens[i + 1] === 'arrondi')) {
      out.push('engrenagerond');
      i++;
    } else if ((tokens[i] === 'filetage' || tokens[i] === 'vis' || tokens[i] === 'tige') && tokens[i + 1] === 'libre') {
      out.push('filetagelibre');
      i++;
    } else if (tokens[i] === 'tube' && (tokens[i + 1] === 'cintre' || tokens[i + 1] === 'coude')) {
      out.push('tubecintre');
      i++;
    } else if (tokens[i] === 'engrenage' && tokens[i + 1] === 'couronne') {
      out.push('engrenagecouronne');
      i++;
    } else if (tokens[i] === 'engrenage' && tokens[i + 1] === 'conique') {
      out.push('engrenageconique');
      i++;
    } else if (tokens[i] === 'tube' && tokens[i + 1] === 'conique') {
      out.push('tubeconique');
      i++;
    } else out.push(tokens[i]);
  }
  return out;
}

function parseResize(tokens: string[]): Action | string | null {
  const words = tokens[0] === 'redimensionner' || tokens[0] === 'changer' ? tokens.slice(1) : tokens;
  const [first] = words;
  if (!first) return null;
  const sides = SIDE_WORDS[first];
  const all = ['taille', 'dimension', 'dimensions'].includes(first);
  if (!sides && !all) return null;
  const { values, next } = readNumbers(words, 1);
  if (next < words.length) return `Je n'ai pas compris « ${words.slice(next).join(' ')} »`;
  if (values.length === 0) return `Dites la valeur en millimètres, par exemple « ${first} 30 »`;
  if (values.some((v) => v <= 0)) return 'Les dimensions doivent être positives';
  if (sides) {
    if (values.length > 1) return `Un seul nombre après « ${first} »`;
    return { type: 'resize', size: Object.fromEntries(sides.map((side) => [side, values[0]])) };
  }
  if (values.length === 2 || values.length > 3) return 'Dites un nombre (taille égale partout) ou trois : longueur, largeur, hauteur';
  const [x, y = x, z = x] = values;
  return { type: 'resize', size: { x, y, z } };
}

function parseLibrary(all: string[]): Action | null {
  const tokens = all.filter((t) => !FILLER.has(t));
  const [first] = tokens;
  if (first === 'formes' && tokens.length === 1) return { type: 'library', visible: true, tab: 'formes' };
  // Groupe de formes affiché par la bibliothèque (menu en haut, Maj+B pour le suivant).
  if (tokens.includes('groupe') && tokens.includes('suivant')) return { type: 'library', visible: true, tab: 'suivant' };
  if ((first === 'generateurs' || first === 'generateur') && tokens.length === 2) {
    if (tokens[1] === 'tinkercad') return { type: 'library', visible: true, tab: 'tinkercad' };
    if (tokens[1] === 'babiole') return { type: 'library', visible: true, tab: 'babiole' };
  }
  if (tokens.join(' ') === 'formes base' || tokens.join(' ') === 'formes simples') return { type: 'library', visible: true, tab: 'formes' };
  if (tokens.join(' ') === 'toutes formes' || tokens.join(' ') === 'toutes les formes') return { type: 'library', visible: true, tab: 'tout' };
  if (first === 'onglet' && (tokens[1] === 'formes' || tokens[1] === 'forme')) return { type: 'library', visible: true, tab: 'formes' };
  const index = tokens.findIndex((t) => t === 'bibliotheque' || t === 'catalogue');
  if (index === -1 || index > 1) return null;
  if (index === 0) return { type: 'library', visible: 'toggle' };
  if (['afficher', 'affiche', 'montrer', 'montre', 'ouvrir', 'ouvre'].includes(first)) return { type: 'library', visible: true };
  if (['masquer', 'masque', 'cacher', 'cache', 'fermer', 'ferme', 'replier', 'replie'].includes(first)) return { type: 'library', visible: false };
  return null;
}

const PAGE_TABS: Record<string, DesignsTab> = { babiole: 'babiole', tinkercad: 'tinkercad', designs: 'tinkercad', design: 'tinkercad' };

function parsePage(tokens: string[]): Action | null {
  const op = (o: PageOp): Action => ({ type: 'page', op: o });
  const words = tokens.filter((t) => !FILLER.has(t));
  const [first, second] = words;
  if (first === 'mes' && DESIGN_WORDS.has(second)) return op({ kind: 'open', tab: 'babiole' });
  if (DESIGN_WORDS.has(first) && words.length === 1) return op({ kind: 'open' });
  if (first === 'designs' && second in PAGE_TABS) return op({ kind: 'open', tab: PAGE_TABS[second] });
  if (first === 'onglet' && second in PAGE_TABS) return op({ kind: 'open', tab: PAGE_TABS[second] });
  if (first === 'page' && ['suivante', 'suivant'].includes(second)) return op({ kind: 'next' });
  if (first === 'page' && ['precedente', 'precedent'].includes(second)) return op({ kind: 'previous' });
  if (first === 'editeur' || (['retour', 'revenir', 'retourner'].includes(first) && second === 'editeur')) return op({ kind: 'close' });
  if (['fermer', 'ferme', 'quitter'].includes(first) && ['page', 'designs'].includes(second)) return op({ kind: 'close' });
  const text = words.join(' ');
  if (/^(?:ouvrir |ouvre )?dossier(?: designs?)?$/.test(text)) return op({ kind: 'folder', op: 'open' });
  if (/^(?:changer|change|choisir|choisis) (?:le )?dossier(?: designs?)?$/.test(text)) return op({ kind: 'folder', op: 'change' });
  if (['chercher', 'cherche', 'rechercher', 'recherche', 'filtrer', 'filtre', 'trouver', 'trouve'].includes(first)) {
    return op({ kind: 'search', query: words.slice(1).join(' ') });
  }
  if ((['effacer', 'efface', 'vider', 'vide'].includes(first) && second === 'recherche') || (first === 'tout' && second === 'afficher')) {
    return op({ kind: 'search', query: '' });
  }
  if (['supprimer', 'effacer', 'detruire'].includes(first) && DESIGN_WORDS.has(second) && words.length >= 3) {
    const n = readNumber(words, 2);
    if (n && n.next === words.length && n.value >= 1) return op({ kind: 'delete', number: Math.round(n.value) });
  }
  if (['confirmer', 'confirme'].includes(first) && second === 'suppression') return { type: 'deleteDesign', confirm: true };
  if (['annuler', 'annule'].includes(first) && second === 'suppression') return { type: 'deleteDesign', confirm: false };
  if (['ouvrir', 'ouvre'].includes(first) && words.length >= 2) {
    const n = readNumber(words, 1);
    if (n && n.next === words.length && n.value >= 1) return op({ kind: 'pick', number: Math.round(n.value) });
  }
  return null;
}

const ORTHO_WORDS = new Set(['2d', 'orthogonal', 'orthogonale', 'orthographique', 'ortho']);
const PERSPECTIVE_WORDS = new Set(['3d', 'perspective']);

function parseProjection(tokens: string[]): Action | null {
  const words = tokens.filter((t) => !FILLER.has(t) && !['vue', 'mode', 'camera', 'en', 'passer', 'passe'].includes(t));
  if (words.length === 1 && words[0] === 'projection') return { type: 'projection', mode: 'toggle' };
  if (words.length !== 1) return null;
  if (ORTHO_WORDS.has(words[0])) return { type: 'projection', mode: 'orthogonale' };
  if (PERSPECTIVE_WORDS.has(words[0])) return { type: 'projection', mode: 'perspective' };
  return null;
}

/**
 * « écrire « Bonjour » » ou « écrire Bonjour » : texte de la forme Texte, pris dans le texte
 * d'origine (majuscules, accents et espaces gardés).
 */
function parseWrite(text: string): Action | null {
  const match = /^\s*(?:écrire|ecrire|écris|ecris)(?:\s+le\s+texte)?\s+(.*)$/is.exec(text);
  if (!match) return null;
  const quoted = /^«\s?([\s\S]*?)\s?»\s*$/.exec(match[1].trim());
  return { type: 'write', text: quoted ? quoted[1] : match[1].trim() };
}

/** « renommer Support téléphone » : nom pris dans le texte d'origine, comme pour « enregistrer sous ». */
function parseRename(text: string): Action | null {
  const match = /^\s*(?:renommer|renomme|nommer|nomme|appeler|appelle)\b(?:\s+(?:le\s+)?design)?(?:\s+(?:en|comme))?\s*(.*)$/i.exec(text);
  if (!match) return null;
  return { type: 'rename', name: match[1].replace(/[«»"“”]/g, '').replace(/[.!?,;:]+$/, '').trim() };
}

/**
 * « enregistrer sous Support téléphone » : le nom est pris dans le texte d'origine,
 * avec ses accents et majuscules. Renvoie null si la phrase n'est pas un enregistrement.
 */
function parseSave(text: string): Action | null {
  const match = /^\s*(?:enregistrer|enregistre|sauvegarder|sauvegarde)\b(?:\s+(?:sous|comme))?(?:\s+(?:le\s+)?(?:nom|design))?\s*(.*)$/i.exec(text);
  if (!match) return null;
  const name = match[1].replace(/[«»"“”]/g, '').replace(/[.!?,;:]+$/, '').trim();
  return name ? { type: 'save', name } : { type: 'save' };
}

const DESIGN_WORDS = new Set(['design', 'designs', 'modele', 'modeles', 'conception', 'conceptions']);

function parseTinkercad(tokens: string[]): Action | string | null {
  const op = (o: TinkercadOp): Action => ({ type: 'tinkercad', op: o });
  const [first, second] = tokens;
  const words = new Set(tokens);
  if (['charger', 'charge', 'importer', 'importe'].includes(first) && (words.has('tinkercad') || words.has('sauvegarde'))) {
    return op({ kind: 'open', folder: true });
  }
  if (['tinkercad', 'visionneuse'].includes(first) || (['ouvrir', 'ouvre'].includes(first) && (words.has('tinkercad') || words.has('sauvegarde')))) {
    return op({ kind: 'open' });
  }
  if (['fermer', 'ferme', 'quitter', 'quitte'].includes(first)) return op({ kind: 'close' });
  if (['modifier', 'modifie', 'editer', 'edite'].includes(first)) return op({ kind: 'edit' });
  if (['suivant', 'suivante'].includes(first) || (DESIGN_WORDS.has(first) && ['suivant', 'suivante'].includes(second))) {
    return op({ kind: 'next' });
  }
  if (['precedent', 'precedente'].includes(first) || (DESIGN_WORDS.has(first) && ['precedent', 'precedente'].includes(second))) {
    return op({ kind: 'previous' });
  }
  if (first === 'liste') return op({ kind: 'list' });
  if (first === 'mode' || first === 'pieces' || first === 'final' || first === 'detail' || first === 'calcule') {
    const word = first === 'mode' ? second : first;
    if (word === 'pieces' || word === 'piece' || word === 'detail') return op({ kind: 'mode', mode: 'pieces' });
    if (word === 'final' || word === 'finale' || word === 'objets' || word === 'objet') return op({ kind: 'mode', mode: 'final' });
    if (word === 'calcule' || word === 'calcul' || word === 'recalcule' || word === 'babiole') return op({ kind: 'mode', mode: 'calcule' });
    if (first === 'mode') return 'Modes possibles : « mode final », « mode calculé » ou « mode pièces »';
  }
  if (DESIGN_WORDS.has(first)) {
    const query = tokens.slice(1).filter((t) => !['numero', 'no', 'n', 'le', 'la', 'l'].includes(t));
    if (query.length === 0) return op({ kind: 'list' });
    // « design douze » : nombre en lettres accepté.
    const n = readNumber(query, 0);
    const asNumber = n && n.next === query.length ? String(n.value) : null;
    return op({ kind: 'show', query: asNumber ?? query.join(' ') });
  }
  return null;
}

/** Plusieurs commandes peuvent s'enchaîner avec « puis » ou « ensuite ». */
export function parse(text: string): ParseResult {
  if (!normalize(text)) return { ok: false, error: 'Phrase vide' };
  // Découpe sur le texte d'origine : un nom de design garde ses accents. Un texte entre
  // guillemets « » n'est pas découpé (« écrire « et puis voilà » »).
  const quotes: string[] = [];
  const masked = text.replace(/«[^»]*»/g, (q) => `\u0000${quotes.push(q) - 1}\u0000`);
  const phrases = masked
    .split(/(?<![\p{L}\d])(?:et puis|puis|ensuite)(?![\p{L}\d])/iu)
    .map((p) => p.replace(/\u0000(\d+)\u0000/g, (_, i: string) => quotes[Number(i)]))
    .filter((p) => normalize(p));
  const actions: Action[] = [];
  for (const raw of phrases) {
    const named = parseWrite(raw) ?? parseSave(raw) ?? parseRename(raw);
    if (named) {
      if (named.type === 'rename' && !named.name) return { ok: false, error: 'Dites le nouveau nom, par exemple « renommer Support téléphone »' };
      actions.push(named);
      continue;
    }
    const result = parseOne(normalize(raw));
    if (typeof result === 'string') return { ok: false, error: result };
    actions.push(result);
  }
  return { ok: true, actions };
}

/** Aide (F1) : chaque bouton a sa touche, rappelée aussi dans son infobulle. */
export const HELP_TEXT = [
  'Raccourcis clavier (l’infobulle de chaque bouton rappelle sa touche)',
  'Design : enregistré automatiquement · Ctrl+S enregistrer · Ctrl+O page des designs · Alt+N nouveau design · Ctrl+E exporter en STL (sélection, sinon tout) · Ctrl+Maj+E panneau Exporter (STL, OBJ, fichier .babiole) · Ctrl+I importer un fichier STL, OBJ ou .babiole (ou le glisser sur la vue) · « supprimer design 3 » puis Entrée deux fois',
  'Dimensions : N met le curseur dans la longueur, Tab passe à la suivante, Entrée valide, Échap sort',
  'Modifier : Ctrl+Z annuler · Ctrl+Y rétablir · Ctrl+C copier · Ctrl+V coller · Ctrl+D dupliquer · Suppr supprimer',
  'Sélection : Ctrl+A tout sélectionner · Échap désélectionner (ou fermer la page, l’aperçu, la question)',
  'Groupes : Ctrl+G regrouper en union (les perçages creusent) · Ctrl+B regrouper en lot (sans fusion, chaque forme garde sa couleur) · Ctrl+Maj+G dissocier',
  'Verrou et visibilité : Ctrl+L verrouiller / déverrouiller · Ctrl+H masquer · Ctrl+Maj+H afficher les formes masquées',
  'Outils : C couleurs (P prédéfinies / personnalisé, T transparent, U multicolore ; onglet Personnalisé : 7 8 9 augmentent, 4 5 6 diminuent, Maj de 10, K RGB / HSB, I code HEX, J copier) · L aligner (puis 1 à 9, ou X Y Z pour répartir à espaces égaux trois formes ou plus) · M miroir (puis X, Y, Z) · O propriétés de la forme (côtés, biseau, rayon… ; 7 8 9 / 4 5 6, Maj grand pas) · Échap ferme le panneau',
  'Forme : H perçage · S solide · flèches déplacer du pas choisi · Ctrl+↑ / Ctrl+↓ monter / descendre',
  'Extrusion et pivot (profil tourné autour de l’axe vert, à sa droite) : K modifier l’esquisse (plein écran) · P plume (chaque clic ajoute un point, clic sur le point 1 pour fermer) · A modifier (clic sur un point puis clic où le mettre, ou flèches) · 1 anguleux · 2 lissé · 3 poignées déconnectées (sur un point lissé, ses deux poignées carrées règlent la courbe : clic sur une poignée puis clic où la mettre, ou flèches) · I insérer · Suppr supprimer le point · Retour arrière retirer le dernier · N / Maj+N point suivant / précédent · G pas de grille · F cadrer · + / − zoom · Ctrl+Z / Ctrl+Y · Échap ou Entrée terminer · Maj+Échap abandonner',
  'Texte (bibliothèque : Texte) : K met le curseur dans le texte, Entrée valide · police (liste déroulante), biseau et segments dans les propriétés (O) · la longueur suit le texte, les lettres gardent leur hauteur',
  'Tourner de l’angle choisi : R / Maj+R autour de la verticale · T / Maj+T autour de x · G / Maj+G autour de y · Alt+R remettre droit',
  'Vue : F cadrer · Origine accueil · + / − zoom · 1 dessus · 2 face · 3 côté · 5 vue 2D ou perspective · V directions (chiffres du pavé, Maj en plongée, Alt par en dessous) · F11 plein écran',
  'Bibliothèque : B afficher ou masquer · Maj+B groupe de formes suivant (menu en haut : formes de base, générateurs Babiole, générateurs Tinkercad, toutes) · glisser une forme dans la scène pour la poser à l\'endroit voulu (sur le plan ou sur une forme), clic : à une place libre · F1 cette aide',
  'Tinkercad : E modifier dans Babiole · L liste · Page préc. / Page suiv. design précédent / suivant · Alt+1 pièces · Alt+2 final · Alt+3 calculé',
  'Page des designs : Page préc. / Page suiv. changer de page · Échap revenir à l’éditeur',
  'Babiole est un projet indépendant, ni affilié à Autodesk, ni approuvé par Autodesk. Tinkercad est une marque déposée d’Autodesk, Inc.',
];

const FRAME_WORDS = new Set(['cadrer', 'cadre', 'centrer', 'centre', 'recentrer', 'recentre', 'ajuster']);

/** « cadrer », « centrer la vue », « recentrer », « tout voir », « vue d'ensemble ». */
function isFrame(tokens: string[]): boolean {
  if (tokens.length === 0 || tokens.length > 4) return false;
  if (FRAME_WORDS.has(tokens[0])) return true;
  const text = tokens.join(' ');
  return text === 'tout voir' || text === 'voir tout' || /^vue d ?ensemble$/.test(text);
}

/** Réponses à la question posée avant de quitter un design modifié. */
function parseConfirm(tokens: string[]): Action | null {
  const text = tokens.join(' ');
  if (text === 'oui') return { type: 'save' };
  if (['non', 'ne pas enregistrer', 'ne pas sauvegarder', 'sans enregistrer', 'sans sauvegarder', 'ignorer', 'abandonner les modifications', 'ignorer les modifications'].includes(text)) {
    return { type: 'confirm', answer: 'discard' };
  }
  if (['rester', 'reste', 'je reste', 'rester ici', 'rester sur ce design'].includes(text)) return { type: 'confirm', answer: 'cancel' };
  return null;
}

const ROTATE_VERBS = new Set(['tourner', 'tourne', 'pivoter', 'pivote', 'rotation', 'faire', 'fais']);
const ROTATE_FILLER = new Set(['autour', 'axe', 'l', 'de', 'du', 'd', 'degre', 'degres', 'tourner', 'pivoter', 'rotation']);

function parseRotate(tokens: string[]): Action | string | null {
  const text = tokens.join(' ');
  if (['redresser', 'redresse', 'remettre droit', 'remets droit', 'remettre a plat', 'annuler la rotation', 'sans rotation', 'rotation zero'].includes(text)) {
    return { type: 'resetRotation' };
  }
  if (!ROTATE_VERBS.has(tokens[0]) || (['faire', 'fais'].includes(tokens[0]) && !tokens.includes('tourner') && !tokens.includes('pivoter'))) return null;
  let axis: Axis = 'z';
  const rest: string[] = [];
  for (const t of tokens.slice(1)) {
    if (t === 'x' || t === 'y' || t === 'z') axis = t;
    else if (!ROTATE_FILLER.has(t) && !FILLER.has(t)) rest.push(t);
  }
  if (rest.length === 0) return { type: 'rotate', axis, degrees: 90 };
  const { values, next } = readNumbers(rest, 0);
  if (next < rest.length || values.length !== 1) return 'Dites par exemple « tourner 45 » ou « tourner x 90 »';
  return { type: 'rotate', axis, degrees: values[0] };
}

const TOOL_WORDS: Record<string, ToolName> = {
  couleur: 'couleurs', couleurs: 'couleurs', palette: 'couleurs',
  aligner: 'aligner', aligne: 'aligner', alignement: 'aligner',
  directions: 'vue', orientation: 'vue',
  miroir: 'miroir', symetrie: 'miroir',
  proprietes: 'proprietes', propriete: 'proprietes', options: 'proprietes',
};

/** Côtés pour « aligner » : gauche / droite (x), avant / arrière (y), bas / haut (z). */
const ALIGN_SIDES: Record<string, { axis: Axis; to: AlignTo }> = {
  gauche: { axis: 'x', to: 'min' },
  droite: { axis: 'x', to: 'max' },
  avant: { axis: 'y', to: 'min' },
  arriere: { axis: 'y', to: 'max' },
  bas: { axis: 'z', to: 'min' },
  haut: { axis: 'z', to: 'max' },
};

/**
 * Couleurs, alignement et miroir : « couleur rouge », « couleur e2262f », « transparent »,
 * « opaque », « multicolore », « une couleur », « miroir x », « aligner gauche »,
 * « aligner centre y », « aligner z max » ; le mot seul ouvre ou ferme le panneau.
 */
function parseTools(tokens: string[]): Action | string | null {
  const text = tokens.join(' ');
  if (text === 'transparent' || text === 'transparence') return { type: 'transparent', transparent: true };
  if (text === 'opaque') return { type: 'transparent', transparent: false };
  if (text === 'basculer transparent') return { type: 'transparent', transparent: 'toggle' };
  if (text === 'basculer multicolore') return { type: 'multicolor', multicolor: 'toggle' };
  if (text === 'multicolore') return { type: 'multicolor', multicolor: true };
  if (text === 'une couleur' || text === 'unicolore') return { type: 'multicolor', multicolor: false };
  if (text === 'couleurs personnalisees' || text === 'couleur personnalisee') return { type: 'tool', tool: 'couleurs', tab: 'personnalise' };
  if (text === 'couleurs predefinies' || text === 'couleur predefinie') return { type: 'tool', tool: 'couleurs', tab: 'predefinies' };
  if (text === 'basculer onglet couleurs') return { type: 'tool', tool: 'couleurs', tab: 'bascule' };
  if (text === 'couleurs rgb' || text === 'mode rgb') return { type: 'tool', tool: 'couleurs', tab: 'rgb' };
  if (text === 'couleurs hsb' || text === 'mode hsb') return { type: 'tool', tool: 'couleurs', tab: 'hsb' };
  if (text === 'basculer mode couleurs') return { type: 'tool', tool: 'couleurs', tab: 'mode' };
  if (text === 'copier code couleur' || text === 'copier la couleur') return { type: 'tool', tool: 'couleurs', tab: 'copier' };
  if (text === 'saisir code couleur' || text === 'code couleur') return { type: 'tool', tool: 'couleurs', tab: 'saisir' };
  const field = /^(?:saisir|taper|champ) (longueur|largeur|hauteur|dimensions?)$/.exec(text);
  if (field) return { type: 'focusField', field: field[1].startsWith('dimension') ? 'longueur' : (field[1] as 'longueur' | 'largeur' | 'hauteur') };
  const param = /^(?:proprietes?|options?) (\w+) (?:(plus|moins) )?(\d+(?:[.,]\d+)?)$/.exec(text);
  if (param) {
    const key = PARAM_WORDS[param[1]];
    if (!key) return `Propriété inconnue : « ${param[1]} » (rayon, étapes, côtés, biseau, segments, sommet, épaisseur, plat, bords, dents, alésage, module, taille, jeu, qualité, échelle, base, torsion)`;
    const amount = Number(param[3].replace(',', '.'));
    if (!param[2]) return { type: 'shapeParam', key, value: amount };
    return { type: 'shapeParam', key, delta: param[2] === 'moins' ? -amount : amount };
  }
  const adjust = /^couleur (rouge|vert|bleu|teinte|saturation|luminosite) (plus|moins) (\d+)$/.exec(text);
  if (adjust) {
    const amount = Number(adjust[3]) * (adjust[2] === 'moins' ? -1 : 1);
    return { type: 'colorAdjust', channel: adjust[1] as ColorChannel, delta: amount };
  }
  const spread = /^(?:repartir|espacer|distribuer)(?: (?:a espaces egaux|egalement|regulierement))?(?: (?:selon|sur|en))?(?: (?:l )?axe)? ?(x|y|z)?$/.exec(text);
  if (spread) return spread[1] ? { type: 'distribute', axis: spread[1] as Axis } : 'Précisez l’axe : « répartir x », « répartir y » ou « répartir z »';
  if (['verrouiller', 'deverrouiller', 'verrou', 'cadenas'].includes(text)) return { type: 'lock' };
  if (['masquer', 'cacher', 'masquer la selection'].includes(text)) return { type: 'hide' };
  if (text === 'modifier l esquisse' || text === 'esquisse') return { type: 'sketch', op: 'ouvrir' };
  if (tokens[0] === 'esquisse' && tokens.length === 2) {
    const op = SKETCH_OPS.find((o) => o === tokens[1]);
    return op ? { type: 'sketch', op } : `Esquisse : « ${tokens[1]} » inconnu`;
  }
  // « profil 0 0 20 0 10 15 lisse » : paires x y en mm ; « lisse » après un point l'arrondit.
  if (tokens[0] === 'profil' && tokens.length > 1 && tokens[1] !== 'retirer') {
    const points: Point2[] = [];
    const usage = 'Profil : des paires x y en mm, par exemple « profil 0 0 20 0 10 15 lisse »';
    for (let i = 1; i < tokens.length; ) {
      // Après un point : « lisse », « libre » (poignées déconnectées), « poignees ex ey sx sy ».
      if (['lisse', 'l', 'libre', 'poignees'].includes(tokens[i])) {
        const last = points[points.length - 1];
        if (!last) return usage;
        last.lisse = true;
        if (tokens[i] === 'libre') last.libre = true;
        if (tokens[i] === 'poignees') {
          const v = tokens.slice(i + 1, i + 5).map(Number);
          if (v.length < 4 || !v.every(Number.isFinite)) return usage;
          last.entree = { x: v[0], y: v[1] };
          last.sortie = { x: v[2], y: v[3] };
          i += 4;
        }
        i++;
        continue;
      }
      const x = Number(tokens[i]);
      const y = Number(tokens[i + 1]);
      if (!Number.isFinite(x) || !Number.isFinite(y)) return usage;
      points.push({ x, y });
      i += 2;
    }
    return { type: 'profile', points };
  }
  if (['exporter', 'exporter stl', 'export stl', 'exporter en stl', 'telecharger stl'].includes(text)) return { type: 'exportStl' };
  if (['exporter obj', 'export obj', 'exporter en obj'].includes(text)) return { type: 'exportObj' };
  if (['exporter babiole', 'exporter design', 'fichier babiole'].includes(text)) return { type: 'exportDesign' };
  if (['importer fichier', 'importer un fichier', 'importer stl', 'importer obj', 'importer'].includes(text)) return { type: 'importFile' };
  if (['panneau exporter', 'choisir export', 'options export'].includes(text)) return { type: 'tool', tool: 'exporter', toggle: true };
  if (['afficher les formes masquees', 'afficher masquees', 'tout montrer', 'reafficher'].includes(text)) return { type: 'showAll' };
  if (text === 'fermer outil' || text === 'fermer le panneau' || text === 'fermer panneau') return { type: 'tool', tool: null };
  const tool = TOOL_WORDS[tokens[0]];
  if (!tool) return null;
  const args = tokens.slice(1).filter((t) => !FILLER.has(t) && t !== 'selon' && t !== 'sur' && t !== 'axe' && t !== 'en');
  if (args.length === 0) return { type: 'tool', tool, toggle: true };
  if (tool === 'vue') return null;
  if (tool === 'couleurs') {
    const color = findColor(args.join(' '));
    return color ? { type: 'color', color } : `Couleur inconnue : « ${args.join(' ')} »`;
  }
  if (tool === 'miroir') {
    const axis = args.find((t): t is Axis => t === 'x' || t === 'y' || t === 'z');
    return axis && args.length === 1 ? { type: 'mirror', axis } : 'Précisez l’axe du miroir : x, y ou z';
  }
  if (args.length === 1 && args[0] in ALIGN_SIDES) return { type: 'align', ...ALIGN_SIDES[args[0]] };
  const axis = args.find((t): t is Axis => t === 'x' || t === 'y' || t === 'z');
  const word = args.find((t) => t !== axis);
  const to: AlignTo | undefined =
    word === 'min' || word === 'debut' ? 'min' : word === 'max' || word === 'fin' ? 'max' : word === 'centre' || word === 'milieu' ? 'centre' : undefined;
  if (axis && to && args.length === 2) return { type: 'align', axis, to };
  return 'Alignement inconnu : par exemple « aligner gauche » ou « aligner centre x »';
}
