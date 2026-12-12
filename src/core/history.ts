import { SceneDocument, type Shape } from './document';

/**
 * Toute modification du document passe par une commande,
 * ce qui donne « annuler » et « rétablir » pour tout.
 */
export interface Command {
  /** Texte lu à l'utilisateur, par exemple « Ajout d'une boîte ». */
  readonly label: string;
  apply(doc: SceneDocument): void;
  revert(doc: SceneDocument): void;
}

export class History {
  private done: Command[] = [];
  private undone: Command[] = [];
  private listeners = new Set<() => void>();

  constructor(
    private readonly doc: SceneDocument,
    private readonly limit = 500,
  ) {}

  run(command: Command): void {
    command.apply(this.doc);
    this.done.push(command);
    if (this.done.length > this.limit) this.done.shift();
    this.undone = [];
    this.emit();
  }

  /** Oublie tout l'historique : chaque design a le sien, repris à zéro à l'ouverture. */
  clear(): void {
    this.done = [];
    this.undone = [];
    this.emit();
  }

  /**
   * La scène avant chacune des `limit` dernières commandes, de la plus ancienne à la plus
   * récente, retrouvée en les annulant sur une copie de la scène actuelle.
   */
  snapshots(current: readonly Shape[], limit: number): { label: string; before: Shape[] }[] {
    const copy = new SceneDocument();
    for (const shape of current) copy.insert(shape);
    const steps: { label: string; before: Shape[] }[] = [];
    for (const command of this.done.slice(-limit).reverse()) {
      try {
        command.revert(copy);
      } catch {
        break;
      }
      steps.unshift({ label: command.label, before: copy.all() });
    }
    return steps;
  }

  /** Reprend un historique enregistré (rouverture d'un design) ; rien à rétablir. */
  restore(commands: readonly Command[]): void {
    this.done = [...commands];
    this.undone = [];
    this.emit();
  }

  /** Dernière commande faite (sert de repère pour « modifié depuis l'enregistrement »). */
  get last(): Command | null {
    return this.done[this.done.length - 1] ?? null;
  }

  onChange(listener: () => void): () => void {
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  }

  private emit(): void {
    for (const listener of this.listeners) listener();
  }

  /** Renvoie la commande annulée, ou null s'il n'y a rien à annuler. */
  undo(): Command | null {
    const command = this.done.pop();
    if (!command) return null;
    command.revert(this.doc);
    this.undone.push(command);
    this.emit();
    return command;
  }

  redo(): Command | null {
    const command = this.undone.pop();
    if (!command) return null;
    command.apply(this.doc);
    this.done.push(command);
    this.emit();
    return command;
  }

  get canUndo(): boolean {
    return this.done.length > 0;
  }

  get canRedo(): boolean {
    return this.undone.length > 0;
  }
}
