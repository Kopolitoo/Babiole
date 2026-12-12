/**
 * Texte 3D, comme la forme « Texte » de Tinkercad : contours des lettres d'après les polices
 * Droid (celles de Tinkercad), en millimètres. Sans Three.js : la vue en tire les faces.
 *
 * Mise en page : une ligne, sans crénage (comme Tinkercad), lettres de 19,84 mm de haut pour
 * les capitales (1 unité de police = 0,02 mm), ligne de base en y = 0, x à partir de 0.
 */
import sans from './polices/sans.json';
import serif from './polices/serif.json';
import mono from './polices/mono.json';
import type { Point2 } from './profile';

interface Police {
  resolution: number;
  glyphes: Record<string, { ha: number; o?: string }>;
}

/** Polices proposées, dans l'ordre de la propriété « Police » (son rang). */
export const POLICES = [
  { nom: 'Sans', tinkercad: 'droid sans', data: sans as Police },
  { nom: 'Serif', tinkercad: 'droid serif', data: serif as Police },
  { nom: 'Mono', tinkercad: 'droid sans mono', data: mono as Police },
] as const;

/** Rang de la police Babiole pour une police Tinkercad (« multilanguage » et inconnues : Sans). */
export function policeOf(tinkercad: unknown): number {
  const found = POLICES.findIndex((p) => p.tinkercad === String(tinkercad ?? '').toLowerCase());
  return found < 0 ? 0 : found;
}

/** Échelle : unités de police vers millimètres (capitale de 19,84 mm, comme Tinkercad). */
export const TEXT_SCALE = 0.02;

/** Texte d'une forme Texte neuve. */
export const DEFAULT_TEXT = 'Texte';

const glyphOf = (police: Police, ch: string) => police.glyphes[ch] ?? police.glyphes['?'];

/**
 * Contours du texte (chacun fermé, sans répéter le premier point), en mm. Les courbes sont
 * découpées en `steps` segments. L'orientation sépare les pleins des trous (comme dans la police).
 */
export function textContours(text: string, police = 0, steps = 6): Point2[][] {
  const font = (POLICES[police] ?? POLICES[0]).data;
  const contours: Point2[][] = [];
  let advance = 0;
  for (const ch of [...text.replace(/[\r\n\t]+/g, ' ')]) {
    const glyph = glyphOf(font, ch);
    if (!glyph) continue;
    if (glyph.o) contours.push(...glyphContours(glyph.o, advance, steps));
    advance += glyph.ha;
  }
  return contours.map((c) => c.map((p) => ({ x: round(p.x * TEXT_SCALE), y: round(p.y * TEXT_SCALE) })));
}

/** Largeur d'avance totale du texte (mm) : sert à le centrer comme Tinkercad. */
export function textAdvance(text: string, police = 0): number {
  const font = (POLICES[police] ?? POLICES[0]).data;
  let advance = 0;
  for (const ch of [...text.replace(/[\r\n\t]+/g, ' ')]) advance += glyphOf(font, ch)?.ha ?? 0;
  return round(advance * TEXT_SCALE);
}

/** Encombrement des lettres (mm, repère du texte), ou null si le texte n'a rien de visible. */
export function textBounds(text: string, police = 0): { min: Point2; max: Point2 } | null {
  const points = textContours(text, police).flat();
  if (points.length === 0) return null;
  const xs = points.map((p) => p.x), ys = points.map((p) => p.y);
  return { min: { x: Math.min(...xs), y: Math.min(...ys) }, max: { x: Math.max(...xs), y: Math.max(...ys) } };
}

/** Taille naturelle d'un texte (longueur, largeur vue de dessus) en mm, ou null s'il est vide. */
export function textNaturalSize(text: string, police = 0): { x: number; y: number } | null {
  const box = textBounds(text, police);
  return box ? { x: round(box.max.x - box.min.x), y: round(box.max.y - box.min.y) } : null;
}

/**
 * Lecture du tracé d'un glyphe (format « typeface » de three.js) : m x y (début), l x y (ligne),
 * q x y cx cy (courbe quadratique : point d'arrivée puis point de contrôle), b x y c1x c1y c2x c2y.
 */
function glyphContours(outline: string, offset: number, steps: number): Point2[][] {
  const t = outline.split(' ');
  const contours: Point2[][] = [];
  let current: Point2[] = [];
  let last: Point2 = { x: 0, y: 0 };
  const n = (i: number) => Number(t[i]);
  for (let i = 0; i < t.length; ) {
    const op = t[i++];
    if (op === 'm') {
      if (current.length > 2) contours.push(current);
      last = { x: n(i) + offset, y: n(i + 1) };
      current = [last];
      i += 2;
    } else if (op === 'l') {
      last = { x: n(i) + offset, y: n(i + 1) };
      current.push(last);
      i += 2;
    } else if (op === 'q') {
      const end = { x: n(i) + offset, y: n(i + 1) };
      const c = { x: n(i + 2) + offset, y: n(i + 3) };
      for (let k = 1; k <= steps; k++) {
        const s = k / steps, u = 1 - s;
        current.push({ x: u * u * last.x + 2 * u * s * c.x + s * s * end.x, y: u * u * last.y + 2 * u * s * c.y + s * s * end.y });
      }
      last = end;
      i += 4;
    } else if (op === 'b') {
      const end = { x: n(i) + offset, y: n(i + 1) };
      const c1 = { x: n(i + 2) + offset, y: n(i + 3) };
      const c2 = { x: n(i + 4) + offset, y: n(i + 5) };
      for (let k = 1; k <= steps; k++) {
        const s = k / steps, u = 1 - s;
        current.push({
          x: u * u * u * last.x + 3 * u * u * s * c1.x + 3 * u * s * s * c2.x + s * s * s * end.x,
          y: u * u * u * last.y + 3 * u * u * s * c1.y + 3 * u * s * s * c2.y + s * s * s * end.y,
        });
      }
      last = end;
      i += 6;
    } else if (op === 'z') {
      continue;
    } else break;
  }
  if (current.length > 2) contours.push(current);
  // Le dernier point répète souvent le premier : on le retire.
  return contours.map((c) => {
    const a = c[0], b = c[c.length - 1];
    return Math.abs(a.x - b.x) < 1e-9 && Math.abs(a.y - b.y) < 1e-9 ? c.slice(0, -1) : c;
  });
}

function round(value: number): number {
  return Math.round(value * 10000) / 10000;
}
