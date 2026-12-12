import * as THREE from 'three';
import type { Editor, Feedback } from '../core/editor';
import type { Shape } from '../core/document';
import type { SketchOp } from '../core/parser';
import { cleanPoint, defaultProfile, normalizeSketch, pointHandles, profileBounds, sampleProfile, sketchProblem, type Point2, type ProfileKind, type Vec2 } from '../core/profile';
import { paramValue, withStandardSize } from '../core/shapeParams';
import { geometryOf } from '../view/shapeGeometry';
import type { Actions } from './actions';
import { phraseButton } from './buttons';

const SVG = 'http://www.w3.org/2000/svg';
/** Pas de la grille d'aimantation (G passe au suivant). */
const STEPS = [0.5, 1, 2, 5, 10];
/** Distance (en pixels) sous laquelle un clic vise un point existant. */
const HIT_PX = 16;

type Mode = 'plume' | 'modifier';
type HandleSide = 'entree' | 'sortie';

/**
 * Éditeur d'esquisse plein écran, comme celui de Tinkercad mais sans glisser : grille
 * aimantée, mode Plume (chaque clic ajoute un point) et mode Modifier (un clic choisit un
 * point, le clic suivant le déplace), points anguleux ou lissés, aperçu 3D à droite.
 * « Terminer » envoie la phrase « profil … » : le changement est annulable dans l'éditeur 3D.
 */
export class SketchEditor {
  private readonly root = document.createElement('section');
  private readonly svg = document.createElementNS(SVG, 'svg');
  private readonly status = document.createElement('p');
  private readonly gridButton: HTMLButtonElement;
  private readonly modeButtons: Record<Mode, HTMLButtonElement>;
  private readonly preview = document.createElement('div');
  private readonly info = document.createElement('p');
  private readonly title = document.createElement('h2');
  private shape: Shape | null = null;
  private points: Point2[] = [];
  private selected: number | null = null;
  /** Poignée choisie du point choisi (point lissé), sinon null : le clic suivant la déplace. */
  private handle: HandleSide | null = null;
  private mode: Mode = 'modifier';
  private past: Point2[][] = [];
  private future: Point2[][] = [];
  private stepIndex = 1;
  /** Pixels par millimètre et centre de la vue (mm). */
  private scale = 10;
  private center = { x: 0, y: 0 };
  private pointer: Point2 | null = null;
  private renderer: THREE.WebGLRenderer | null = null;
  private scene3d: THREE.Scene | null = null;
  private camera3d: THREE.PerspectiveCamera | null = null;
  private mesh3d: THREE.Mesh | null = null;

  constructor(
    private readonly editor: Editor,
    private readonly actions: Actions,
  ) {
    this.root.className = 'sketch-editor';
    this.root.hidden = true;
    this.root.setAttribute('role', 'dialog');
    this.root.setAttribute('aria-label', 'Esquisse');
    const b = (text: string, icon: Parameters<typeof phraseButton>[1]['icon'], op: SketchOp, className = 'tool') =>
      phraseButton(actions, { text, icon, phrase: `esquisse ${op}`, className });

    const top = document.createElement('header');
    top.className = 'sketch-top';
    const finish = b('Terminer l’esquisse', 'final', 'terminer', 'tool primary');
    top.append(
      b('Annuler', 'undo', 'annuler'),
      b('Rétablir', 'redo', 'retablir'),
      b('Supprimer le point', 'trash', 'supprimer'),
      b('Tout effacer', 'close', 'effacer'),
      this.title,
      b('Abandonner', 'close', 'abandonner'),
      finish,
    );

    const left = document.createElement('nav');
    left.className = 'sketch-tools';
    this.modeButtons = { plume: b('Plume', 'edit', 'plume'), modifier: b('Modifier', 'selectAll', 'modifier') };
    left.append(
      b('Accueil', 'home', 'accueil'),
      b('Zoom +', 'zoomIn', 'zoomplus'),
      b('Zoom −', 'zoomOut', 'zoommoins'),
      b('Cadrer', 'frame', 'cadrer'),
      separator(),
      this.modeButtons.plume,
      this.modeButtons.modifier,
      separator(),
      b('Anguleux', 'pieces', 'anguleux'),
      b('Lissé', 'final', 'lisse'),
      b('Déconnecter', 'ungroup', 'deconnecter'),
      b('Insérer', 'plus', 'inserer'),
      b('Retirer le dernier', 'minus', 'retirer'),
      b('Point préc.', 'previous', 'precedent'),
      b('Point suiv.', 'next', 'suivant'),
    );

    this.svg.classList.add('sketch-canvas');
    this.svg.addEventListener('pointermove', (event) => {
      this.pointer = this.snap(this.toMm(event));
      this.draw();
    });
    this.svg.addEventListener('pointerleave', () => {
      this.pointer = null;
      this.draw();
    });
    this.svg.addEventListener('click', (event) => this.actions.notify(this.click(event)));
    this.svg.addEventListener('wheel', (event) => {
      event.preventDefault();
      this.zoom(event.deltaY < 0 ? 1.25 : 0.8);
    }, { passive: false });

    const side = document.createElement('aside');
    side.className = 'sketch-side';
    this.preview.className = 'sketch-preview';
    this.info.className = 'sketch-info';
    this.gridButton = b('', 'grid', 'grille', 'tool sketch-grid');
    side.append(this.preview, this.info, this.gridButton);

    this.status.className = 'sketch-status';
    const body = document.createElement('div');
    body.className = 'sketch-body';
    body.append(left, this.svg, side);
    this.root.append(top, body, this.status);
    document.body.append(this.root);
    new ResizeObserver(() => this.draw()).observe(this.svg);
  }

  get open(): boolean {
    return !this.root.hidden;
  }

  run(op: SketchOp, shape: Shape | null): Feedback {
    if (op === 'ouvrir') return this.show(shape!);
    if (!this.open) return { ok: false, message: 'L’esquisse n’est pas ouverte : sélectionnez une extrusion ou un pivot puis K' };
    switch (op) {
      case 'terminer':
        return this.finish();
      case 'abandonner':
        this.close();
        return { ok: true, message: 'Esquisse abandonnée, rien n’a changé' };
      case 'plume':
      case 'modifier':
        this.mode = op;
        this.draw();
        return {
          ok: true,
          message: op === 'plume' ? 'Plume : chaque clic ajoute un point ; cliquez le premier point pour fermer' : 'Modifier : cliquez un point pour le choisir, puis cliquez où le mettre (ou flèches)',
        };
      case 'anguleux':
      case 'lisse':
        return this.setSmooth(op === 'lisse');
      case 'deconnecter':
        return this.disconnect();
      case 'inserer':
        return this.insert();
      case 'supprimer':
        return this.removeSelected();
      case 'retirer':
        if (this.points.length === 0) return { ok: false, message: 'Aucun point à retirer' };
        this.change(() => this.points.pop());
        this.selected = this.points.length ? this.points.length - 1 : null;
        this.draw();
        return { ok: true, message: `Dernier point retiré (${this.points.length} restants)` };
      case 'effacer':
        this.change(() => (this.points = []));
        this.selected = null;
        this.mode = 'plume';
        this.draw();
        return { ok: true, message: 'Esquisse vide : Plume, cliquez pour poser les points' };
      case 'annuler':
      case 'retablir':
        return this.history(op === 'annuler');
      case 'zoomplus':
      case 'zoommoins':
        this.zoom(op === 'zoomplus' ? 1.25 : 0.8);
        return { ok: true, message: `Zoom : ${Math.round(this.scale * 10) / 10} pixels par mm` };
      case 'accueil':
        this.center = { x: 0, y: 0 };
        this.scale = 10;
        this.draw();
        return { ok: true, message: 'Vue d’origine' };
      case 'cadrer':
        this.fit();
        return { ok: true, message: 'Esquisse cadrée' };
      case 'grille':
        this.stepIndex = (this.stepIndex + 1) % STEPS.length;
        this.draw();
        return { ok: true, message: `Grille d’aimantation : ${mm(STEPS[this.stepIndex])}` };
      case 'gauche':
      case 'droite':
      case 'haut':
      case 'bas':
        return this.nudge(op);
      case 'suivant':
      case 'precedent': {
        if (this.points.length === 0) return { ok: false, message: 'Aucun point' };
        const n = this.points.length;
        const from = this.selected ?? (op === 'suivant' ? -1 : 0);
        this.selected = (from + (op === 'suivant' ? 1 : -1) + n) % n;
        this.draw();
        return { ok: true, message: `Point ${this.selected + 1} choisi` };
      }
    }
    return { ok: false, message: 'Opération inconnue' };
  }

  private show(shape: Shape): Feedback {
    this.shape = shape;
    this.points = this.startPoints().map((p) => ({ ...p }));
    this.title.textContent = this.kind === 'pivot' ? 'Esquisse du pivot (profil à droite de l’axe vert)'
      : this.kind === 'helice' ? 'Section de l’hélice (axe vert : rayon de l’hélice, extérieur à droite)' : 'Esquisse de l’extrusion';
    this.selected = null;
    this.mode = 'modifier';
    this.past = [];
    this.future = [];
    this.root.hidden = false;
    document.body.classList.add('sketching');
    this.fit();
    return { ok: true, message: 'Esquisse : P plume, A modifier, 1 anguleux, 2 lissé ; Échap ou Entrée pour terminer' };
  }

  private get kind(): ProfileKind {
    return this.shape?.kind === 'pivot' ? 'pivot' : this.shape?.kind === 'helice' ? 'helice' : 'extrusion';
  }

  /**
   * Points montrés à l'ouverture. Hélice : la section à sa vraie taille (mise à l'échelle du
   * diamètre de l'esquisse, comme dans la forme).
   */
  private startPoints(): Point2[] {
    const points = (this.shape?.profil ?? defaultProfile(this.kind)).map((p) => ({ ...p }));
    if (this.kind !== 'helice' || !this.shape) return points;
    const { min, max } = profileBounds(sampleProfile(points, paramValue(this.shape, 'qualite')));
    const s = paramValue(this.shape, 'esquisse') / Math.max(1e-6, max.x - min.x);
    if (Math.abs(s - 1) < 1e-6) return points;
    const r = (v: number) => Math.round(v * s * 1000) / 1000 + 0;
    const scale = (v?: Vec2) => (v ? { x: r(v.x), y: r(v.y) } : undefined);
    return points.map((p) => cleanPoint({ ...p, x: r(p.x), y: r(p.y), entree: scale(p.entree), sortie: scale(p.sortie) }));
  }

  private close(): void {
    this.root.hidden = true;
    document.body.classList.remove('sketching');
    this.shape = null;
  }

  private finish(): Feedback {
    const before = this.startPoints();
    if (JSON.stringify(before.map(cleanPoint)) === JSON.stringify(this.points.map(cleanPoint))) {
      this.close();
      return { ok: true, message: 'Esquisse fermée, rien n’a changé' };
    }
    const text = this.points
      .map((p) => {
        let t = `${num(p.x)} ${num(p.y)}`;
        if (!p.lisse) return t;
        t += p.libre ? ' libre' : ' lisse';
        if (p.entree && p.sortie) t += ` poignees ${num(p.entree.x)} ${num(p.entree.y)} ${num(p.sortie.x)} ${num(p.sortie.y)}`;
        return t;
      })
      .join(' ');
    const result = this.editor.runText(`profil ${text}`);
    if (result.ok) this.close();
    return result.ok ? { ok: true, message: `${result.message} · Ctrl+Z pour revenir en arrière` } : result;
  }

  // --- Points ---

  private click(event: MouseEvent): Feedback {
    const at = this.snap(this.toMm(event));
    const handleHit = this.hitHandle(event);
    if (handleHit) {
      this.handle = handleHit;
      this.draw();
      return { ok: true, message: `Poignée ${handleHit === 'entree' ? 'd’entrée' : 'de sortie'} du point ${this.selected! + 1} choisie : cliquez où la mettre, ou flèches` };
    }
    if (this.handle !== null && this.selected !== null && this.mode === 'modifier') {
      const p = this.points[this.selected];
      return this.moveHandle({ x: at.x - p.x, y: at.y - p.y });
    }
    const hit = this.hit(event);
    this.handle = null;
    if (this.mode === 'plume') {
      if (hit === 0 && this.points.length >= 3) {
        this.mode = 'modifier';
        this.draw();
        return { ok: true, message: 'Contour fermé : mode Modifier' };
      }
      if (hit !== null) {
        this.selected = hit;
        this.draw();
        return { ok: true, message: `Point ${hit + 1} choisi` };
      }
      this.change(() => this.points.push(at));
      this.selected = this.points.length - 1;
      this.draw();
      return { ok: true, message: `Point ${this.points.length} : ${num(at.x)} ; ${num(at.y)} mm` };
    }
    if (hit !== null) {
      this.selected = hit;
      this.draw();
      return { ok: true, message: `Point ${hit + 1} choisi : cliquez où le mettre, ou flèches` };
    }
    if (this.selected === null) return { ok: false, message: 'Cliquez d’abord un point pour le choisir' };
    const index = this.selected;
    this.change(() => (this.points[index] = { ...this.points[index], x: at.x, y: at.y }));
    this.draw();
    return { ok: true, message: `Point ${index + 1} déplacé : ${num(at.x)} ; ${num(at.y)} mm` };
  }

  private setSmooth(smooth: boolean): Feedback {
    if (this.selected === null) return { ok: false, message: 'Choisissez d’abord un point' };
    const index = this.selected;
    this.handle = null;
    this.change(() => {
      const p = this.points[index];
      const { x, y } = p;
      if (!smooth) this.points[index] = { x, y };
      // Lissé : poignées reconnectées (la sortie s'aligne sur l'entrée, en gardant sa longueur).
      else if (p.entree && p.sortie) this.points[index] = { x, y, lisse: true, entree: p.entree, sortie: opposite(p.entree, p.sortie) };
      else this.points[index] = { x, y, lisse: true };
    });
    this.draw();
    return { ok: true, message: smooth ? `Point ${index + 1} lissé : ses deux poignées carrées règlent la courbe` : `Point ${index + 1} anguleux` };
  }

  /** Touche 3 : point lissé aux poignées déconnectées (chacune garde sa direction). */
  private disconnect(): Feedback {
    if (this.selected === null) return { ok: false, message: 'Choisissez d’abord un point' };
    const index = this.selected;
    this.change(() => {
      const p = this.points[index];
      const handles = pointHandles([...this.points.slice(0, index), { ...p, lisse: true }, ...this.points.slice(index + 1)], index)!;
      this.points[index] = { x: p.x, y: p.y, lisse: true, libre: true, entree: { ...handles.entree }, sortie: { ...handles.sortie } };
    });
    this.draw();
    return { ok: true, message: `Point ${index + 1} : poignées déconnectées, cliquez une poignée carrée puis où la mettre` };
  }

  /** Nouvelle position (décalage depuis le point) de la poignée choisie. */
  private moveHandle(offset: Vec2): Feedback {
    const index = this.selected!;
    const side = this.handle!;
    const p = this.points[index];
    const handles = pointHandles(this.points, index);
    if (!handles) return { ok: false, message: 'Ce point n’est pas lissé' };
    if (offset.x === 0 && offset.y === 0) return { ok: false, message: 'La poignée ne peut pas être sur le point' };
    const other: HandleSide = side === 'entree' ? 'sortie' : 'entree';
    const next = { ...handles, [side]: offset } as { entree: Vec2; sortie: Vec2 };
    if (!p.libre) next[other] = opposite(offset, handles[other]);
    this.change(() => (this.points[index] = { ...p, entree: next.entree, sortie: next.sortie }));
    this.draw();
    return { ok: true, message: `Poignée du point ${index + 1} : ${num(offset.x)} ; ${num(offset.y)} mm${p.libre ? '' : ' (l’autre suit)'}` };
  }

  private insert(): Feedback {
    const n = this.points.length;
    if (n < 2) return { ok: false, message: 'Il faut au moins deux points' };
    const index = this.selected ?? n - 1;
    const a = this.points[index];
    const b = this.points[(index + 1) % n];
    const middle = this.snap({ x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 });
    this.change(() => this.points.splice(index + 1, 0, middle));
    this.selected = index + 1;
    this.draw();
    return { ok: true, message: `Point ${index + 2} inséré au milieu du côté` };
  }

  private removeSelected(): Feedback {
    if (this.selected === null) return { ok: false, message: 'Choisissez d’abord un point' };
    const index = this.selected;
    this.change(() => this.points.splice(index, 1));
    this.selected = this.points.length ? Math.min(index, this.points.length - 1) : null;
    this.draw();
    return { ok: true, message: `Point ${index + 1} supprimé` };
  }

  private nudge(direction: 'gauche' | 'droite' | 'haut' | 'bas'): Feedback {
    if (this.selected === null) return { ok: false, message: 'Choisissez d’abord un point' };
    const index = this.selected;
    const step = STEPS[this.stepIndex];
    const dx = direction === 'gauche' ? -step : direction === 'droite' ? step : 0;
    const dy = direction === 'bas' ? -step : direction === 'haut' ? step : 0;
    if (this.handle !== null) {
      const h = pointHandles(this.points, index)![this.handle];
      return this.moveHandle({ x: round(h.x + dx), y: round(h.y + dy) });
    }
    this.change(() => {
      const p = this.points[index];
      this.points[index] = { ...p, x: round(p.x + dx), y: round(p.y + dy) };
    });
    this.draw();
    const p = this.points[index];
    return { ok: true, message: `Point ${index + 1} : ${num(p.x)} ; ${num(p.y)} mm` };
  }

  private change(apply: () => unknown): void {
    this.past.push(this.points.map((p) => ({ ...p })));
    if (this.past.length > 200) this.past.shift();
    this.future = [];
    apply();
  }

  private history(undo: boolean): Feedback {
    const from = undo ? this.past : this.future;
    const to = undo ? this.future : this.past;
    const state = from.pop();
    if (!state) return { ok: false, message: undo ? 'Rien à annuler dans l’esquisse' : 'Rien à rétablir dans l’esquisse' };
    to.push(this.points);
    this.points = state;
    if (this.selected !== null && this.selected >= this.points.length) this.selected = this.points.length ? this.points.length - 1 : null;
    this.draw();
    return { ok: true, message: undo ? 'Esquisse : annulé' : 'Esquisse : rétabli' };
  }

  // --- Vue ---

  private zoom(factor: number): void {
    this.scale = Math.min(200, Math.max(0.5, this.scale * factor));
    this.draw();
  }

  private fit(): void {
    const rect = this.svg.getBoundingClientRect();
    if (this.points.length === 0) {
      this.center = { x: 0, y: 0 };
      this.scale = 10;
    } else {
      const { min, max } = profileBounds(this.points);
      // Pivot : on garde l'axe de rotation dans le cadre.
      if (this.kind === 'pivot') min.x = Math.min(0, min.x);
      this.center = { x: (min.x + max.x) / 2, y: (min.y + max.y) / 2 };
      const w = Math.max(10, max.x - min.x);
      const h = Math.max(10, max.y - min.y);
      this.scale = Math.min(200, Math.max(0.5, Math.min((rect.width || 800) / w, (rect.height || 600) / h) * 0.6));
    }
    this.draw();
  }

  private toMm(event: MouseEvent): Point2 {
    const rect = this.svg.getBoundingClientRect();
    return {
      x: this.center.x + (event.clientX - rect.left - rect.width / 2) / this.scale,
      y: this.center.y - (event.clientY - rect.top - rect.height / 2) / this.scale,
    };
  }

  private toPx(p: Point2, rect: DOMRect): [number, number] {
    return [rect.width / 2 + (p.x - this.center.x) * this.scale, rect.height / 2 - (p.y - this.center.y) * this.scale];
  }

  private snap(p: Point2): Point2 {
    const step = STEPS[this.stepIndex];
    return { x: round(Math.round(p.x / step) * step), y: round(Math.round(p.y / step) * step) };
  }

  /** Poignée visée du point choisi (seules ses poignées sont montrées). */
  private hitHandle(event: MouseEvent): HandleSide | null {
    if (this.selected === null || this.mode !== 'modifier') return null;
    const handles = pointHandles(this.points, this.selected);
    if (!handles) return null;
    const rect = this.svg.getBoundingClientRect();
    const p = this.points[this.selected];
    let best: HandleSide | null = null;
    let bestDistance = HIT_PX;
    for (const side of ['entree', 'sortie'] as const) {
      const [x, y] = this.toPx({ x: p.x + handles[side].x, y: p.y + handles[side].y }, rect);
      const d = Math.hypot(x - (event.clientX - rect.left), y - (event.clientY - rect.top));
      if (d <= bestDistance) {
        best = side;
        bestDistance = d;
      }
    }
    return best;
  }

  private hit(event: MouseEvent): number | null {
    const rect = this.svg.getBoundingClientRect();
    let best: number | null = null;
    let bestDistance = HIT_PX;
    this.points.forEach((p, i) => {
      const [x, y] = this.toPx(p, rect);
      const d = Math.hypot(x - (event.clientX - rect.left), y - (event.clientY - rect.top));
      if (d <= bestDistance) {
        best = i;
        bestDistance = d;
      }
    });
    return best;
  }

  private draw(): void {
    if (this.root.hidden) return;
    const rect = this.svg.getBoundingClientRect();
    const parts: string[] = [];
    // Grille : traits fins au pas d'aimantation (s'ils ne sont pas trop serrés), forts tous les 10 mm.
    const step = STEPS[this.stepIndex];
    const left = this.center.x - rect.width / 2 / this.scale;
    const right = this.center.x + rect.width / 2 / this.scale;
    const bottom = this.center.y - rect.height / 2 / this.scale;
    const topY = this.center.y + rect.height / 2 / this.scale;
    const lines = (every: number, cls: string) => {
      if (every * this.scale < 6) return;
      for (let x = Math.ceil(left / every) * every; x <= right; x += every) {
        const [px] = this.toPx({ x, y: 0 }, rect);
        parts.push(`<line class="${cls}" x1="${px}" y1="0" x2="${px}" y2="${rect.height}"/>`);
      }
      for (let y = Math.ceil(bottom / every) * every; y <= topY; y += every) {
        const [, py] = this.toPx({ x: 0, y }, rect);
        parts.push(`<line class="${cls}" x1="0" y1="${py}" x2="${rect.width}" y2="${py}"/>`);
      }
    };
    lines(step, 'grid-minor');
    lines(10, 'grid-major');
    const [ox, oy] = this.toPx({ x: 0, y: 0 }, rect);
    // Pivot : le côté gauche de l'axe (x < 0) est interdit, grisé.
    if (this.kind === 'pivot' && ox > 0) parts.unshift(`<rect class="forbidden" x="0" y="0" width="${ox}" height="${rect.height}"/>`);
    parts.push(`<line class="axis-x" x1="0" y1="${oy}" x2="${rect.width}" y2="${oy}"/>`);
    parts.push(`<line class="axis-y" x1="${ox}" y1="0" x2="${ox}" y2="${rect.height}"/>`);
    // Contour (courbes comprises), puis ses points.
    const quality = this.shape ? paramValue(this.shape, 'qualite') : 12;
    const problem = this.points.length >= 3 ? sketchProblem(this.kind, this.points, quality) : null;
    if (this.points.length >= 2) {
      const path = sampleProfile(this.points, quality).map((p) => this.toPx(p, rect).join(',')).join(' ');
      parts.push(`<polygon class="outline${problem ? ' bad' : ''}" points="${path}"/>`);
    }
    // Plume : aperçu du prochain point et des deux côtés qu'il formerait.
    if (this.pointer) {
      const [px, py] = this.toPx(this.pointer, rect);
      if (this.mode === 'plume' && this.points.length > 0) {
        const [lx, ly] = this.toPx(this.points[this.points.length - 1], rect);
        const [fx, fy] = this.toPx(this.points[0], rect);
        parts.push(`<polyline class="pen-preview" points="${lx},${ly} ${px},${py} ${fx},${fy}"/>`);
      }
      parts.push(`<circle class="cursor" cx="${px}" cy="${py}" r="6"/>`);
      if (this.mode === 'modifier' && this.selected !== null && this.handle === null) {
        const [sx, sy] = this.toPx(this.points[this.selected], rect);
        parts.push(`<line class="move-preview" x1="${sx}" y1="${sy}" x2="${px}" y2="${py}"/>`);
      }
    }
    // Poignées du point choisi (lissé) : traits jusqu'à deux carrés.
    const handles = this.selected !== null && this.mode === 'modifier' ? pointHandles(this.points, this.selected) : null;
    if (handles && this.selected !== null) {
      const p = this.points[this.selected];
      const [px, py] = this.toPx(p, rect);
      for (const side of ['entree', 'sortie'] as const) {
        const [hx, hy] = this.toPx({ x: p.x + handles[side].x, y: p.y + handles[side].y }, rect);
        parts.push(`<line class="handle-line" x1="${px}" y1="${py}" x2="${hx}" y2="${hy}"/>`);
        const size = side === this.handle ? 20 : 16;
        parts.push(`<rect class="handle${side === this.handle ? ' selected' : ''}" x="${hx - size / 2}" y="${hy - size / 2}" width="${size}" height="${size}"/>`);
      }
      if (this.handle && this.pointer) {
        const h = handles[this.handle];
        const [hx, hy] = this.toPx({ x: p.x + h.x, y: p.y + h.y }, rect);
        const [mx, my] = this.toPx(this.pointer, rect);
        parts.push(`<line class="move-preview" x1="${hx}" y1="${hy}" x2="${mx}" y2="${my}"/>`);
      }
    }
    this.points.forEach((p, i) => {
      const [x, y] = this.toPx(p, rect);
      const cls = `point${p.lisse ? ' smooth' : ''}${i === this.selected ? ' selected' : ''}${i === 0 ? ' first' : ''}`;
      parts.push(`<circle class="${cls}" cx="${x}" cy="${y}" r="${i === this.selected ? 11 : 8}"/>`);
      parts.push(`<text class="point-label" x="${x + 12}" y="${y - 12}">${i + 1}</text>`);
    });
    this.svg.innerHTML = parts.join('');
    for (const [mode, button] of Object.entries(this.modeButtons)) button.setAttribute('aria-pressed', String(this.mode === mode));
    (this.gridButton.querySelector('.text') as HTMLElement).textContent = `Grille ${mm(STEPS[this.stepIndex])}`;
    const pointer = this.pointer ? ` · pointeur ${num(this.pointer.x)} ; ${num(this.pointer.y)} mm` : '';
    const selected = this.selected !== null ? ` · point ${this.selected + 1} choisi` : '';
    this.status.textContent = `${this.mode === 'plume' ? 'Plume' : 'Modifier'} · ${this.points.length} points${selected}${pointer}${problem ? ` · ${problem}` : ''}`;
    this.drawPreview(problem === null && this.points.length >= 3, quality);
  }

  /** Aperçu 3D de la forme telle qu'elle sera (hauteur et propriétés de la forme). */
  private drawPreview(valid: boolean, quality: number): void {
    if (!this.shape) return;
    if (!this.renderer) {
      this.renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true });
      this.renderer.setPixelRatio(window.devicePixelRatio);
      this.preview.append(this.renderer.domElement);
      this.scene3d = new THREE.Scene();
      this.scene3d.add(new THREE.HemisphereLight(0xffffff, 0x8899aa, 2.2));
      const sun = new THREE.DirectionalLight(0xffffff, 1.6);
      sun.position.set(1, -2, 3);
      this.scene3d.add(sun);
      this.camera3d = new THREE.PerspectiveCamera(35, 1, 0.1, 10000);
      this.camera3d.up.set(0, 0, 1);
      this.mesh3d = new THREE.Mesh(new THREE.BufferGeometry(), new THREE.MeshStandardMaterial({ roughness: 0.6 }));
      this.scene3d.add(this.mesh3d);
    }
    const size = this.preview.clientWidth || 280;
    this.renderer.setSize(size, size);
    const mesh = this.mesh3d!;
    mesh.visible = valid;
    if (valid) {
      const { profil, size } = normalizeSketch(this.kind, this.points, quality);
      const temp: Shape = this.kind === 'helice'
        ? withStandardSize({ ...this.shape, profil, parametres: { ...this.shape.parametres, esquisse: size.x } })
        : { ...this.shape, profil, size: { ...this.shape.size, ...size } };
      mesh.geometry = geometryOf(temp);
      mesh.scale.set(temp.size.x, temp.size.y, temp.size.z);
      (mesh.material as THREE.MeshStandardMaterial).color.set(this.shape.color);
      const radius = Math.max(temp.size.x, temp.size.y, temp.size.z);
      this.camera3d!.position.set(radius * 1.2, -radius * 1.8, radius * 1.4);
      this.camera3d!.lookAt(0, 0, 0);
      this.info.textContent = this.kind === 'pivot' ? `Ø ${num(temp.size.x)} × ${num(temp.size.z)} mm` : `${num(temp.size.x)} × ${num(temp.size.y)} × ${num(temp.size.z)} mm`;
    } else {
      this.info.textContent = this.points.length < 3 ? 'Au moins 3 points' : 'Contour à corriger';
    }
    this.renderer.render(this.scene3d!, this.camera3d!);
  }
}

/** Direction opposée à `toward`, longueur de `keep` (poignées alignées). */
function opposite(toward: Vec2, keep: Vec2): Vec2 {
  const length = Math.hypot(toward.x, toward.y) || 1;
  const size = Math.hypot(keep.x, keep.y) || length;
  return { x: round((-toward.x / length) * size), y: round((-toward.y / length) * size) };
}

function separator(): HTMLElement {
  const hr = document.createElement('div');
  hr.className = 'sketch-separator';
  return hr;
}

function round(n: number): number {
  return Math.round(n * 1000) / 1000 + 0;
}

function num(n: number): string {
  return String(round(n));
}

function mm(n: number): string {
  return `${String(n).replace('.', ',')} mm`;
}
