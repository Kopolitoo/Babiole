import type { Actions } from './actions';
import { ICONS, type IconName } from './icons';
import { shortcutLabel } from './shortcuts';

export interface PhraseButtonSpec {
  /** Texte visible sous l'icône. */
  text: string;
  icon?: IconName;
  /** Action envoyée au moteur (core/parser.ts), par exemple « tourner z 45 ». */
  phrase: string | (() => string);
  className?: string;
  /** Touche affichée dans l'infobulle, quand elle ne se déduit pas de la phrase. */
  shortcut?: string;
}

/** Bouton d'action ; son infobulle rappelle son nom et sa touche. */
export function phraseButton(actions: Actions, spec: PhraseButtonSpec): HTMLButtonElement {
  const button = document.createElement('button');
  button.type = 'button';
  button.className = spec.className ?? 'tool';
  if (spec.icon) {
    const icon = document.createElement('span');
    icon.className = 'icon';
    icon.innerHTML = ICONS[spec.icon];
    button.append(icon);
  }
  const text = document.createElement('span');
  text.className = 'text';
  text.textContent = spec.text;
  button.append(text);
  const phraseOf = () => (typeof spec.phrase === 'function' ? spec.phrase() : spec.phrase);
  const refreshTitle = () => {
    const key = spec.shortcut ?? shortcutLabel(phraseOf());
    const name = spec.text || button.getAttribute('aria-label') || '';
    button.title = key ? `${name} · Touche : ${key}` : name;
  };
  refreshTitle();
  button.addEventListener('pointerenter', refreshTitle);
  button.addEventListener('click', () => actions.runPhrase(phraseOf()));
  return button;
}

/** Bouton grisé quand il n'a rien à faire ; il reste cliquable et explique pourquoi. */
export function setIdle(button: HTMLElement, idle: boolean): void {
  button.classList.toggle('idle', idle);
}

export function group(className: string, ...children: HTMLElement[]): HTMLElement {
  const box = document.createElement('div');
  box.className = className;
  box.append(...children);
  return box;
}
