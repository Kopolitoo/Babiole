import type * as THREE from 'three';
import type { Feedback } from '../core/editor';
import { generatorsUsed, type TcDesignFile, type TcIndexEntry, type ViewerMode } from '../core/tinkercad';
import { TinkercadViewer, type TinkercadDisplay, type TinkercadLibrary } from '../core/tinkercadViewer';
import { buildDesignObject, disposeObject } from '../view/tinkercadView';
import type { Viewport } from '../view/viewport';
import { phraseButton } from './buttons';
import type { CommandBar } from './commandBar';
import type { IconName } from './icons';
import type { Library } from './library';

/**
 * Interface de la visionneuse Tinkercad : boutons dans la barre du haut, bandeau
 * d'information sur la vue 3D et liste des designs dans la bibliothèque de droite.
 * Chaque bouton envoie la phrase que l'on dirait à voix haute.
 */
export class TinkercadPanel implements TinkercadDisplay {
  readonly viewer = new TinkercadViewer(this);
  private readonly picker: HTMLInputElement;
  private readonly info: HTMLElement;
  private readonly list: HTMLElement;
  private shown: THREE.Object3D | null = null;
  private readonly navigation = document.createElement('div');
  private readonly closeButton: HTMLButtonElement;
  private readonly modeButtons = new Map<ViewerMode, HTMLButtonElement>();

  constructor(
    private readonly viewport: Viewport,
    private readonly commandBar: CommandBar,
    topbarSlot: HTMLElement,
    viewportRoot: HTMLElement,
    private readonly library: Library,
    private readonly onChanged: () => void,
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
    viewportRoot.append(this.info);
    this.list = library.designs;
    this.renderList();

    const b = (text: string, icon: IconName, phrase: string) => phraseButton(commandBar, { text, icon, phrase });
    this.navigation.className = 'top-group';
    this.navigation.hidden = true;
    const modes: [ViewerMode, string, IconName, string][] = [
      ['pieces', 'Pièces', 'pieces', 'mode pièces'],
      ['final', 'Final', 'final', 'mode final'],
      ['calcule', 'Calculé', 'gear', 'mode calculé'],
    ];
    this.navigation.append(b('Précédent', 'previous', 'précédent'), b('Suivant', 'next', 'suivant'));
    for (const [mode, text, icon, phrase] of modes) {
      const button = b(text, icon, phrase);
      this.modeButtons.set(mode, button);
      this.navigation.append(button);
    }
    this.closeButton = b('Fermer', 'close', 'fermer tinkercad');
    this.navigation.append(this.closeButton);
    // Le sélecteur de dossier exige un vrai clic : la phrase l'ouvre dans ce même gestionnaire.
    topbarSlot.append(b('Designs', 'folder', 'ouvrir tinkercad'), this.navigation);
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
    if (visible) this.library.showLibrary(true, 'designs');
  }

  notify(feedback: Feedback): void {
    this.commandBar.notify(feedback);
  }

  changed(): void {
    this.renderInfo();
    this.renderList();
    this.navigation.hidden = !this.viewer.library;
    this.closeButton.hidden = !this.viewer.active;
    for (const [mode, button] of this.modeButtons) {
      button.setAttribute('aria-pressed', String(this.viewer.active && mode === this.viewer.mode));
    }
    this.onChanged();
  }

  // --- Interface ---

  private renderList(): void {
    const library = this.viewer.library;
    this.list.replaceChildren();
    if (!library) {
      const help = document.createElement('p');
      help.className = 'lib-help';
      help.textContent =
        'Ouvrez le dossier de votre sauvegarde Tinkercad pour parcourir vos designs. Dites « ouvrir tinkercad ».';
      this.list.append(help, phraseButton(this.commandBar, { text: 'Ouvrir une sauvegarde', icon: 'folder', phrase: 'ouvrir tinkercad', className: 'tool tool-wide' }));
      return;
    }
    const heading = document.createElement('p');
    heading.className = 'lib-help';
    heading.textContent = `${library.index.length} designs : dites « design » et le numéro ou le nom`;
    const grid = document.createElement('div');
    grid.className = 'tc-list-grid';
    library.index.forEach((entry, i) => {
      const item = document.createElement('button');
      item.type = 'button';
      item.className = 'tc-list-item';
      if (i === this.viewer.position) {
        item.classList.add('current');
        item.setAttribute('aria-current', 'true');
      }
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
    this.list.querySelector('.current')?.scrollIntoView({ block: 'nearest' });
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
