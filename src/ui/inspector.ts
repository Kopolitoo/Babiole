import type { Vec3 } from '../core/document';
import type { Editor } from '../core/editor';
import { KIND_NAMES } from '../core/commands';
import { phraseButton } from './buttons';
import type { CommandBar } from './commandBar';
import type { IconName } from './icons';

const STEPS = [1, 5, 10];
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
  private readonly hole: HTMLButtonElement;
  private readonly dims = document.createElement('div');
  private readonly values = new Map<keyof Vec3, HTMLElement>();
  private currentStep = 5;

  /** Pas choisi (1, 5 ou 10 mm), aussi utilisé par les flèches du clavier. */
  get step(): number {
    return this.currentStep;
  }

  constructor(
    viewportRoot: HTMLElement,
    private readonly editor: Editor,
    private readonly commandBar: CommandBar,
    private readonly hiddenWhen: () => boolean,
  ) {
    this.root.className = 'inspector';
    this.root.setAttribute('aria-label', 'Inspecteur');

    this.solid = phraseButton(commandBar, { text: 'Solide', phrase: 'solide', className: 'kind-choice solid' });
    this.hole = phraseButton(commandBar, { text: 'Perçage', phrase: 'trou', className: 'kind-choice hole' });
    for (const button of [this.solid, this.hole]) {
      const swatch = document.createElement('span');
      swatch.className = 'swatch';
      button.prepend(swatch);
    }

    this.dims.className = 'dims';
    for (const side of SIDES) this.dims.append(this.dimRow(side));

    const moveGrid = document.createElement('div');
    moveGrid.className = 'move-grid';
    for (const move of MOVES) {
      moveGrid.append(phraseButton(commandBar, { text: move.text, icon: move.icon, phrase: () => `${move.word} ${this.step}` }));
    }

    this.root.append(
      this.title,
      group('kind-row', this.solid, this.hole),
      heading('Dimensions'),
      this.dims,
      heading('Pas'),
      this.stepPicker(),
      heading('Déplacer'),
      moveGrid,
    );
    viewportRoot.append(this.root);

    editor.doc.onChange(() => this.refresh());
    editor.onSelectionChange(() => this.refresh());
    this.refresh();
  }

  refresh(): void {
    const shapes = this.editor.selectedShapes();
    this.root.hidden = shapes.length === 0 || this.hiddenWhen();
    if (this.root.hidden) return;
    const single = shapes.length === 1 ? shapes[0] : null;
    this.title.textContent = single ? `Forme ${single.id} · ${single.nom ?? KIND_NAMES[single.kind]}` : `${shapes.length} formes`;
    const holes = shapes.filter((s) => s.hole).length;
    this.solid.setAttribute('aria-pressed', String(holes === 0));
    this.hole.setAttribute('aria-pressed', String(holes === shapes.length));
    if (single) this.solid.style.setProperty('--shape-color', single.color);
    else this.solid.style.removeProperty('--shape-color');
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
    const minus = phraseButton(this.commandBar, {
      text: 'moins',
      icon: 'minus',
      // Sous zéro, on divise par deux plutôt que de refuser.
      phrase: () => `${side.word} ${format(current() > this.step ? current() - this.step : current() / 2)}`,
      className: 'tool dim-button',
    });
    const plus = phraseButton(this.commandBar, {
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
        this.commandBar.focus();
      });
      picker.append(option);
    }
    return picker;
  }
}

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
