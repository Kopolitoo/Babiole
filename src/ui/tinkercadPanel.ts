import type * as THREE from 'three';
import type { Feedback } from '../core/editor';
import { generatorsUsed, type TcDesignFile, type ViewerMode } from '../core/tinkercad';
import { TinkercadViewer, type TinkercadDisplay } from '../core/tinkercadViewer';
import { buildDesignObject, disposeObject } from '../view/tinkercadView';
import type { Viewport } from '../view/viewport';
import { phraseButton } from './buttons';
import type { CommandBar } from './commandBar';
import type { IconName } from './icons';
import { importLibrary, restoreLibrary } from './tinkercadLibrary';

/**
 * Interface de la visionneuse Tinkercad : boutons dans la barre du haut et bandeau
 * d'information sur la vue 3D. La liste des designs est dans la page des designs.
 * Chaque bouton envoie la phrase que l'on dirait à voix haute.
 */
export class TinkercadPanel implements TinkercadDisplay {
  readonly viewer = new TinkercadViewer(this);
  private readonly picker: HTMLInputElement;
  private readonly info: HTMLElement;
  private shown: THREE.Object3D | null = null;
  private readonly navigation = document.createElement('div');
  private readonly modeButtons = new Map<ViewerMode, HTMLButtonElement>();

  constructor(
    private readonly viewport: Viewport,
    private readonly commandBar: CommandBar,
    topbarSlot: HTMLElement,
    viewportRoot: HTMLElement,
    private readonly openList: () => void,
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

    // La sauvegarde importée lors d'un lancement précédent est reprise sans rouvrir le dossier.
    void restoreLibrary().then((library) => {
      if (library && !this.viewer.library) this.viewer.setLibrary(library, true);
    });

    const b = (text: string, icon: IconName, phrase: string) => phraseButton(commandBar, { text, icon, phrase });
    this.navigation.className = 'top-group';
    this.navigation.hidden = true;
    const modes: [ViewerMode, string, IconName, string][] = [
      ['pieces', 'Pièces', 'pieces', 'mode pièces'],
      ['final', 'Final', 'final', 'mode final'],
      ['calcule', 'Calculé', 'gear', 'mode calculé'],
    ];
    this.navigation.append(b('Liste', 'list', 'liste'), b('Précédent', 'previous', 'précédent'), b('Suivant', 'next', 'suivant'));
    for (const [mode, text, icon, phrase] of modes) {
      const button = b(text, icon, phrase);
      this.modeButtons.set(mode, button);
      this.navigation.append(button);
    }
    this.navigation.append(b('Fermer', 'close', 'fermer tinkercad'));
    topbarSlot.append(this.navigation);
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
    if (visible) this.openList();
  }

  notify(feedback: Feedback): void {
    this.commandBar.notify(feedback);
  }

  changed(): void {
    this.renderInfo();
    // Les boutons de la visionneuse n'apparaissent que pendant qu'elle est ouverte.
    this.navigation.hidden = !this.viewer.active;
    for (const [mode, button] of this.modeButtons) {
      button.setAttribute('aria-pressed', String(this.viewer.active && mode === this.viewer.mode));
    }
    this.onChanged();
  }

  // --- Interface ---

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
      if (files.length === 0) return;
      this.notify({ ok: true, message: `Copie de la sauvegarde Tinkercad dans Babiole (${files.length} fichiers)…` });
      const { library, kept } = await importLibrary(files);
      const feedback = this.viewer.setLibrary(library);
      this.notify({
        ...feedback,
        message: kept
          ? `${feedback.message} Elle est copiée dans Babiole : inutile de rouvrir le dossier la prochaine fois.`
          : `${feedback.message} (copie dans Babiole impossible : il faudra rouvrir le dossier au prochain lancement)`,
      });
    } catch (error) {
      this.notify({ ok: false, message: error instanceof Error ? error.message : String(error) });
    }
  }
}
