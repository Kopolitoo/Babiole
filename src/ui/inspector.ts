import type { Shape, Vec3 } from '../core/document';
import type { Editor } from '../core/editor';
import { KIND_NAMES } from '../core/commands';
import { paramText, paramsOf, paramValue, type ParamKey, type ParamSpec } from '../core/shapeParams';
import { DEFAULT_TEXT } from '../core/text';
import { paramStepPhrase } from './toolKeys';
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
  private readonly values = new Map<keyof Vec3, HTMLInputElement>();
  private currentStep = 5;
  private currentAngle = 45;
  /** Propriétés de la forme (côtés, biseau…), sous les dimensions. */
  private readonly paramsHead = document.createElement('div');
  /** « Modifier l'esquisse » (K), montré pour une extrusion ou un pivot seul. */
  private readonly sketchButton: HTMLButtonElement;
  private readonly params = document.createElement('div');
  /** Texte écrit par une forme Texte (touche K pour y mettre le curseur). */
  private readonly textRow = document.createElement('label');
  private readonly textInput = document.createElement('input');
  /** Forme et propriétés montrées, pour ne reconstruire les lignes qu'à un changement de forme. */
  private paramsKey = '';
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

    // Touche O : les chiffres 7 8 9 / 4 5 6 règlent alors les propriétés (Échap pour finir).
    this.paramsButton = phraseButton(actions, { text: 'Au clavier', icon: 'sliders', phrase: 'propriétés', className: 'tool head-tool params-keys' });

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

    // Tout est visible ensemble : déplacer, puis tourner (boutons compacts).
    const movePanel = group('inspector-panel', this.stepPicker(), moveGrid);
    const turnPanel = group('inspector-panel', this.angles, this.anglePicker(), turnGrid);

    // En-tête façon Tinkercad : nom de la forme, verrou (Ctrl+L) et masquer (Ctrl+H).
    this.lockButton = phraseButton(actions, { text: 'Verrouiller', icon: 'unlock', phrase: 'verrouiller', className: 'tool head-tool' });
    const hideButton = phraseButton(actions, { text: 'Masquer', icon: 'hide', phrase: 'masquer', className: 'tool head-tool' });
    this.sketchButton = phraseButton(actions, { text: 'Modifier l’esquisse', icon: 'edit', phrase: 'modifier l’esquisse', className: 'tool sketch-open' });
    this.textRow.className = 'text-row';
    const textLabel = document.createElement('span');
    textLabel.className = 'dim-label';
    textLabel.textContent = 'Texte';
    this.textInput.type = 'text';
    this.textInput.className = 'text-input';
    this.textInput.spellcheck = false;
    this.textInput.autocomplete = 'off';
    this.textInput.title = 'Texte écrit · Touche : K · Entrée pour valider, Échap pour annuler';
    this.textInput.setAttribute('aria-label', 'Texte écrit');
    const sendText = () => {
      const shape = this.editor.selectedShapes()[0];
      const text = this.textInput.value.replace(/[«»]/g, '"');
      if (!shape || text.trim() === '' || text === (shape.texte ?? DEFAULT_TEXT)) return this.refresh();
      this.actions.runPhrase(`écrire « ${text} »`);
    };
    this.textInput.addEventListener('keydown', (event) => {
      event.stopPropagation();
      if (event.key === 'Enter') {
        event.preventDefault();
        sendText();
        this.textInput.select();
      } else if (event.key === 'Escape') {
        event.preventDefault();
        this.textInput.blur();
        this.refresh();
      }
    });
    this.textInput.addEventListener('change', sendText);
    this.textInput.addEventListener('blur', () => setTimeout(() => this.refresh(), 0));
    this.textRow.append(textLabel, this.textInput);
    this.paramsHead.className = 'params-head';
    this.paramsHead.append(heading('Propriétés'), this.paramsButton);
    this.params.className = 'dims params';
    this.root.append(
      group('inspector-head', this.title, this.lockButton, hideButton),
      group('kind-row', this.solid, this.hole),
      heading('Dimensions'),
      this.dims,
      this.sketchButton,
      this.textRow,
      this.paramsHead,
      this.params,
      heading('Déplacer'),
      movePanel,
      heading('Tourner'),
      turnPanel,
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
    const name = single?.kind === 'groupe' ? `${single.lot ? 'lot' : 'groupe'} de ${single.enfants?.length ?? 0} formes` : single ? (single.nom ?? KIND_NAMES[single.kind]) : '';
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
    this.refreshParams(shapes);
    this.sketchButton.hidden = !(single && (single.kind === 'extrusion' || single.kind === 'pivot' || single.kind === 'helice' || single.kind === 'texte'));
    this.sketchButton.querySelector('.text')!.textContent = single?.kind === 'texte' ? 'Modifier le texte' : 'Modifier l’esquisse';
    this.textRow.hidden = single?.kind !== 'texte';
    if (single?.kind === 'texte' && document.activeElement !== this.textInput) this.textInput.value = single.texte ?? DEFAULT_TEXT;
    const turned = single?.rotation;
    this.angles.textContent = single
      ? `Rotation : X ${format(turned?.x ?? 0)}°, Y ${format(turned?.y ?? 0)}°, Z ${format(turned?.z ?? 0)}°`
      : '';
    this.angles.hidden = !single;
    for (const side of SIDES) {
      const sizes = new Set(shapes.map((s) => s.size[side.key]));
      const input = this.values.get(side.key)!;
      if (document.activeElement !== input) {
        input.value = sizes.size === 1 ? format([...sizes][0]).replace('.', ',') : '';
        input.placeholder = sizes.size === 1 ? '' : 'variable';
      }
    }
  }

  /** Les chiffres règlent les propriétés (touche O) : on le montre sur le bouton et les lignes. */
  setParamKeysActive(active: boolean): void {
    this.paramsButton.setAttribute('aria-pressed', String(active));
    this.params.classList.toggle('keys-active', active);
  }

  /** Une ligne − / valeur / + par propriété de la première forme qui en a. */
  private refreshParams(shapes: Shape[]): void {
    const shape = shapes.find((s) => paramsOf(s.kind).length > 0);
    this.paramsHead.hidden = !shape;
    this.params.hidden = !shape;
    if (!shape) return;
    const key = `${shape.id}|${shape.kind}`;
    if (key !== this.paramsKey) {
      this.paramsKey = key;
      this.params.replaceChildren(
        ...paramsOf(shape.kind).map((spec, index) => {
          if (spec.dropdown && spec.choices) return this.dropdownRow(spec, index);
          // Liste de normes (M6, Module 1…) : on tape le nom, converti en rang dans la liste.
          const value = spec.choices
            ? valueField((text) => this.actions.runPhrase(`propriété ${spec.key} ${text}`), () => this.refresh(), (text) => choiceIndex(spec.choices!, text))
            : valueField((text) => this.actions.runPhrase(`propriété ${spec.key} ${text}`), () => this.refresh());
          value.dataset.param = spec.key;
          value.title = `${spec.label}${spec.unit ? ' en mm' : ''} · Entrée pour valider`;
          value.setAttribute('aria-label', spec.label);
          const label = document.createElement('span');
          label.className = 'dim-label';
          label.textContent = spec.unit ? `${spec.label} (mm)` : spec.label;
          const keys = index < 3 ? { minus: String(4 + index), plus: String(7 + index) } : null;
          const button = (sign: 1 | -1) =>
            phraseButton(this.actions, {
              text: '',
              icon: sign < 0 ? 'minus' : 'plus',
              phrase: paramStepPhrase(spec.key, sign * spec.step),
              className: 'tool dim-button',
              shortcut: keys ? `O puis ${sign < 0 ? keys.minus : keys.plus} (Maj : ${String(spec.bigStep).replace('.', ',')})` : undefined,
            });
          const minus = button(-1);
          const plus = button(1);
          minus.tabIndex = -1;
          plus.tabIndex = -1;
          minus.setAttribute('aria-label', `${spec.label} moins`);
          plus.setAttribute('aria-label', `${spec.label} plus`);
          const text = document.createElement('div');
          text.className = 'dim-text';
          text.append(label, value);
          return group('dim-row', minus, text, plus);
        }),
      );
    }
    for (const select of this.params.querySelectorAll<HTMLSelectElement>('select[data-param]')) {
      if (document.activeElement === select) continue;
      select.value = String(paramValue(shape, select.dataset.param as ParamKey));
    }
    for (const input of this.params.querySelectorAll<HTMLInputElement>('input[data-param]')) {
      if (document.activeElement === input) continue;
      const spec = paramsOf(shape.kind).find((p) => p.key === input.dataset.param)!;
      input.value = paramText(spec, paramValue(shape, spec.key));
    }
  }

  /** Liste déroulante d'un choix (police du texte) ; O puis 4 / 7 passe aussi au choix voisin. */
  private dropdownRow(spec: ParamSpec, index: number): HTMLElement {
    const select = document.createElement('select');
    select.className = 'param-select';
    select.dataset.param = spec.key;
    select.setAttribute('aria-label', spec.label);
    select.title = `${spec.label}${index < 3 ? ` · Touches : O puis ${4 + index} / ${7 + index}` : ''}`;
    spec.choices!.forEach((name, rank) => select.append(new Option(name, String(rank))));
    select.addEventListener('change', () => {
      this.actions.runPhrase(`propriété ${spec.key} ${select.value}`);
      select.blur();
    });
    const label = document.createElement('span');
    label.className = 'dim-label';
    label.textContent = spec.label;
    return group('select-row', label, select);
  }

  /** Met le curseur dans le champ du texte (touche K sur une forme Texte). */
  focusText(): { ok: boolean; message: string } {
    if (this.textRow.hidden) return { ok: false, message: 'Sélectionnez une forme Texte (une seule)' };
    this.textInput.focus();
    this.textInput.select();
    return { ok: true, message: 'Texte : tapez ou dictez les lettres, Entrée pour valider, Échap pour annuler' };
  }

  /** Met le curseur dans le champ d'une dimension (touche N pour la longueur, puis Tab). */
  focusField(field: 'longueur' | 'largeur' | 'hauteur'): { ok: boolean; message: string } {
    const side = SIDES.find((s) => s.word === field)!;
    const input = this.values.get(side.key)!;
    input.focus();
    input.select();
    return { ok: true, message: `${side.label} : tapez ou dictez la valeur en mm, Entrée pour valider, Tab pour la suivante, Échap pour sortir` };
  }

  private dimRow(side: (typeof SIDES)[number]): HTMLElement {
    const value = valueField((text) => this.actions.runPhrase(`${side.word} ${text}`), () => this.refresh());
    value.title = `${side.label} en mm · Touche : N puis Tab · Entrée pour valider`;
    value.setAttribute('aria-label', `${side.label} en millimètres`);
    this.values.set(side.key, value);
    const label = document.createElement('span');
    label.className = 'dim-label';
    label.textContent = `${side.label} (mm)`;
    const current = () => Math.max(...this.editor.selectedShapes().map((s) => s.size[side.key]), 0);
    const minus = phraseButton(this.actions, {
      text: '',
      icon: 'minus',
      // Sous zéro, on divise par deux plutôt que de refuser.
      phrase: () => `${side.word} ${format(current() > this.step ? current() - this.step : current() / 2)}`,
      className: 'tool dim-button',
    });
    const plus = phraseButton(this.actions, {
      text: '',
      icon: 'plus',
      phrase: () => `${side.word} ${format(current() + this.step)}`,
      className: 'tool dim-button',
    });
    // Tab passe d'un champ à l'autre sans s'arrêter sur les boutons − / +.
    minus.tabIndex = -1;
    plus.tabIndex = -1;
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

/**
 * Champ de valeur toujours éditable (clavier ou dictée) : Entrée ou la sortie du champ valide,
 * Échap rend la valeur actuelle. Le texte valide est envoyé tel quel (« 30,5 »).
 */
/** Rang du choix tapé (« M8 », « m8 », « 8 », « module 2 », « 2 ») ou null s'il n'existe pas. */
function choiceIndex(choices: readonly string[], text: string): string | null {
  const plain = (s: string) => s.toLowerCase().replace(/\s+/g, '').replace('.', ',').replace('x', '×');
  const wanted = plain(text);
  const found = choices.findIndex((c) => {
    const name = plain(c);
    return name === wanted || name === `m${wanted}` || name === `module${wanted}`;
  });
  return found < 0 ? null : String(found);
}

/**
 * Champ de valeur : Entrée valide, Échap rétablit. `accept` convertit le texte tapé (null :
 * refusé) ; par défaut, un nombre (virgule acceptée).
 */
function valueField(commit: (text: string) => void, restore: () => void, accept?: (text: string) => string | null): HTMLInputElement {
  const input = document.createElement('input');
  input.type = 'text';
  input.inputMode = 'decimal';
  input.className = 'dim-value dim-input';
  input.spellcheck = false;
  input.autocomplete = 'off';
  let initial = '';
  input.addEventListener('focus', () => (initial = input.value));
  const send = () => {
    const text = input.value.trim().replace(/\s*mm$/i, '');
    if (text === '' || text === initial) return restore();
    const value = accept ? accept(text) : /^\d+(?:[.,]\d+)?$/.test(text) ? text : null;
    if (value === null) {
      input.value = initial;
      return;
    }
    initial = text;
    commit(value);
  };
  input.addEventListener('keydown', (event) => {
    if (event.key === 'Enter') {
      event.preventDefault();
      send();
      input.select();
    } else if (event.key === 'Escape') {
      input.value = initial;
    }
  });
  input.addEventListener('change', send);
  input.addEventListener('blur', () => setTimeout(restore, 0));
  return input;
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
