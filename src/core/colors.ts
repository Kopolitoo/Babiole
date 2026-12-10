/**
 * Couleurs prédéfinies, sur trois rangées comme dans Tinkercad : claires, vives, foncées.
 * Chaque couleur a un nom français, lu dans les messages et les infobulles.
 */
export interface NamedColor {
  name: string;
  hex: string;
}

const c = (name: string, hex: string): NamedColor => ({ name, hex });

export const PALETTE: readonly NamedColor[] = [
  // Claires
  c('rose saumon', '#e99a92'), c('pêche', '#f6c29b'), c('crème', '#f5e3ad'), c('vert d’eau', '#bfe0b8'),
  c('turquoise clair', '#a8e6e8'), c('bleu ciel', '#8fd0e8'), c('lavande', '#b3b8ea'), c('lilas', '#d7c0ec'),
  c('rose bonbon', '#f2b2d6'), c('sable', '#e2c29c'), c('blanc', '#f7f7f7'), c('gris clair', '#c4c8cc'),
  // Vives
  c('rouge', '#e2262f'), c('orange', '#f2861e'), c('jaune', '#f7d117'), c('vert', '#3cb44b'),
  c('turquoise', '#5ccbd0'), c('bleu', '#1e9ad6'), c('bleu roi', '#3b4fa8'), c('violet', '#8a3fa5'),
  c('magenta', '#d81b8c'), c('marron clair', '#ad7a4e'), c('gris perle', '#dfe2e5'), c('gris', '#6d7278'),
  // Foncées
  c('bordeaux', '#9b1c22'), c('orange brûlé', '#de5a1f'), c('moutarde', '#d9a520'), c('vert sapin', '#1e6b3a'),
  c('bleu canard', '#1f5d66'), c('bleu pétrole', '#1a6e9b'), c('bleu nuit', '#1d2b66'), c('prune', '#4f2a6e'),
  c('framboise', '#8f1b4f'), c('chocolat', '#5a3415'), c('argent', '#b4b9bf'), c('noir', '#2a2b2e'),
];

const plain = (text: string) =>
  text
    .toLowerCase()
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .replace(/[^a-z0-9]+/g, ' ')
    .trim();

/** Couleur d'après son nom (« bleu nuit ») ou son code (« #1d2b66 », « 1d2b66 »). */
export function findColor(text: string): string | null {
  const hex = /^#?([0-9a-f]{6})$/i.exec(text.trim());
  if (hex) return `#${hex[1].toLowerCase()}`;
  const wanted = plain(text);
  return PALETTE.find((color) => plain(color.name) === wanted)?.hex ?? null;
}

/** Nom lisible d'une couleur : celui de la palette, ou son code. */
export function colorName(hex: string): string {
  return PALETTE.find((color) => color.hex === hex.toLowerCase())?.name ?? hex.toLowerCase();
}
