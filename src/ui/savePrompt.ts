import type { Editor } from '../core/editor';
import { phraseButton } from './buttons';
import type { Actions } from './actions';

/**
 * Question posée avant de quitter un design modifié : trois gros boutons, chacun relié
 * à la phrase que l'on peut dire (« enregistrer », « ne pas enregistrer », « rester »).
 */
export function buildSavePrompt(viewportRoot: HTMLElement, editor: Editor, actions: Actions): void {
  const panel = document.createElement('section');
  panel.className = 'save-prompt';
  panel.setAttribute('role', 'alertdialog');
  panel.hidden = true;
  const question = document.createElement('h2');
  const choices = document.createElement('div');
  choices.className = 'save-prompt-actions';
  choices.append(
    phraseButton(actions, { text: 'Enregistrer', icon: 'save', phrase: 'enregistrer', className: 'tool tool-wide' }),
    phraseButton(actions, { text: 'Ne pas enregistrer', icon: 'trash', phrase: 'ne pas enregistrer', className: 'tool tool-wide' }),
    phraseButton(actions, { text: 'Rester sur ce design', icon: 'close', phrase: 'rester', className: 'tool tool-wide' }),
  );
  panel.append(question, choices);
  viewportRoot.append(panel);

  editor.onPendingChange(() => {
    const pending = editor.pendingSwitch;
    panel.hidden = pending === null;
    if (!pending) return;
    const nom = editor.current?.nom ?? 'Design sans nom';
    question.textContent = `« ${nom} » a des modifications non enregistrées. Les enregistrer avant ${pending.label} ?`;
  });
}
