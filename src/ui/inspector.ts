import type { Vec3 } from '../core/document';
import type { Editor } from '../core/editor';
import { KIND_NAMES } from '../core/commands';
import { paramsOf } from '../core/shapeParams';
import { phraseButton } from './buttons';
import type { Actions } from './actions';
import { ICONS, type IconName } from './icons';

const STEPS = [1, 5, 10];
const ANGLES = [15, 45, 90];
/** Boutons de rotation : sens trigonométrique (↺) = angle positif autour de l'axe. */
const TURNS: { text: string; icon: IconName; axis: 'x' | 'y' | 'z'; sign: 1 | -1 }[] = [
  { text: 'Z ↺', icon: 'rotateLeft', axis: 'z', sign: 1 },
  { text: 'X ↺', icon: 'rotateLeft', axis: 'x', sign: 1 },
  { text: 'Y ↺', icon: 'rotateLeft', axis: 'y', sign: 1 },
  { text: 'Z ↻', icon: 'rotateRight', axis: 'z', sign: -1 },
  { text: 'X ↻', icon: 'rotateRight', axis: 'x', sign: -1 },
  { text: 'Y ↻', icon: 'rotateRight', axis: 'y', sign: -1 },
];
const SIDES: { key: keyof Vec3; label: string; word: string }[] = [
  { key: 'x', label: 'Longueur', word: 'longueur' },
  { key: 'y', label: 'Largeur', word: 'largeur' },
  { key: 'z', label: 'Hauteur', word: 'hauteur' },
];
const MOVES: { text: string; icon: IconName; word: string }[] = [
  { text: 'Gauche', icon: 'left', word: 'gauche' },
  { text: 'Arrière', icon: 'back', word: 'arrière' },
  { text: 'Droite', icon: 'right', word: 'droite' },
  { text: 'Monter', icon: 'raise', word: 'monter' },
  { text: 'Avant', icon: 'front', word: 'avant' },
  { text: 'Descendre', icon: 'lower', word: 'descendre' },
];

/**
 * Inspecteur de la sélection, en haut à droite de la vue 3D : solide ou perçage,
 * dimensions et déplacement. Un même pas (1, 5 ou 10 mm) sert aux deux.
 */
export class Inspector {
  private readonly root = document.createElement('section');
  private readonly title = document.createElement('h2');
  private readonly solid: HTMLButtonElement;
  private readonly lockButton: HTMLButtonElement;
  private readonly hole: HTMLButtonElement;
  private readonly paramsButton: HTMLButtonElement;
  private readonly dims = document.createElement('div');
  private readonly values = new Map<keyof Vec3, HTMLElement>();
  private currentStep = 5;
  private currentAngle = 45;
  /** Affiche l'onglet Déplacer ou Tourner. */
  showTab: (which: 'move' | 'turn') => void = () => {};
  private readonly angles = document.createElement('p');

  /** Angle choisi (15, 45 ou 90°), aussi utilisé par les raccourcis de rotation. */
  get angle(): number {
    return this.currentAngle;
  }

  /** Pas choisi (1, 5 ou 10 mm), aussi utilisé par les flèches du clavier. */
  get step(): number {
    return this.currentStep;
  }

  constructor(
    viewportRoot: HTMLElement,
    private readonly editor: Editor,
    private readonly actions: Actions,
    private readonly hiddenWhen: () => boolean,
  ) {
    this.root.className = 'inspector';
    this.root.setAttribute('aria-label', 'Inspecteur');

    // Comme dans Tinkercad : sur une forme déjà solide, « Solide » ouvre les couleurs.
    const allSolid = () => editor.selectedShapes().every((s) => !s.hole);
    this.solid = phraseButton(actions, { text: 'Solide', phrase: () => (allSolid() ? 'couleurs' : 'solide'), className: 'kind-choice solid' });
    this.hole = phraseButton(actions, { text: 'Perçage', phrase: 'trou', className: 'kind-choice hole' });
    for (const button of [this.solid, this.hole]) {
      const swatch = document.createElement('span');
      swatch.className = 'swatch';
      button.prepend(swatch);
    }

    // Propriétés de la forme (côtés, biseau, rayon…), dans un panneau à côté : touche O.
    this.paramsButton = phraseButton(actions, { text: 'Propriétés', icon: 'sliders', phrase: 'propriétés', className: 'kind-choice params' });

    this.dims.className = 'dims';
    for (const side of SIDES) this.dims.append(this.dimRow(side));

    const moveGrid = document.createElement('div');
    moveGrid.className = 'move-grid';
    for (const move of MOVES) {
      moveGrid.append(phraseButton(actions, { text: move.text, icon: move.icon, phrase: () => `${move.word} ${this.step}` }));
    }

    const turnGrid = document.createElement('div');
    turnGrid.className = 'move-grid';
    for (const turn of TURNS) {
      const button = phraseButton(actions, {
        text: turn.text,
        icon: turn.icon,
        phrase: () => `tourner ${turn.axis} ${turn.sign * this.currentAngle}`,
        shortcut: SHORTCUT_OF_TURN[`${turn.axis}${turn.sign}`],
      });
      button.setAttribute('aria-label', `Tourner autour de ${turn.axis.toUpperCase()} ${turn.sign > 0 ? 'vers la gauche' : 'vers la droite'}`);
      turnGrid.append(button);
    }
    this.angles.className = 'angles';

    turnGrid.append(phraseButton(actions, { text: 'Remettre droit', icon: 'upright', phrase: 'redresser', className: 'tool upright' }));

    // Déplacer et Tourner se partagent la place : un onglet à la fois, tout reste visible
    // sans faire défiler l'inspecteur.
    const movePanel = group('inspector-panel', this.stepPicker(), moveGrid);
    const turnPanel = group('inspector-panel', this.angles, this.anglePicker(), turnGrid);
    const tabs = document.createElement('div');
    tabs.className = 'step-picker inspector-tabs';
    tabs.setAttribute('role', 'tablist');
    const tab = (text: string, panel: HTMLElement, other: HTMLElement) => {
      const button = document.createElement('button');
      button.type = 'button';
      button.className = 'step';
      button.textContent = text;
      button.setAttribute('role', 'tab');
      button.addEventListener('click', () => {
        panel.hidden = false;
        other.hidden = true;
        tabs.querySelectorAll('.step').forEach((b) => b.setAttribute('aria-checked', String(b === button)));
        this.actions.releaseFocus();
      });
      return button;
    };
    const moveTab = tab('Déplacer', movePanel, turnPanel);
    const turnTab = tab('Tourner', turnPanel, movePanel);
    moveTab.setAttribute('aria-checked', 'true');
    turnTab.setAttribute('aria-checked', 'false');
    turnPanel.hidden = true;
    tabs.append(moveTab, turnTab);
    // Une rotation dictée ouvre l'onglet Tourner, un déplacement l'onglet Déplacer.
    this.showTab = (which) => (which === 'turn' ? turnTab : moveTab).click();

    // En-tête façon Tinkercad : nom de la forme, verrou (Ctrl+L) et masquer (Ctrl+H).
    this.lockButton = phraseButton(actions, { text: 'Verrouiller', icon: 'unlock', phrase: 'verrouiller', className: 'tool head-tool' });
    const hideButton = phraseButton(actions, { text: 'Masquer', icon: 'hide', phrase: 'masquer', className: 'tool head-tool' });
    this.root.append(group('inspector-head', this.title, this.lockButton, hideButton), group('kind-row', this.solid, this.hole, this.paramsButton), heading('Dimensions'), this.dims, tabs, movePanel, turnPanel);
    viewportRoot.append(this.root);

    editor.doc.onChange(() => this.refresh());
    editor.history.onChange(() => {
      const label = editor.history.last?.label ?? '';
      if (/^(Rotation|Remise droite)/.test(label)) this.showTab('turn');
      else if (/^Déplacement/.test(label)) this.showTab('move');
    });
    editor.onSelectionChange(() => this.refresh());
    this.refresh();
  }

  refresh(): void {
    const shapes = this.editor.selectedShapes();
    this.root.hidden = shapes.length === 0 || this.hiddenWhen();
    if (this.root.hidden) return;
    const single = shapes.length === 1 ? shapes[0] : null;
    const name = single?.kind === 'groupe' ? `groupe de ${single.enfants?.length ?? 0} formes` : single ? (single.nom ?? KIND_NAMES[single.kind]) : '';
    this.title.textContent = single ? `Forme ${single.id} · ${single.nom && single.kind === 'groupe' ? `${single.nom} (${name})` : name}` : `${shapes.length} formes`;
    const locked = shapes.every((s) => s.verrouille);
    this.lockButton.setAttribute('aria-pressed', String(locked));
    this.lockButton.querySelector('.text')!.textContent = locked ? 'Verrouillé' : 'Verrouiller';
    this.lockButton.querySelector('.icon')!.innerHTML = ICONS[locked ? 'lock' : 'unlock'];
    this.root.classList.toggle('is-locked', shapes.some((s) => s.verrouille));
    const holes = shapes.filter((s) => s.hole).length;
    this.solid.setAttribute('aria-pressed', String(holes === 0));
    this.hole.setAttribute('aria-pressed', String(holes === shapes.length));
    if (single) this.solid.style.setProperty('--shape-color', single.color);
    else this.solid.style.removeProperty('--shape-color');
    this.paramsButton.classList.toggle('idle', !shapes.some((s) => paramsOf(s.kind).length > 0));
    const turned = single?.rotation;
    this.angles.textContent = single
      ? `Rotation : X ${format(turned?.x ?? 0)}°, Y ${format(turned?.y ?? 0)}°, Z ${format(turned?.z ?? 0)}°`
      : '';
    this.angles.hidden = !single;
    for (const side of SIDES) {
      const sizes = new Set(shapes.map((s) => s.size[side.key]));
      this.values.get(side.key)!.textContent = sizes.size === 1 ? `${format([...sizes][0])} mm` : 'variable';
    }
  }

  private dimRow(side: (typeof SIDES)[number]): HTMLElement {
    const value = document.createElement('output');
    value.className = 'dim-value';
    this.values.set(side.key, value);
    const label = document.createElement('span');
    label.className = 'dim-label';
    label.textContent = side.label;
    const current = () => Math.max(...this.editor.selectedShapes().map((s) => s.size[side.key]), 0);
    const minus = phraseButton(this.actions, {
      text: 'moins',
      icon: 'minus',
      // Sous zéro, on divise par deux plutôt que de refuser.
      phrase: () => `${side.word} ${format(current() > this.step ? current() - this.step : current() / 2)}`,
      className: 'tool dim-button',
    });
    const plus = phraseButton(this.actions, {
      text: 'plus',
      icon: 'plus',
      phrase: () => `${side.word} ${format(current() + this.step)}`,
      className: 'tool dim-button',
    });
    minus.setAttribute('aria-label', `${side.label} moins`);
    plus.setAttribute('aria-label', `${side.label} plus`);
    const text = document.createElement('div');
    text.className = 'dim-text';
    text.append(label, value);
    return group('dim-row', minus, text, plus);
  }

  private anglePicker(): HTMLElement {
    const picker = document.createElement('div');
    picker.className = 'step-picker';
    picker.setAttribute('role', 'radiogroup');
    picker.setAttribute('aria-label', 'Angle de rotation');
    for (const value of ANGLES) {
      const option = document.createElement('button');
      option.type = 'button';
      option.className = 'step';
      option.textContent = `${value}°`;
      option.setAttribute('role', 'radio');
      option.setAttribute('aria-checked', String(value === this.currentAngle));
      option.addEventListener('click', () => {
        this.currentAngle = value;
        picker.querySelectorAll('.step').forEach((b) => b.setAttribute('aria-checked', String(b === option)));
        this.actions.releaseFocus();
      });
      picker.append(option);
    }
    return picker;
  }

  private stepPicker(): HTMLElement {
    const picker = document.createElement('div');
    picker.className = 'step-picker';
    picker.setAttribute('role', 'radiogroup');
    picker.setAttribute('aria-label', 'Pas de déplacement et de dimension');
    for (const value of STEPS) {
      const option = document.createElement('button');
      option.type = 'button';
      option.className = 'step';
      option.textContent = `${value} mm`;
      option.setAttribute('role', 'radio');
      option.setAttribute('aria-checked', String(value === this.currentStep));
      option.addEventListener('click', () => {
        this.currentStep = value;
        picker.querySelectorAll('.step').forEach((b) => b.setAttribute('aria-checked', String(b === option)));
        this.actions.releaseFocus();
      });
      picker.append(option);
    }
    return picker;
  }
}

/** Touches des boutons de rotation (voir ui/shortcuts.ts). */
const SHORTCUT_OF_TURN: Record<string, string> = { z1: 'R', 'z-1': 'Maj+R', x1: 'T', 'x-1': 'Maj+T', y1: 'G', 'y-1': 'Maj+G' };

function heading(text: string): HTMLElement {
  const h = document.createElement('h3');
  h.textContent = text;
  return h;
}

function group(className: string, ...children: HTMLElement[]): HTMLElement {
  const box = document.createElement('div');
  box.className = className;
  box.append(...children);
  return box;
}

/** 12.5 → « 12.5 », 20 → « 20 » : le séparateur décimal est compris par l'analyseur. */
function format(value: number): string {
  return String(Math.round(value * 100) / 100);
}
