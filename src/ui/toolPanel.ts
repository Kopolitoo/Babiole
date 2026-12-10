import { PALETTE, findColor, hexToRgb, rgbToHsb } from '../core/colors';
import { paramsOf, paramValue, type ParamSpec } from '../core/shapeParams';
import { KIND_NAMES } from '../core/commands';
import type { Editor, Feedback } from '../core/editor';
import type { ColorOp, ColorTab, ToolName } from '../core/parser';
import type { Actions } from './actions';
import { phraseButton, setIdle } from './buttons';
import { ALIGN_BUTTONS, COLOR_CHANNELS, COLOR_STEPS, MIRROR_BUTTONS, VIEW_LEVELS, colorStepPhrase, paramStepPhrase, type ColorMode } from './toolKeys';

const TITLES: Record<ToolName, string> = { couleurs: 'Couleurs', aligner: 'Aligner', miroir: 'Mettre en miroir', vue: 'Direction de la vue', proprietes: 'Propriétés de la forme' };
const HINTS: Record<ToolName, string> = {
  couleurs: 'Couleur unie de la sélection. P change d’onglet, Échap ferme.',
  aligner: 'Au moins deux formes. Poignées dans la vue ou touches 1 à 9 ; le survol montre le résultat. Échap ferme.',
  miroir: 'Poignées dans la vue ou touches X, Y, Z ; le survol montre le résultat. Échap ferme.',
  proprietes: 'Boutons − / + ; touches 7 8 9 augmentent, 4 5 6 diminuent (une ligne chacune), Maj pour le grand pas. Échap ferme.',
  vue: 'D’où regarder la scène. Chiffres comme le pavé numérique : seuls à hauteur, avec Maj en plongée, avec Alt par en dessous. Échap ferme.',
};

/**
 * Panneau d'outil ouvert depuis la barre du haut (Aligner, Miroir) ou l'inspecteur (Couleurs),
 * au-dessus de la vue 3D. Un seul à la fois ; il reste ouvert pour enchaîner les réglages.
 */
export class ToolPanel {
  private readonly root = document.createElement('section');
  private readonly title = document.createElement('h2');
  private readonly hint = document.createElement('p');
  private readonly body = document.createElement('div');
  private readonly swatches = new Map<string, HTMLButtonElement>();
  /** Bascules Inactif / Mixte / Activé (Transparent) et Inactif / Activé (Multicolore). */
  private transparentStates: Record<'off' | 'mixed' | 'on', HTMLElement> | null = null;
  private multicolorStates: Record<'off' | 'on', HTMLElement> | null = null;
  private tabButtons: Partial<Record<ColorTab, HTMLButtonElement>> = {};
  private modeButtons: Partial<Record<ColorMode, HTMLButtonElement>> = {};
  private channelValues: HTMLElement[] = [];
  private preview: HTMLElement | null = null;
  private hexInput: HTMLInputElement | null = null;
  /** Onglet et mode gardés d'une ouverture à l'autre. */
  private tab: ColorTab = 'predefinies';
  private mode: ColorMode = 'rgb';
  private current: ToolName | null = null;
  private readonly listeners = new Set<() => void>();

  constructor(
    viewportRoot: HTMLElement,
    private readonly editor: Editor,
    private readonly actions: Actions,
  ) {
    this.root.className = 'tool-panel';
    this.root.hidden = true;
    this.root.setAttribute('role', 'dialog');
    const head = document.createElement('header');
    head.className = 'tool-panel-head';
    const close = phraseButton(actions, { text: 'Fermer', icon: 'close', phrase: 'fermer outil', shortcut: 'Échap' });
    head.append(this.title, close);
    this.hint.className = 'tool-panel-hint';
    this.root.append(head, this.hint, this.body);
    viewportRoot.append(this.root);
    const refresh = () => this.refresh();
    editor.onSelectionChange(refresh);
    editor.doc.onChange(refresh);
  }

  get open(): ToolName | null {
    return this.current;
  }

  /** Propriétés montrées (forme sélectionnée), pour les touches 7 8 9 / 4 5 6. */
  get paramRows(): ParamSpec[] | undefined {
    return this.current === 'proprietes' ? this.paramSpecs() : undefined;
  }

  private paramSpecs(): ParamSpec[] {
    const shape = this.editor.selectedShapes().find((s) => paramsOf(s.kind).length > 0);
    return shape ? paramsOf(shape.kind) : [];
  }

  get colorTab(): ColorTab | undefined {
    return this.current === 'couleurs' ? this.tab : undefined;
  }

  get colorMode(): ColorMode | undefined {
    return this.current === 'couleurs' ? this.mode : undefined;
  }

  onChange(listener: () => void): void {
    this.listeners.add(listener);
  }

  show(tool: ToolName | null, toggle = false, op?: ColorOp): Feedback {
    if (tool === 'couleurs' && op) return this.colorOp(op);
    if (toggle && tool === this.current) tool = null;
    this.current = tool;
    this.root.hidden = tool === null;
    for (const listener of this.listeners) listener();
    if (tool === null) return { ok: true, message: 'Panneau fermé' };
    this.root.dataset.tool = tool;
    this.root.setAttribute('aria-label', TITLES[tool]);
    this.title.textContent = TITLES[tool];
    this.hint.textContent = HINTS[tool];
    this.build(tool);
    this.refresh();
    const count = this.editor.selectedIds().length;
    const selection = count === 0 && tool !== 'vue' ? ' · sélectionnez d’abord une forme' : '';
    return { ok: true, message: `${TITLES[tool]}${selection}` };
  }

  /** Onglets, mode RGB/HSB, copie et saisie du code du panneau des couleurs. */
  private colorOp(op: ColorOp): Feedback {
    const wasOpen = this.current === 'couleurs';
    let message = '';
    if (op === 'predefinies' || op === 'personnalise') this.tab = op;
    else if (op === 'bascule') {
      if (wasOpen) this.tab = this.tab === 'predefinies' ? 'personnalise' : 'predefinies';
    } else if (op === 'rgb' || op === 'hsb' || op === 'mode') {
      this.tab = 'personnalise';
      this.mode = op === 'mode' ? (this.mode === 'rgb' ? 'hsb' : 'rgb') : op;
      message = `Mode ${this.mode.toUpperCase()}`;
    } else if (op === 'copier') {
      const hex = this.selectedColor();
      if (!hex) return { ok: false, message: 'Pas de couleur à copier : sélectionnez une forme' };
      void navigator.clipboard?.writeText(hex).catch(() => undefined);
      return { ok: true, message: `Code ${hex} copié` };
    } else if (op === 'saisir') this.tab = 'personnalise';
    if (!wasOpen) this.show('couleurs');
    else {
      this.build('couleurs');
      this.refresh();
    }
    if (op === 'saisir' && this.hexInput) {
      this.hexInput.focus();
      this.hexInput.select();
      return { ok: true, message: 'Tapez le code (6 chiffres hexadécimaux) puis Entrée ; Échap quitte le champ' };
    }
    return { ok: true, message: message || (this.tab === 'predefinies' ? 'Couleurs prédéfinies' : 'Couleurs personnalisées') };
  }

  /** Couleur de la première forme solide sélectionnée (celle que règle l'onglet Personnalisé). */
  private selectedColor(): string | null {
    const shapes = this.editor.selectedShapes();
    const shape = shapes.find((s) => !s.hole) ?? shapes[0];
    return shape ? shape.color.toLowerCase() : null;
  }

  private build(tool: ToolName): void {
    this.swatches.clear();
    this.transparentStates = null;
    this.multicolorStates = null;
    this.tabButtons = {};
    this.modeButtons = {};
    this.channelValues = [];
    this.preview = null;
    this.hexInput = null;
    this.body.className = `tool-panel-body ${tool}`;
    this.body.replaceChildren();
    if (tool === 'couleurs') this.buildColors();
    else if (tool === 'proprietes') this.buildParams();
    else if (tool === 'vue') {
      for (const level of VIEW_LEVELS) {
        const box = document.createElement('div');
        box.className = 'view-level';
        const heading = document.createElement('h3');
        heading.textContent = level.title;
        const grid = document.createElement('div');
        grid.className = 'view-grid';
        for (const item of level.buttons) {
          grid.append(phraseButton(this.actions, { text: item.text, phrase: item.phrase, className: 'tool view-cell', shortcut: item.label }));
        }
        box.append(heading, grid);
        this.body.append(box);
      }
    } else {
      const list = tool === 'aligner' ? ALIGN_BUTTONS : MIRROR_BUTTONS;
      for (const item of list) {
        this.body.append(phraseButton(this.actions, { text: item.text, phrase: item.phrase, className: 'tool tool-wide', shortcut: item.key }));
      }
    }
  }

  /** Une ligne par propriété de la forme sélectionnée : −grand, −pas, valeur, +pas, +grand. */
  private buildParams(): void {
    this.body.replaceChildren();
    const shapes = this.editor.selectedShapes();
    const shape = shapes.find((s) => paramsOf(s.kind).length > 0);
    if (!shape) {
      const note = document.createElement('p');
      note.className = 'tool-panel-hint';
      note.textContent = shapes.length === 0
        ? 'Sélectionnez une forme : boîte, cylindre, cône, prisme, sphère ou tube.'
        : 'Cette forme n’a pas de propriétés à régler (boîte, cylindre, cône, prisme, sphère et tube en ont).';
      this.body.append(note);
      return;
    }
    const title = document.createElement('p');
    title.className = 'param-kind';
    const others = shapes.filter((s) => s.kind === shape.kind).length;
    title.textContent = others > 1 ? `${others} formes : ${KIND_NAMES[shape.kind]}` : `Forme ${shape.id} : ${KIND_NAMES[shape.kind]}`;
    this.body.append(title);
    paramsOf(shape.kind).forEach((spec, index) => {
      const row = document.createElement('div');
      row.className = 'channel-row param-row';
      const label = document.createElement('span');
      label.className = 'channel-label';
      label.textContent = spec.label;
      const value = document.createElement('output');
      value.className = 'channel-value';
      const n = paramValue(shape, spec.key);
      value.textContent = `${String(n).replace('.', ',')}${spec.unit ? ' mm' : ''}`;
      const steps = COLOR_STEPS.map((step) => {
        const amount = Math.abs(step.delta) === 10 ? spec.bigStep : spec.step;
        const delta = Math.sign(step.delta) * amount;
        const text = `${delta < 0 ? '−' : '+'}${String(amount).replace('.', ',')}`;
        return phraseButton(this.actions, {
          text,
          phrase: paramStepPhrase(spec.key, delta),
          className: 'tool step',
          shortcut: index < 3 ? `${step.shift ? 'Maj+' : ''}${step.keyOf(index)}` : undefined,
        });
      });
      row.append(label, steps[0], steps[1], value, steps[2], steps[3]);
      this.body.append(row);
    });
  }

  private buildColors(): void {
    const tabs = document.createElement('div');
    tabs.className = 'segmented color-tabs';
    for (const [tab, text] of [['predefinies', 'Prédéfinies'], ['personnalise', 'Personnalisé']] as const) {
      const phrase = tab === 'predefinies' ? 'couleurs prédéfinies' : 'couleurs personnalisées';
      const button = phraseButton(this.actions, { text, phrase, className: 'tool segment', shortcut: 'P' });
      this.tabButtons[tab] = button;
      tabs.append(button);
    }
    this.body.append(tabs);
    if (this.tab === 'predefinies') {
      const grid = document.createElement('div');
      grid.className = 'swatch-grid';
      for (const color of PALETTE) {
        const button = document.createElement('button');
        button.type = 'button';
        button.className = 'color-swatch';
        button.style.setProperty('--swatch', color.hex);
        button.title = color.name[0].toUpperCase() + color.name.slice(1);
        button.setAttribute('aria-label', button.title);
        button.addEventListener('click', () => this.actions.runPhrase(`couleur ${color.hex}`));
        this.swatches.set(color.hex, button);
        grid.append(button);
      }
      this.body.append(grid);
    } else {
      this.body.append(this.buildCustom());
    }
    const options = document.createElement('div');
    options.className = 'tool-panel-options';
    const transparent = this.segmentRow('Transparent', 'T', [
      ['off', 'Inactif', 'opaque'],
      ['mixed', 'Mixte', null],
      ['on', 'Activé', 'transparent'],
    ]);
    this.transparentStates = transparent.states as Record<'off' | 'mixed' | 'on', HTMLElement>;
    const multicolor = this.segmentRow('Multicolore', 'U', [
      ['off', 'Inactif', 'une couleur'],
      ['on', 'Activé', 'multicolore'],
    ]);
    this.multicolorStates = multicolor.states as Record<'off' | 'on', HTMLElement>;
    options.append(transparent.row, multicolor.row);
    this.body.append(options);
  }

  /** Onglet Personnalisé : aperçu, trois canaux réglés par boutons − / +, code hexadécimal. */
  private buildCustom(): HTMLElement {
    const box = document.createElement('div');
    box.className = 'custom-color';
    const top = document.createElement('div');
    top.className = 'custom-color-top';
    this.preview = document.createElement('div');
    this.preview.className = 'color-preview';
    const modes = document.createElement('div');
    modes.className = 'segmented';
    for (const mode of ['rgb', 'hsb'] as const) {
      const button = phraseButton(this.actions, { text: mode.toUpperCase(), phrase: `couleurs ${mode}`, className: 'tool segment', shortcut: 'K' });
      this.modeButtons[mode] = button;
      modes.append(button);
    }
    top.append(this.preview, modes);
    box.append(top);
    COLOR_CHANNELS[this.mode].forEach((info, index) => {
      const row = document.createElement('div');
      row.className = 'channel-row';
      const label = document.createElement('span');
      label.className = 'channel-label';
      label.textContent = info.text;
      const value = document.createElement('output');
      value.className = 'channel-value';
      this.channelValues.push(value);
      const buttons = COLOR_STEPS.map((step) =>
        phraseButton(this.actions, {
          text: step.text,
          phrase: colorStepPhrase(info.channel, step.delta),
          className: 'tool step',
          shortcut: `${step.shift ? 'Maj+' : ''}${step.keyOf(index)}`,
        }),
      );
      row.append(label, buttons[0], buttons[1], value, buttons[2], buttons[3]);
      box.append(row);
    });
    const hexRow = document.createElement('div');
    hexRow.className = 'hex-row';
    const hexLabel = document.createElement('label');
    hexLabel.className = 'hex-label';
    hexLabel.textContent = 'HEX';
    const input = document.createElement('input');
    input.type = 'text';
    input.maxLength = 7;
    input.spellcheck = false;
    input.className = 'hex-input';
    input.title = 'Code hexadécimal · Touche : I pour y aller, Entrée pour appliquer';
    hexLabel.append(input);
    this.hexInput = input;
    const apply = () => this.actions.runPhrase(`couleur ${findColor(input.value) ?? (input.value.trim() || '?')}`);
    input.addEventListener('blur', () => this.refresh());
    input.addEventListener('keydown', (event) => {
      if (event.key === 'Enter') {
        event.preventDefault();
        apply();
      }
    });
    const applyButton = document.createElement('button');
    applyButton.type = 'button';
    applyButton.className = 'tool';
    applyButton.textContent = 'Appliquer';
    applyButton.title = 'Appliquer le code · Touche : Entrée dans le champ';
    applyButton.addEventListener('click', apply);
    const copy = phraseButton(this.actions, { text: 'Copier', phrase: 'copier code couleur', className: 'tool', shortcut: 'J' });
    hexRow.append(hexLabel, applyButton, copy);
    box.append(hexRow);
    return box;
  }

  private segmentRow(title: string, key: string, items: [string, string, string | null][]): { row: HTMLElement; states: Record<string, HTMLElement> } {
    const row = document.createElement('div');
    row.className = 'segment-row';
    const label = document.createElement('span');
    label.className = 'segment-label';
    label.textContent = title;
    label.title = `${title} · Touche : ${key} (bascule)`;
    const group = document.createElement('div');
    group.className = 'segmented';
    const states: Record<string, HTMLElement> = {};
    for (const [state, text, phrase] of items) {
      let element: HTMLElement;
      if (phrase) element = phraseButton(this.actions, { text, phrase, className: 'tool segment', shortcut: key });
      else {
        // « Mixte » n'est qu'un état (une partie de la sélection seulement) : il ne se choisit pas.
        element = document.createElement('span');
        element.className = 'segment segment-state';
        element.textContent = text;
      }
      states[state] = element;
      group.append(element);
    }
    row.append(label, group);
    return { row, states };
  }

  private refresh(): void {
    if (this.current === 'proprietes') return this.buildParams();
    if (this.current === null || this.current === 'vue') return;
    const shapes = this.editor.selectedShapes();
    const empty = shapes.length === 0;
    for (const button of this.body.querySelectorAll<HTMLElement>('button')) setIdle(button, empty);
    if (this.current === 'aligner') {
      for (const button of this.body.querySelectorAll<HTMLElement>('button')) setIdle(button, shapes.length < 2);
    }
    // Couleur de la sélection cochée, état des bascules.
    const colors = new Set(shapes.filter((s) => !s.hole).map((s) => s.color.toLowerCase()));
    for (const [hex, button] of this.swatches) button.setAttribute('aria-pressed', String(colors.size === 1 && colors.has(hex)));
    for (const [tab, button] of Object.entries(this.tabButtons)) {
      setIdle(button, false);
      button.setAttribute('aria-pressed', String(this.tab === tab));
    }
    for (const [mode, button] of Object.entries(this.modeButtons)) {
      setIdle(button, false);
      button.setAttribute('aria-pressed', String(this.mode === mode));
    }
    if (this.transparentStates) {
      const count = shapes.filter((s) => s.transparent).length;
      const state = count === 0 ? 'off' : count === shapes.length ? 'on' : 'mixed';
      for (const [name, element] of Object.entries(this.transparentStates)) element.setAttribute('aria-pressed', String(!empty && name === state));
      this.transparentStates.mixed.hidden = state !== 'mixed';
    }
    if (this.multicolorStates) {
      const groups = shapes.filter((s) => s.kind === 'groupe');
      const on = groups.length > 0 && groups.every((s) => s.multicolore);
      for (const [name, button] of Object.entries(this.multicolorStates)) {
        setIdle(button, groups.length === 0);
        button.setAttribute('aria-pressed', String(groups.length > 0 && (name === 'on') === on));
      }
    }
    const hex = empty ? null : this.selectedColor();
    if (this.preview) {
      this.preview.style.background = hex ?? 'transparent';
      this.preview.textContent = hex ?? 'Aucune forme';
      this.preview.classList.toggle('dark', hex !== null && rgbToHsb(hexToRgb(hex)).b < 60);
    }
    if (this.channelValues.length > 0) {
      const rgb = hex ? hexToRgb(hex) : null;
      const hsb = rgb ? rgbToHsb(rgb) : null;
      const values = !rgb || !hsb ? ['—', '—', '—'] : this.mode === 'rgb' ? [rgb.r, rgb.g, rgb.b] : [hsb.h, hsb.s, hsb.b];
      this.channelValues.forEach((element, i) => (element.textContent = String(values[i])));
    }
    if (this.hexInput && document.activeElement !== this.hexInput) this.hexInput.value = hex ?? '';
  }
}
