/** Boutons des panneaux Aligner et Miroir, avec leur touche quand le panneau est ouvert. */

/** Les neuf poignées d'alignement de Tinkercad, avec leur touche (1 à 9) quand le panneau est ouvert. */
export const ALIGN_BUTTONS: { key: string; text: string; phrase: string }[] = [
  { key: '1', text: 'Gauche', phrase: 'aligner gauche' },
  { key: '2', text: 'Centre X', phrase: 'aligner centre x' },
  { key: '3', text: 'Droite', phrase: 'aligner droite' },
  { key: '4', text: 'Avant', phrase: 'aligner avant' },
  { key: '5', text: 'Centre Y', phrase: 'aligner centre y' },
  { key: '6', text: 'Arrière', phrase: 'aligner arrière' },
  { key: '7', text: 'Bas', phrase: 'aligner bas' },
  { key: '8', text: 'Milieu Z', phrase: 'aligner centre z' },
  { key: '9', text: 'Haut', phrase: 'aligner haut' },
];

/** Panneau Aligner : répartir à espaces égaux (trois formes ou plus), touches X, Y, Z. */
export const DISTRIBUTE_BUTTONS: { key: string; text: string; phrase: string }[] = [
  { key: 'X', text: 'Répartir gauche → droite', phrase: 'répartir x' },
  { key: 'Y', text: 'Répartir avant → arrière', phrase: 'répartir y' },
  { key: 'Z', text: 'Répartir bas → haut', phrase: 'répartir z' },
];

export const MIRROR_BUTTONS: { key: string; text: string; phrase: string }[] = [
  { key: 'X', text: 'Gauche ↔ droite (X)', phrase: 'miroir x' },
  { key: 'Y', text: 'Avant ↔ arrière (Y)', phrase: 'miroir y' },
  { key: 'Z', text: 'Haut ↕ bas (Z)', phrase: 'miroir z' },
];

/** Une case du pavé numérique → direction horizontale (x : gauche / droite, y : avant / arrière). */
const PAD: { digit: string; x: number; y: number; name: string }[] = [
  { digit: '7', x: -1, y: 1, name: 'Arrière gauche' },
  { digit: '8', x: 0, y: 1, name: 'Arrière' },
  { digit: '9', x: 1, y: 1, name: 'Arrière droite' },
  { digit: '4', x: -1, y: 0, name: 'Gauche' },
  { digit: '5', x: 0, y: 0, name: '' },
  { digit: '6', x: 1, y: 0, name: 'Droite' },
  { digit: '1', x: -1, y: -1, name: 'Avant gauche' },
  { digit: '2', x: 0, y: -1, name: 'Avant' },
  { digit: '3', x: 1, y: -1, name: 'Avant droite' },
];

export interface ViewButton {
  /** Touche (chiffre, disposé comme le pavé numérique) et modificateur du niveau. */
  key: string;
  shift?: boolean;
  alt?: boolean;
  label: string;
  text: string;
  phrase: string;
}

/**
 * Le « cube de vue » de Tinkercad, en trois grilles de 3 × 3 : en plongée (Maj + chiffre),
 * à hauteur (chiffre seul) et par en dessous (Alt + chiffre). Le centre : dessus, accueil, dessous.
 */
export const VIEW_LEVELS: { title: string; buttons: ViewButton[] }[] = [
  { title: 'En plongée', z: 1, prefix: 'Maj+', mod: { shift: true } },
  { title: 'À hauteur', z: 0, prefix: '', mod: { shift: false } },
  { title: 'Par en dessous', z: -1, prefix: 'Alt+', mod: { alt: true } },
].map((level) => ({
  title: level.title,
  buttons: PAD.map((cell) => {
    const centre = cell.x === 0 && cell.y === 0;
    const text = centre ? (level.z > 0 ? 'Dessus' : level.z < 0 ? 'Dessous' : 'Accueil') : cell.name;
    const phrase = centre && level.z === 0 ? 'vue iso' : `vue direction ${cell.x} ${cell.y} ${level.z}`;
    return { key: cell.digit, ...level.mod, label: `${level.prefix}${cell.digit}`, text, phrase };
  }),
}));

/** Boutons du panneau Exporter, avec leur touche (panneau ouvert). */
export const EXPORT_BUTTONS = [
  { key: 'S', text: 'STL (impression 3D)', phrase: 'exporter stl' },
  { key: 'O', text: 'OBJ', phrase: 'exporter obj' },
  { key: 'B', text: 'Design Babiole (.babiole)', phrase: 'exporter babiole' },
] as const;

/** Canaux de l'onglet Personnalisé des couleurs, selon le mode. */
export const COLOR_CHANNELS = {
  rgb: [
    { channel: 'rouge', text: 'Rouge', max: 255 },
    { channel: 'vert', text: 'Vert', max: 255 },
    { channel: 'bleu', text: 'Bleu', max: 255 },
  ],
  hsb: [
    { channel: 'teinte', text: 'Teinte', max: 360 },
    { channel: 'saturation', text: 'Saturation', max: 100 },
    { channel: 'luminosite', text: 'Luminosité', max: 100 },
  ],
} as const;

export type ColorMode = keyof typeof COLOR_CHANNELS;

/**
 * Boutons − / + de chaque canal, disposés comme le pavé numérique : 7, 8, 9 augmentent
 * les canaux 1, 2, 3 et 4, 5, 6 les diminuent ; avec Maj, de 10 au lieu de 1.
 */
export const COLOR_STEPS: { delta: number; shift: boolean; keyOf: (index: number) => string; text: string }[] = [
  { delta: -10, shift: true, keyOf: (i) => String(4 + i), text: '−10' },
  { delta: -1, shift: false, keyOf: (i) => String(4 + i), text: '−1' },
  { delta: 1, shift: false, keyOf: (i) => String(7 + i), text: '+1' },
  { delta: 10, shift: true, keyOf: (i) => String(7 + i), text: '+10' },
];

export function colorStepPhrase(channel: string, delta: number): string {
  return `couleur ${channel} ${delta < 0 ? 'moins' : 'plus'} ${Math.abs(delta)}`;
}

export function paramStepPhrase(key: string, delta: number): string {
  return `propriété ${key} ${delta < 0 ? 'moins' : 'plus'} ${Math.abs(delta)}`;
}
