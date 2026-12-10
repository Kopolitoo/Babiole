import { PALETTE } from '../core/colors';
import type { Editor, Feedback } from '../core/editor';
import type { ToolName } from '../core/parser';
import type { Actions } from './actions';
import { phraseButton, setIdle } from './buttons';
import { ALIGN_BUTTONS, MIRROR_BUTTONS, VIEW_LEVELS } from './toolKeys';

const TITLES: Record<ToolName, string> = { couleurs: 'Couleurs', aligner: 'Aligner', miroir: 'Mettre en miroir', vue: 'Direction de la vue' };
const HINTS: Record<ToolName, string> = {
  couleurs: 'Couleur unie de la sélection. Échap ferme.',
  aligner: 'Aligne les formes sélectionnées (au moins deux) sur leur encombrement commun. Touches 1 à 9, Échap ferme.',
  miroir: 'Retourne la sélection autour de son centre. Touches X, Y, Z, Échap ferme.',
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
  private transparentButton: HTMLButtonElement | null = null;
  private multicolorButton: HTMLButtonElement | null = null;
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

  onChange(listener: () => void): void {
    this.listeners.add(listener);
  }

  show(tool: ToolName | null, toggle = false): Feedback {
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

  private build(tool: ToolName): void {
    this.swatches.clear();
    this.transparentButton = null;
    this.multicolorButton = null;
    this.body.className = `tool-panel-body ${tool}`;
    this.body.replaceChildren();
    if (tool === 'couleurs') {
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
      const options = document.createElement('div');
      options.className = 'tool-panel-options';
      this.transparentButton = phraseButton(this.actions, { text: 'Transparent', phrase: 'basculer transparent', className: 'tool tool-wide toggle', shortcut: 'T' });
      this.multicolorButton = phraseButton(this.actions, { text: 'Multicolore', phrase: 'basculer multicolore', className: 'tool tool-wide toggle', shortcut: 'U' });
      options.append(this.transparentButton, this.multicolorButton);
      this.body.append(grid, options);
    } else if (tool === 'vue') {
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

  private refresh(): void {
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
    if (this.transparentButton) this.transparentButton.setAttribute('aria-pressed', String(!empty && shapes.every((s) => s.transparent)));
    if (this.multicolorButton) {
      const groups = shapes.filter((s) => s.kind === 'groupe');
      setIdle(this.multicolorButton, groups.length === 0);
      this.multicolorButton.setAttribute('aria-pressed', String(groups.length > 0 && groups.every((s) => s.multicolore)));
    }
  }
}
