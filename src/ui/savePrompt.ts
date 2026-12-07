import type { Editor } from '../core/editor';
import { phraseButton } from './buttons';
import type { CommandBar } from './commandBar';

/**
 * Question posée avant de quitter un design modifié : trois gros boutons, chacun relié
 * à la phrase que l'on peut dire (« enregistrer », « ne pas enregistrer », « rester »).
 */
export function buildSavePrompt(viewportRoot: HTMLElement, editor: Editor, commandBar: CommandBar): void {
  const panel = document.createElement('section');
  panel.className = 'save-prompt';
  panel.setAttribute('role', 'alertdialog');
  panel.hidden = true;
  const question = document.createElement('h2');
  const actions = document.createElement('div');
  actions.className = 'save-prompt-actions';
  actions.append(
    phraseButton(commandBar, { text: 'Enregistrer', icon: 'save', phrase: 'enregistrer', className: 'tool tool-wide' }),
    phraseButton(commandBar, { text: 'Ne pas enregistrer', icon: 'trash', phrase: 'ne pas enregistrer', className: 'tool tool-wide' }),
    phraseButton(commandBar, { text: 'Rester sur ce design', icon: 'close', phrase: 'rester', className: 'tool tool-wide' }),
  );
  panel.append(question, actions);
  viewportRoot.append(panel);

  editor.onPendingChange(() => {
    const pending = editor.pendingSwitch;
    panel.hidden = pending === null;
    if (!pending) return;
    const nom = editor.current?.nom ?? 'Design sans nom';
    question.textContent = `« ${nom} » a des modifications non enregistrées. Les enregistrer avant ${pending.label} ?`;
  });
}
