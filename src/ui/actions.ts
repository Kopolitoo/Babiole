import type { Editor, Feedback } from '../core/editor';

/**
 * Exécute les actions des boutons et des raccourcis clavier, et affiche leur retour en bas
 * de la vue 3D. Chaque action reste une phrase (« cube 20 », « tourner z 45 »…) comprise par
 * le moteur (core/parser.ts) : c'est ce qui la rend testable et annulable.
 */
export class Actions {
  private readonly output: HTMLElement;

  constructor(private readonly editor: Editor) {
    this.output = document.querySelector<HTMLElement>('#command-output')!;
  }

  /** Lance l'action d'un bouton ou d'une touche. */
  runPhrase(phrase: string): void {
    this.show(this.editor.runText(phrase));
    this.releaseFocus();
  }

  /**
   * Après un clic, le bouton garderait le focus : Espace ou Entrée le relanceraient.
   * On le rend à la page pour que les raccourcis restent directs. Un champ de saisie
   * (nom du design, recherche, dimensions) garde le sien.
   */
  releaseFocus(): void {
    const active = document.activeElement;
    if (active instanceof HTMLInputElement && active.type !== 'checkbox') return;
    if (active instanceof HTMLElement && active !== document.body) active.blur();
  }

  /** Affiche un message arrivé plus tard (fin d'un chargement, par exemple). */
  notify(feedback: Feedback): void {
    this.show(feedback);
  }

  private show(feedback: Feedback): void {
    this.output.hidden = false;
    this.output.classList.toggle('error', !feedback.ok);
    this.output.replaceChildren();
    const message = document.createElement('div');
    message.className = 'message';
    message.textContent = feedback.message;
    this.output.append(message);
  }
}
