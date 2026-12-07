import type * as THREE from 'three';
import type { Feedback } from '../core/editor';
import { generatorsUsed, type TcDesignFile, type TcIndexEntry, type ViewerMode } from '../core/tinkercad';
import { TinkercadViewer, type TinkercadDisplay, type TinkercadLibrary } from '../core/tinkercadViewer';
import { buildDesignObject, disposeObject } from '../view/tinkercadView';
import type { Viewport } from '../view/viewport';
import type { CommandBar } from './commandBar';

/**
 * Interface de la visionneuse Tinkercad : section de boutons, bandeau d'information
 * et liste des designs. Chaque bouton envoie la phrase que l'on dirait à voix haute.
 */
export class TinkercadPanel implements TinkercadDisplay {
  readonly viewer = new TinkercadViewer(this);
  private readonly picker: HTMLInputElement;
  private readonly info: HTMLElement;
  private readonly list: HTMLElement;
  private shown: THREE.Object3D | null = null;

  constructor(
    private readonly viewport: Viewport,
    private readonly commandBar: CommandBar,
    toolbar: HTMLElement,
    viewportRoot: HTMLElement,
  ) {
    this.picker = document.createElement('input');
    this.picker.type = 'file';
    this.picker.multiple = true;
    this.picker.webkitdirectory = true;
    this.picker.hidden = true;
    this.picker.addEventListener('change', () => this.readPicked());
    document.body.append(this.picker);

    this.info = document.createElement('section');
    this.info.className = 'tc-info';
    this.info.hidden = true;
    this.list = document.createElement('section');
    this.list.className = 'tc-list';
    this.list.hidden = true;
    this.list.setAttribute('aria-label', 'Designs Tinkercad');
    viewportRoot.append(this.info, this.list);

    toolbar.append(this.buildSection());
  }

  // --- TinkercadDisplay ---

  show(design: TcDesignFile, mode: ViewerMode): void {
    this.clear();
    const { object, ready } = buildDesignObject(design, mode);
    this.shown = object;
    this.viewport.setOverlay(object);
    void ready.then(({ computed, ignored, failed }) => {
      if (this.shown !== object || computed + failed === 0) return;
      this.viewport.setOverlay(object); // recadre avec les objets calculés
      const parts = [`${computed} objet${computed > 1 ? 's' : ''} calculé${computed > 1 ? 's' : ''} par Babiole`];
      if (ignored) parts.push(`${ignored} pièce${ignored > 1 ? 's' : ''} ignorée${ignored > 1 ? 's' : ''} (maillage non étanche)`);
      if (failed) parts.push(`${failed} calcul${failed > 1 ? 's' : ''} impossible${failed > 1 ? 's' : ''}, pièces affichées`);
      this.notify({ ok: failed === 0, message: parts.join(' · ') });
    });
  }

  hide(): void {
    this.clear();
    this.viewport.setOverlay(null);
  }

  requestLibrary(): void {
    this.picker.value = '';
    this.picker.click();
  }

  showList(visible: boolean): void {
    this.list.hidden = !visible;
    if (visible) this.renderList();
  }

  notify(feedback: Feedback): void {
    this.commandBar.notify(feedback);
  }

  changed(): void {
    this.renderInfo();
    this.navigation.hidden = !this.viewer.library;
    if (!this.list.hidden) this.renderList();
  }

  // --- Interface ---

  private navigation!: HTMLElement;

  private buildSection(): HTMLElement {
    const box = document.createElement('section');
    box.className = 'tool-section';
    const heading = document.createElement('h2');
    heading.textContent = 'Tinkercad';
    box.append(heading);

    const main = document.createElement('div');
    main.className = 'tool-grid';
    main.append(this.button('Ouvrir', '📂', 'ouvrir tinkercad'));
    box.append(main);

    this.navigation = document.createElement('div');
    this.navigation.className = 'tool-grid tc-nav';
    this.navigation.hidden = true;
    this.navigation.append(
      this.button('Liste', '☰', 'liste'),
      this.button('Précédent', '◀', 'précédent'),
      this.button('Suivant', '▶', 'suivant'),
      this.button('Pièces', '⧉', 'mode pièces'),
      this.button('Final', '◼', 'mode final'),
      this.button('Calculé', '⚙', 'mode calculé'),
      this.button('Fermer', '✕', 'fermer tinkercad'),
    );
    box.append(this.navigation);
    return box;
  }

  private button(text: string, icon: string, phrase: string): HTMLButtonElement {
    const button = document.createElement('button');
    button.type = 'button';
    button.className = 'tool';
    button.title = `Dire : « ${phrase} »`;
    button.innerHTML = `<span class="icon" aria-hidden="true">${icon}</span><span class="text"></span>`;
    button.querySelector('.text')!.textContent = text;
    // Le sélecteur de dossier exige un vrai clic : il est ouvert dans ce gestionnaire.
    button.addEventListener('click', () => this.commandBar.runPhrase(phrase));
    return button;
  }

  private renderList(): void {
    const library = this.viewer.library;
    this.list.replaceChildren();
    if (!library) return;
    const heading = document.createElement('h2');
    heading.textContent = `${library.index.length} designs : dites « design » et le numéro ou le nom`;
    const grid = document.createElement('div');
    grid.className = 'tc-list-grid';
    library.index.forEach((entry, i) => {
      const item = document.createElement('button');
      item.type = 'button';
      item.className = 'tc-list-item';
      if (i === this.viewer.position) item.classList.add('current');
      const number = document.createElement('span');
      number.className = 'tc-number';
      number.textContent = String(i + 1);
      const title = document.createElement('span');
      title.textContent = entry.titre;
      item.append(number, title);
      item.title = `Dire : « design ${i + 1} »`;
      item.addEventListener('click', () => this.commandBar.runPhrase(`design ${i + 1}`));
      grid.append(item);
    });
    this.list.append(heading, grid);
  }

  private renderInfo(): void {
    const { viewer } = this;
    const entry = viewer.current;
    this.info.hidden = !viewer.active || !entry;
    this.info.replaceChildren();
    if (!entry || !viewer.library) return;
    const title = document.createElement('h2');
    title.textContent = `${viewer.position + 1} / ${viewer.library.index.length} · ${entry.titre}`;
    const mode = document.createElement('p');
    mode.className = 'tc-mode';
    mode.textContent = {
      final: 'Mode final (objets calculés par Tinkercad, ou par Babiole quand ils manquent)',
      calcule: 'Mode calculé (tout recalculé par Babiole à partir des pièces)',
      pieces: 'Mode pièces (formes, trous en gris)',
    }[viewer.mode];
    this.info.append(title, mode);
    const design = viewer.design && viewer.design.id === entry.id ? viewer.design : null;
    if (!design) {
      const loading = document.createElement('p');
      loading.textContent = 'Chargement…';
      this.info.append(loading);
      return;
    }
    const uses = generatorsUsed(design.editor3d);
    const details = document.createElement('p');
    details.className = 'tc-generators';
    details.textContent = 'Formes : ' + uses.map((u) => `${u.nom} × ${u.nombre}`).join(', ');
    this.info.append(details);
  }

  private clear(): void {
    if (this.shown) disposeObject(this.shown);
    this.shown = null;
  }

  private async readPicked(): Promise<void> {
    const files = [...(this.picker.files ?? [])];
    try {
      const library = await libraryFromFiles(files);
      this.notify(this.viewer.setLibrary(library));
    } catch (error) {
      this.notify({ ok: false, message: error instanceof Error ? error.message : String(error) });
    }
  }
}

/** Bibliothèque lue depuis un dossier choisi par l'utilisateur. */
export async function libraryFromFiles(files: File[]): Promise<TinkercadLibrary> {
  const byPath = new Map<string, File>();
  for (const file of files) {
    // webkitRelativePath commence par le nom du dossier choisi : on l'enlève.
    const path = (file.webkitRelativePath || file.name).split('/').slice(1).join('/') || file.name;
    byPath.set(path, file);
  }
  const indexFile = byPath.get('index.json');
  if (!indexFile) {
    throw new Error("Ce dossier n'est pas une bibliothèque Tinkercad : index.json est introuvable");
  }
  const parsed = JSON.parse(await indexFile.text()) as { format?: string; designs?: TcIndexEntry[] };
  if (parsed.format !== 'babiole-tinkercad-bibliotheque' || !Array.isArray(parsed.designs)) {
    throw new Error("index.json n'est pas celui d'une bibliothèque Tinkercad");
  }
  const index = parsed.designs;
  return {
    index,
    async load(entry: TcIndexEntry): Promise<TcDesignFile> {
      const file = byPath.get(entry.fichier);
      if (!file) throw new Error(`fichier ${entry.fichier} absent du dossier`);
      const stream = file.stream().pipeThrough(new DecompressionStream('gzip'));
      return JSON.parse(await new Response(stream).text()) as TcDesignFile;
    },
  };
}
