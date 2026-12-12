import { cloneShape, type SceneDocument, type Shape, type ShapeInit, type ShapeKind, type Vec3 } from './document';
import type { Command } from './history';
import { SHAPES, shapeSpec } from './shapes';
import { bakeInto, boundsOf, shapeMatrix } from './transform';

export const KIND_NAMES = {
  ...Object.fromEntries(SHAPES.map((s) => [s.kind, s.name])),
  maillage: 'objet importé',
  groupe: 'groupe',
} as Record<ShapeKind, string>;

export function defaultShape(kind: ShapeKind, size: Vec3, position: Vec3 = { x: 0, y: 0, z: 0 }): ShapeInit {
  return { kind, size, position, color: shapeSpec(kind).color, hole: false };
}

export class AddShape implements Command {
  readonly label: string;
  private id: number | null = null;

  constructor(private readonly init: ShapeInit) {
    this.label = `Ajout : ${KIND_NAMES[init.kind]}`;
  }

  /** Numéro de la forme créée, connu après le premier apply. */
  get shapeId(): number {
    if (this.id === null) throw new Error("La commande n'a pas encore été exécutée");
    return this.id;
  }

  apply(doc: SceneDocument): void {
    // Au « rétablir », on garde le même numéro pour ne pas dérouter l'utilisateur.
    this.id ??= doc.allocateId();
    doc.insert({ ...this.init, id: this.id });
  }

  revert(doc: SceneDocument): void {
    doc.remove(this.shapeId);
  }
}

export class RemoveShapes implements Command {
  readonly label: string;
  private removed: Shape[] = [];

  constructor(private readonly ids: readonly number[]) {
    this.label = ids.length === 1 ? `Suppression de la forme ${ids[0]}` : `Suppression de ${ids.length} formes`;
  }

  apply(doc: SceneDocument): void {
    this.removed = this.ids.map((id) => doc.remove(id));
  }

  revert(doc: SceneDocument): void {
    for (const shape of this.removed) doc.insert(shape);
  }
}

export class MoveShapes implements Command {
  readonly label: string;

  constructor(
    private readonly ids: readonly number[],
    private readonly delta: Vec3,
  ) {
    this.label = `Déplacement de ${ids.length === 1 ? `la forme ${ids[0]}` : `${ids.length} formes`}`;
  }

  apply(doc: SceneDocument): void {
    this.shift(doc, 1);
  }

  revert(doc: SceneDocument): void {
    this.shift(doc, -1);
  }

  private shift(doc: SceneDocument, sign: 1 | -1): void {
    for (const id of this.ids) {
      const shape = doc.get(id);
      if (!shape) continue;
      const p = shape.position;
      doc.update(id, {
        position: {
          x: round(p.x + sign * this.delta.x),
          y: round(p.y + sign * this.delta.y),
          z: round(p.z + sign * this.delta.z),
        },
      });
    }
  }
}

/** Change des propriétés de plusieurs formes ; garde l'état d'avant pour « annuler ». */
export class UpdateShapes implements Command {
  private before: Shape[] = [];

  constructor(
    readonly label: string,
    private readonly patches: readonly { id: number; patch: Partial<ShapeInit> }[],
  ) {}

  apply(doc: SceneDocument): void {
    this.before = this.patches.map(({ id }) => doc.get(id)).filter((s): s is Shape => s !== undefined);
    for (const { id, patch } of this.patches) if (doc.has(id)) doc.update(id, patch);
  }

  revert(doc: SceneDocument): void {
    for (const shape of this.before) {
      const { id, ...init } = shape;
      // Un champ absent avant (rotation, miroir…) est écrit quand même, pour l'effacer.
      const patch = this.patches.find((p) => p.id === id)?.patch ?? {};
      const cleared = Object.fromEntries(Object.keys(patch).map((key) => [key, undefined]));
      doc.update(id, { ...cleared, ...init, rotation: shape.rotation });
    }
  }
}

/** Copie des formes à côté des originales ; les copies gardent leurs numéros au « rétablir ». */
export class DuplicateShapes implements Command {
  readonly label: string;
  private ids: number[] | null = null;

  constructor(
    private readonly originals: readonly Shape[],
    private readonly offset: Vec3,
    label?: string,
  ) {
    this.label = label ?? (originals.length === 1 ? `Copie de la forme ${originals[0].id}` : `Copie de ${originals.length} formes`);
  }

  get copyIds(): number[] {
    if (!this.ids) throw new Error("La commande n'a pas encore été exécutée");
    return this.ids;
  }

  apply(doc: SceneDocument): void {
    this.ids ??= this.originals.map(() => doc.allocateId());
    this.originals.forEach((shape, i) => {
      const p = shape.position;
      doc.insert({
        ...shape,
        id: this.copyIds[i],
        position: { x: round(p.x + this.offset.x), y: round(p.y + this.offset.y), z: round(p.z + this.offset.z) },
      });
    });
  }

  revert(doc: SceneDocument): void {
    for (const id of this.copyIds) doc.remove(id);
  }
}

/** Remplace toute la scène (ouvrir un design, nouveau design) ; « annuler » rend l'ancienne. */
export class ReplaceScene implements Command {
  private before: Shape[] = [];

  /**
   * @param switched appelé après chaque changement (true : nouvelle scène, false : ancienne),
   *   pour que le design ouvert (nom, enregistrement) suive « annuler » et « rétablir ».
   */
  constructor(
    readonly label: string,
    private readonly shapes: readonly Shape[],
    private readonly switched?: (applied: boolean) => void,
  ) {}

  apply(doc: SceneDocument): void {
    this.before = doc.all();
    for (const shape of this.before) doc.remove(shape.id);
    for (const shape of this.shapes) doc.insert(shape);
    this.switched?.(true);
  }

  revert(doc: SceneDocument): void {
    for (const shape of doc.all()) doc.remove(shape.id);
    for (const shape of this.before) doc.insert(shape);
    this.switched?.(false);
  }
}

/** Évite les 9.999999 dus aux flottants : précision au millième de millimètre. */
function round(value: number): number {
  return Math.round(value * 1000) / 1000;
}

/**
 * Regroupe des formes en une seule : elles quittent la scène et deviennent les enfants
 * du groupe, dans leur position actuelle (le cadre du groupe est leur encombrement).
 */
export class GroupShapes implements Command {
  readonly label: string;
  private originals: Shape[] = [];

  constructor(
    private readonly ids: readonly number[],
    private readonly groupId: number,
    /** Ordre de sélection : le groupe prend la couleur du premier solide sélectionné. */
    private readonly order: readonly number[] = ids,
    /** Regroupement en lot : sans fusion, chaque forme garde sa couleur. */
    private readonly lot = false,
  ) {
    this.label = lot ? `Regroupement en lot de ${ids.length} formes` : `Regroupement de ${ids.length} formes`;
  }

  apply(doc: SceneDocument): void {
    this.originals = this.ids.map((id) => doc.get(id)).filter((s): s is Shape => s !== undefined);
    for (const shape of this.originals) doc.remove(shape.id);
    const cadre = boundsOf(this.originals);
    const solids = this.originals.filter((s) => !s.hole);
    doc.insert({
      id: this.groupId,
      kind: 'groupe',
      size: { ...cadre.size },
      position: { ...cadre.position },
      color: (this.order.map((id) => solids.find((s) => s.id === id)).find((s) => s) ?? solids[0] ?? this.originals[0]).color,
      // Un groupe fait seulement de perçages reste un perçage.
      hole: solids.length === 0,
      enfants: this.originals.map(cloneShape),
      cadre,
      // Comme Tinkercad : couleur de la première forme ; multicolore seulement si on l'active.
      // Un lot garde les couleurs de chaque forme.
      multicolore: this.lot,
      ...(this.lot ? { lot: true } : {}),
    });
  }

  revert(doc: SceneDocument): void {
    doc.remove(this.groupId);
    for (const shape of this.originals) doc.insert(shape);
  }
}

/** Défait des groupes : leurs enfants reviennent dans la scène, à la place et à la taille du groupe. */
export class UngroupShapes implements Command {
  readonly label: string;
  private groups: Shape[] = [];
  private added: number[] = [];

  constructor(
    private readonly ids: readonly number[],
    private readonly allocate: () => number,
  ) {
    this.label = ids.length === 1 ? `Dissociation du groupe ${ids[0]}` : `Dissociation de ${ids.length} groupes`;
  }

  /** Numéros des formes sorties des groupes (après apply). */
  get created(): readonly number[] {
    return this.added;
  }

  apply(doc: SceneDocument): void {
    this.groups = this.ids.map((id) => doc.get(id)).filter((s): s is Shape => s?.kind === 'groupe');
    const firstRun = this.added.length === 0;
    let n = 0;
    for (const group of this.groups) {
      doc.remove(group.id);
      const matrix = shapeMatrix(group);
      for (const child of group.enfants ?? []) {
        const baked = bakeInto(matrix, child);
        // Un groupe perçage rend ses formes perçages. Comme dans Tinkercad, chaque forme garde sa
        // propre couleur (colorer un groupe colore aussi ses formes : voir Editor.setColor).
        if (group.hole) baked.hole = true;
        // Mêmes numéros à « rétablir » qu'à la première fois.
        const id = firstRun ? this.allocate() : this.added[n];
        if (firstRun) this.added.push(id);
        n++;
        doc.insert({ ...baked, id });
      }
    }
  }

  revert(doc: SceneDocument): void {
    for (const id of this.added) if (doc.has(id)) doc.remove(id);
    for (const group of this.groups) doc.insert(group);
  }
}
