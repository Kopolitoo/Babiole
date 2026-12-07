import type { CommandBar } from './commandBar';
import { ICONS, type IconName } from './icons';
import { shortcutLabel } from './shortcuts';

export interface PhraseButtonSpec {
  /** Texte visible : Dragon vise le bouton par ce nom (« cliquer Annuler »). */
  text: string;
  icon?: IconName;
  /** Phrase envoyée, la même que l'on dirait à voix haute. */
  phrase: string | (() => string);
  className?: string;
  /** Touche affichée dans l'infobulle, quand elle ne se déduit pas de la phrase. */
  shortcut?: string;
}

/**
 * Bouton qui exécute une phrase de la barre de commande.
 * L'infobulle montre la phrase, pour apprendre les commandes vocales.
 */
export function phraseButton(commandBar: CommandBar, spec: PhraseButtonSpec): HTMLButtonElement {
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
    button.title = `Dire : « ${phraseOf()} »${key ? ` · Touche : ${key}` : ''}`;
  };
  refreshTitle();
  button.addEventListener('pointerenter', refreshTitle);
  button.addEventListener('click', () => commandBar.runPhrase(phraseOf()));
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
