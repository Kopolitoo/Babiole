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

export interface Rgb {
  r: number;
  g: number;
  b: number;
}

/** Teinte (0–360), saturation et luminosité (0–100), comme le mode HSB de Tinkercad. */
export interface Hsb {
  h: number;
  s: number;
  b: number;
}

export function hexToRgb(hex: string): Rgb {
  const n = Number.parseInt(hex.replace('#', ''), 16) || 0;
  return { r: (n >> 16) & 255, g: (n >> 8) & 255, b: n & 255 };
}

export function rgbToHex({ r, g, b }: Rgb): string {
  const part = (v: number) => Math.max(0, Math.min(255, Math.round(v))).toString(16).padStart(2, '0');
  return `#${part(r)}${part(g)}${part(b)}`;
}

export function rgbToHsb({ r, g, b }: Rgb): Hsb {
  const [rr, gg, bb] = [r / 255, g / 255, b / 255];
  const max = Math.max(rr, gg, bb);
  const min = Math.min(rr, gg, bb);
  const d = max - min;
  let h = 0;
  if (d > 0) {
    if (max === rr) h = ((gg - bb) / d) % 6;
    else if (max === gg) h = (bb - rr) / d + 2;
    else h = (rr - gg) / d + 4;
    h *= 60;
    if (h < 0) h += 360;
  }
  return { h: Math.round(h), s: Math.round(max === 0 ? 0 : (d / max) * 100), b: Math.round(max * 100) };
}

export function hsbToRgb({ h, s, b }: Hsb): Rgb {
  const v = b / 100;
  const c = v * (s / 100);
  const x = c * (1 - Math.abs(((h / 60) % 2) - 1));
  const m = v - c;
  const [r, g, bl] = h < 60 ? [c, x, 0] : h < 120 ? [x, c, 0] : h < 180 ? [0, c, x] : h < 240 ? [0, x, c] : h < 300 ? [x, 0, c] : [c, 0, x];
  return { r: Math.round((r + m) * 255), g: Math.round((g + m) * 255), b: Math.round((bl + m) * 255) };
}
