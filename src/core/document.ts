/**
 * Modèle de la scène : des données pures, sans Three.js.
 * Unités en millimètres. Axe Z vers le haut, comme dans Tinkercad.
 */

import type { Point2 } from './profile';
import { withStandardSize } from './shapeParams';

export type ShapeKind =
  | 'boite'
  | 'cylindre'
  | 'sphere'
  | 'cone'
  | 'pyramide'
  | 'toit'
  | 'demisphere'
  /** Propre à Babiole : arêtes verticales et bords haut / bas arrondis séparément. */
  | 'boitearrondie'
  /** Générateurs propres à Babiole : roue dentée et tige filetée. */
  | 'engrenage'
  | 'filetage'
  /** Profil dessiné point par point (vu de dessus), extrudé sur la hauteur. */
  | 'extrusion'
  | 'pivot'
  /**
   * Générateurs repris de Tinkercad (anciens « shape generators » de la bibliothèque) :
   * engrenage à dents rondes (pas, dents, jeu, alésage) et tige filetée libre (pas, profondeur).
   */
  | 'engrenagetc'
  | 'filetagetc'
  /** Tube cintré : entrée droite, coude, sortie droite (voir `tubeCintre.ts`). */
  | 'tubecintre'
  /** Tube conique : diamètres de base et du haut, paroi. */
  | 'tubeconique'
  /** Hélice : esquisse (la section, voir `profil`) balayée le long d'une hélice (`helix.ts`). */
  | 'helice'
  /** Engrenage conique (« cone metric gear » de Tinkercad) : dents réduites vers le haut. */
  | 'engrenageconique'
  /** Engrenage couronne (« ProGear » de Tinkercad) : dents trapézoïdales, évasées et hélicoïdales. */
  | 'engrenagecouronne'
  /** Banane (« New banana » de Tinkercad) : ellipsoïde courbé. */
  | 'banane'
  /** Texte en relief (polices Droid, comme Tinkercad), voir `texte`. */
  | 'texte'
  | 'demicylindre'
  | 'tore'
  | 'tube'
  | 'coin'
  | 'paraboloide'
  | 'prisme'
  /** Objet importé (copié depuis un design Tinkercad) : un maillage, voir `maillage`. */
  | 'maillage'
  /** Groupe : union des formes solides moins les perçages, voir `enfants`. */
  | 'groupe';

export interface Vec3 {
  x: number;
  y: number;
  z: number;
}

export interface Shape {
  /** Numéro affiché à l'écran, utilisé pour sélectionner à la voix. Jamais réutilisé. */
  id: number;
  kind: ShapeKind;
  /** Encombrement : longueur (x), largeur (y), hauteur (z), comme dans l'inspecteur de Tinkercad. */
  size: Vec3;
  /** Centre de la face du bas. z = 0 signifie posé sur le plan de travail. */
  position: Vec3;
  color: string;
  /** Un trou sera soustrait des autres formes lors du groupement (étape 3). */
  hole: boolean;
  /**
   * Pour un objet importé : triangles (x, y, z en Float32, base64) ramenés dans une boîte
   * de 1 × 1 × 1 centrée ; la taille de la forme les met à l'échelle.
   */
  maillage?: string;
  /** Nom d'origine d'un objet importé (étiquette Tinkercad). */
  nom?: string;
  /**
   * Orientation en degrés autour de x, y, z (ordre « XYZ » de Three.js), autour du centre de
   * la forme ; position et taille restent celles de la forme avant rotation. Absent = droite.
   */
  rotation?: Vec3;
  /**
   * Groupe : formes regroupées, telles qu'elles étaient dans la scène au moment du
   * regroupement (leurs numéros ne servent plus). `cadre` est leur encombrement d'alors :
   * la taille, la position et la rotation du groupe le déforment et le déplacent.
   */
  enfants?: Shape[];
  cadre?: { position: Vec3; size: Vec3 };
  /** Groupe : chaque forme garde sa couleur (sinon tout prend la couleur du groupe). */
  multicolore?: boolean;
  /**
   * Groupe « en lot » (Ctrl+B, comme Tinkercad) : les formes bougent ensemble mais ne sont pas
   * fusionnées ; chacune garde sa couleur et les perçages du lot ne creusent rien.
   */
  lot?: boolean;
  /** Forme vue à travers (« Transparent » de Tinkercad) ; sans effet sur l'impression. */
  transparent?: boolean;
  /**
   * Retournée en miroir : l'axe x propre de la forme est inversé (avant rotation).
   * Ainsi même une forme non symétrique (coin, maillage) peut être mise en miroir.
   */
  miroir?: boolean;
  /** Verrouillée (Ctrl+L) : ni déplacée, ni modifiée, ni supprimée tant qu'elle l'est. */
  verrouille?: boolean;
  /** Masquée (Ctrl+H) : invisible et hors sélection, jusqu'à « afficher tout » (Ctrl+Maj+H). */
  masque?: boolean;
  /**
   * Propriétés de la forme (voir shapeParams.ts) : rayon et étapes d'une boîte, côtés,
   * biseau et segments d'un cylindre… Absentes = forme habituelle.
   */
  /** Extrusion : contour en mm (vu de dessus) ; pivot : profil vu de côté (axe en x = 0) ; hélice : section (x = 0 sur le rayon). Absent = profil de départ. */
  profil?: Point2[];
  /** Texte : les lettres écrites (absent = « Texte »). La taille étire le texte écrit. */
  texte?: string;
  parametres?: Partial<Record<'rayon' | 'etapes' | 'cotes' | 'biseau' | 'segments' | 'sommet' | 'epaisseur' | 'plat' | 'bords' | 'dents' | 'alesage' | 'module' | 'taille' | 'jeu' | 'qualite' | 'echellehaut' | 'echellebas' | 'torsion' | 'debut' | 'balayage' | 'bas' | 'police' | 'pas' | 'profondeur' | 'courbure' | 'angle' | 'entree' | 'sortie' | 'exterieur' | 'interieur' | 'tours' | 'rayonbas' | 'rayonhaut' | 'esquisse' | 'pointe' | 'pression' | 'largeurbase' | 'hauteurbase' | 'largeurcorps' | 'hauteurcorps' | 'largeursommet' | 'largeurespace' | 'evasement' | 'helicoidal' | 'hauteur', number>>;
}

export type ShapeInit = Omit<Shape, 'id'>;

type Listener = () => void;

export class SceneDocument {
  private shapes = new Map<number, Shape>();
  private nextId = 1;
  private listeners = new Set<Listener>();

  /** Réserve le prochain numéro. */
  allocateId(): number {
    return this.nextId++;
  }

  /** Ajoute une forme dont le numéro a déjà été réservé (ou est restauré par « annuler »). */
  insert(shape: Shape): void {
    if (this.shapes.has(shape.id)) throw new Error(`La forme ${shape.id} existe déjà`);
    this.shapes.set(shape.id, cloneShape(withStandardSize(shape)));
    this.nextId = Math.max(this.nextId, shape.id + 1);
    this.emit();
  }

  remove(id: number): Shape {
    const shape = this.shapes.get(id);
    if (!shape) throw new Error(`Pas de forme numéro ${id}`);
    this.shapes.delete(id);
    this.emit();
    return shape;
  }

  update(id: number, patch: Partial<ShapeInit>): void {
    const shape = this.shapes.get(id);
    if (!shape) throw new Error(`Pas de forme numéro ${id}`);
    this.shapes.set(id, cloneShape(withStandardSize({ ...shape, ...patch, id })));
    this.emit();
  }

  get(id: number): Shape | undefined {
    const shape = this.shapes.get(id);
    return shape && cloneShape(shape);
  }

  has(id: number): boolean {
    return this.shapes.has(id);
  }

  all(): Shape[] {
    return [...this.shapes.values()].map(cloneShape);
  }

  onChange(listener: Listener): () => void {
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  }

  private emit(): void {
    for (const listener of this.listeners) listener();
  }
}

export function cloneShape(shape: Shape): Shape {
  const copy: Shape = { ...shape, size: { ...shape.size }, position: { ...shape.position } };
  if (shape.rotation) copy.rotation = { ...shape.rotation };
  if (shape.profil) copy.profil = shape.profil.map((p) => ({ ...p }));
  if (shape.enfants) copy.enfants = shape.enfants.map(cloneShape);
  if (shape.cadre) copy.cadre = { position: { ...shape.cadre.position }, size: { ...shape.cadre.size } };
  return copy;
}
