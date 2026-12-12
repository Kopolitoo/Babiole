import { groupsReady } from '../view/groupGeometry';
import { geometryOf } from '../view/shapeGeometry';
import type { DesignsTab, PageOp } from '../core/designs';
import type { Editor, Feedback, PageControl } from '../core/editor';
import { normalize } from '../core/parser';
import type { TcIndexEntry } from '../core/tinkercad';
import type { DesignLibrary } from './storage';
import type { TinkercadViewer } from '../core/tinkercadViewer';
import { disposeMaterials, shapesObject, thumbnailRenderer } from '../view/thumbnails';
import { buildDesignObject, disposeObject } from '../view/tinkercadView';
import { phraseButton } from './buttons';
import type { Actions } from './actions';
import { ICONS } from './icons';
import { idbGet, idbPut } from './storage';

/** Une carte de la page : un design Babiole ou un design de la sauvegarde Tinkercad. */
interface Card {
  /** Numéro dit pour l'ouvrir (« ouvrir 12 ») ; pour Tinkercad, celui de « design 12 ». */
  number: number;
  /** Design Babiole (pour le supprimer). */
  id?: string;
  title: string;
  details: string;
  /** Clé de la vignette en cache (change quand le design change). */
  thumbKey: string;
  thumbnail: () => Promise<string | null>;
  open: () => Feedback;
}

const THUMB_SIZE = 220;
const CARD_MIN_WIDTH = 240;
const CARD_HEIGHT = 280;
const DATE = new Intl.DateTimeFormat('fr-FR', { day: 'numeric', month: 'long', year: 'numeric', hour: '2-digit', minute: '2-digit' });

/**
 * Page plein écran pour parcourir les designs, comme le tableau de bord de Tinkercad :
 * un onglet pour les designs Babiole enregistrés, un pour la sauvegarde Tinkercad importée.
 * De grandes cartes numérotées, par pages (pas de défilement à viser au regard).
 */
export class DesignsPage implements PageControl {
  private readonly root = document.createElement('section');
  private readonly grid = document.createElement('div');
  private readonly status = document.createElement('p');
  private readonly searchInfo = document.createElement('div');
  /** Champ de recherche : le tri se fait à chaque lettre tapée. */
  private readonly searchField = document.createElement('input');
  private readonly pageInfo = document.createElement('span');
  private readonly tabButtons = new Map<DesignsTab, HTMLButtonElement>();
  private readonly importButton: HTMLButtonElement;
  private readonly folderInfo = document.createElement('p');
  /** Dossier des designs sur le disque (absent : designs dans le navigateur). */
  library: DesignLibrary | null = null;
  private readonly previousButton: HTMLButtonElement;
  private readonly nextButton: HTMLButtonElement;
  private tab: DesignsTab | null = null;
  private query = '';
  private first = 0;
  private perPage = 12;
  private ticket = 0;
  private readonly thumbs = new Map<string, string>();

  constructor(
    host: HTMLElement,
    private readonly editor: Editor,
    private readonly viewer: TinkercadViewer,
    private readonly actions: Actions,
  ) {
    this.root.className = 'designs-page';
    this.root.hidden = true;
    this.root.setAttribute('aria-label', 'Designs');

    const head = document.createElement('header');
    head.className = 'page-head';
    const title = document.createElement('h1');
    title.textContent = 'Designs';
    const tabs = document.createElement('div');
    tabs.className = 'page-tabs';
    tabs.setAttribute('role', 'tablist');
    for (const [tab, text, phrase] of [
      ['babiole', 'Mes designs Babiole', 'mes designs'],
      ['tinkercad', 'Sauvegarde Tinkercad', 'onglet tinkercad'],
    ] as const) {
      const button = phraseButton(actions, { text, phrase, className: 'page-tab' });
      button.setAttribute('role', 'tab');
      this.tabButtons.set(tab, button);
      tabs.append(button);
    }
    this.searchInfo.className = 'search-info';
    this.searchField.type = 'search';
    this.searchField.className = 'design-name search-field';
    this.searchField.placeholder = 'Chercher un design (Ctrl+F)';
    this.searchField.setAttribute('aria-label', 'Chercher un design');
    this.searchField.spellcheck = false;
    this.searchField.addEventListener('input', () => {
      this.query = this.searchField.value.trim();
      this.first = 0;
      this.render();
    });
    this.searchField.addEventListener('keydown', (event) => {
      if (event.key === 'Enter') this.searchField.blur();
    });
    const spacer = document.createElement('div');
    spacer.className = 'spacer';
    // Le sélecteur de dossier exige un vrai clic : la phrase l'ouvre dans ce même gestionnaire.
    this.importButton = phraseButton(actions, { text: 'Importer une sauvegarde', icon: 'folder', phrase: 'importer tinkercad' });
    head.append(
      title,
      tabs,
      this.searchField,
      this.searchInfo,
      spacer,
      phraseButton(actions, { text: 'Nouveau design', icon: 'plus', phrase: 'nouveau design' }),
      phraseButton(actions, { text: 'Dossier', icon: 'folder', phrase: 'ouvrir dossier designs' }),
      phraseButton(actions, { text: 'Changer de dossier', icon: 'edit', phrase: 'changer dossier designs' }),
      this.importButton,
      phraseButton(actions, { text: 'Éditeur', icon: 'close', phrase: 'éditeur' }),
    );

    this.folderInfo.className = 'page-folder';
    this.status.className = 'page-status';
    this.grid.className = 'page-grid';

    const nav = document.createElement('footer');
    nav.className = 'page-nav';
    this.previousButton = phraseButton(actions, { text: 'Page précédente', icon: 'previous', phrase: 'page précédente', className: 'tool tool-wide' });
    this.nextButton = phraseButton(actions, { text: 'Page suivante', icon: 'next', phrase: 'page suivante', className: 'tool tool-wide' });
    this.pageInfo.className = 'page-info';
    nav.append(this.previousButton, this.pageInfo, this.nextButton);

    // Suppression d'un design : deux confirmations, avec des boutons et les touches Entrée / Échap.
    const prompt = document.createElement('section');
    prompt.className = 'save-prompt delete-prompt';
    prompt.setAttribute('role', 'alertdialog');
    prompt.hidden = true;
    const question = document.createElement('h2');
    const confirm = phraseButton(actions, { text: 'Confirmer', icon: 'trash', phrase: 'confirmer suppression', className: 'tool tool-wide danger', shortcut: 'Entrée' });
    const cancel = phraseButton(actions, { text: 'Annuler', icon: 'close', phrase: 'annuler suppression', className: 'tool tool-wide', shortcut: 'Échap' });
    const choices = document.createElement('div');
    choices.className = 'save-prompt-actions';
    choices.append(confirm, cancel);
    prompt.append(question, choices);
    editor.onPendingChange(() => {
      const pending = editor.pendingDelete;
      prompt.hidden = pending === null;
      if (!pending) return;
      question.textContent = pending.stage === 1
        ? `Supprimer le design « ${pending.nom} » ?`
        : `Dernière confirmation : « ${pending.nom} » sera effacé définitivement, sans retour possible.`;
      confirm.querySelector('.text')!.textContent = pending.stage === 1 ? 'Oui, supprimer' : 'Supprimer définitivement';
    });

    this.root.append(head, this.folderInfo, this.status, this.grid, nav, prompt);
    host.append(this.root);

    new ResizeObserver(() => {
      if (this.isOpen && this.measure()) this.render();
    }).observe(this.grid);
    editor.onCurrentChange(() => {
      if (this.isOpen) this.render();
    });
  }

  /** Ctrl+F : place le curseur dans le champ de recherche. */
  focusSearch(): void {
    this.searchField.focus();
    this.searchField.select();
  }

  get isOpen(): boolean {
    return !this.root.hidden;
  }

  private setOpen(open: boolean): void {
    this.root.hidden = !open;
    document.body.classList.toggle('page-open', open);
    if (!open) this.ticket++; // arrête le calcul des vignettes
  }

  /** Après l'import d'une sauvegarde, ou un enregistrement : rafraîchit si la page est visible. */
  refresh(): void {
    if (this.isOpen) this.render();
  }

  run(op: PageOp): Feedback {
    switch (op.kind) {
      case 'open': {
        const tab = op.tab ?? this.tab ?? (this.editor.store?.list().length || !this.viewer.library ? 'babiole' : 'tinkercad');
        if (tab !== this.tab) {
          this.query = '';
          this.first = 0;
        }
        this.tab = tab;
        this.setOpen(true);
        this.measure();
        this.render();
        // Des fichiers ont pu être ajoutés ou changés dans le dossier à côté de Babiole.
        if (tab === 'babiole') void this.library?.reload().then(() => this.refresh(), () => undefined);
        const count = this.cards().length;
        return {
          ok: true,
          message: tab === 'babiole'
            ? `Mes designs Babiole : ${count}`
            : this.viewer.library
              ? `Sauvegarde Tinkercad : ${count} designs`
              : 'Aucune sauvegarde Tinkercad importée : bouton Importer une sauvegarde',
        };
      }
      case 'close':
        if (!this.isOpen) return { ok: false, message: 'La page des designs est déjà fermée' };
        this.setOpen(false);
        return { ok: true, message: "Retour à l'éditeur" };
      case 'next':
      case 'previous': {
        if (!this.isOpen) return { ok: false, message: 'Ouvrez d’abord la page des designs (Ctrl+O)' };
        const total = this.cards().length;
        const target = this.first + (op.kind === 'next' ? this.perPage : -this.perPage);
        if (target < 0 || target >= total) {
          return { ok: false, message: op.kind === 'next' ? 'Vous êtes à la dernière page' : 'Vous êtes à la première page' };
        }
        this.first = target;
        this.render();
        return { ok: true, message: this.pageText(total) };
      }
      case 'search': {
        if (!this.isOpen) this.run({ kind: 'open' });
        this.query = op.query;
        this.first = 0;
        this.render();
        const count = this.cards().length;
        if (!op.query) return { ok: true, message: `Tous les designs : ${count}` };
        return { ok: count > 0, message: count ? `${count} design${count > 1 ? 's' : ''} pour « ${op.query} »` : `Aucun design pour « ${op.query} »` };
      }
      case 'delete': {
        if (!this.isOpen || this.tab !== 'babiole') this.run({ kind: 'open', tab: 'babiole' });
        const card = this.babioleCards().find((c) => c.number === op.number);
        if (!card?.id) return { ok: false, message: `Pas de design Babiole numéro ${op.number}` };
        return this.editor.requestDelete(card.id);
      }
      case 'folder':
        return this.folder(op.op);
      case 'pick': {
        if (!this.isOpen) this.run({ kind: 'open' });
        const card = this.allCards().find((c) => c.number === op.number);
        if (!card) return { ok: false, message: `Pas de design numéro ${op.number} dans cet onglet` };
        this.setOpen(false);
        return card.open();
      }
    }
  }

  /** Dossier des designs : l'ouvrir dans l'Explorateur, ou en choisir un autre (fenêtre Windows). */
  private folder(op: 'open' | 'change'): Feedback {
    const library = this.library;
    if (!library?.folder) return { ok: false, message: 'Les designs sont dans le navigateur : lancez Babiole avec Lancer-Babiole.bat pour les ranger dans un dossier' };
    if (op === 'open') {
      library.openFolder();
      return { ok: true, message: `Dossier des designs : ${library.folder}` };
    }
    void library
      .chooseFolder()
      .then(async (folder) => {
        if (!folder || folder === library.folder) return this.actions.notify({ ok: true, message: `Dossier inchangé : ${library.folder}` });
        await library.moveTo(folder);
        this.refresh();
        this.actions.notify({ ok: true, message: `Designs maintenant dans ${folder} (copiés depuis l’ancien dossier, qui reste intact)` });
      })
      .catch((error: unknown) => this.actions.notify({ ok: false, message: `Changement de dossier impossible : ${error instanceof Error ? error.message : String(error)}` }));
    return { ok: true, message: 'Choisissez le nouveau dossier dans la fenêtre Windows…' };
  }

  // --- Cartes ---

  private allCards(): Card[] {
    return this.tab === 'tinkercad' ? this.tinkercadCards() : this.babioleCards();
  }

  private cards(): Card[] {
    const words = normalize(this.query).split(' ').filter(Boolean);
    const all = this.allCards();
    if (words.length === 0) return all;
    return all.filter((card) => {
      const title = normalize(card.title);
      return words.every((w) => title.includes(w));
    });
  }

  private babioleCards(): Card[] {
    const store = this.editor.store;
    if (!store) return [];
    return store.list().map((summary, i) => ({
      number: i + 1,
      id: summary.id,
      title: summary.nom,
      details: `${summary.nombre} forme${summary.nombre > 1 ? 's' : ''} · ${formatDate(summary.modifie) ?? ''}`,
      thumbKey: `b:${summary.id}:${summary.modifie}`,
      thumbnail: async () => {
        const design = store.load(summary.id);
        if (!design) return null;
        await groupsReady(design.formes, geometryOf);
        const object = shapesObject(design.formes);
        const image = thumbnailRenderer().render(object, THUMB_SIZE);
        disposeMaterials(object);
        return image;
      },
      open: () => this.editor.openSaved(summary.id),
    }));
  }

  private tinkercadCards(): Card[] {
    const library = this.viewer.library;
    if (!library) return [];
    return library.index.map((entry: TcIndexEntry, i) => ({
      number: i + 1,
      title: entry.titre,
      details: formatDate(entry.mtime) ?? `${entry.nbNoeuds} formes`,
      thumbKey: `tc:${entry.id}:${entry.mtime ?? ''}`,
      thumbnail: async () => {
        const design = await library.load(entry);
        const { object, ready } = buildDesignObject(design, 'final');
        await ready;
        const image = thumbnailRenderer().render(object, THUMB_SIZE);
        disposeObject(object);
        return image;
      },
      open: () => this.viewer.goTo(i),
    }));
  }

  // --- Affichage ---

  /** Combien de cartes tiennent sans défilement. Renvoie true si ce nombre a changé. */
  private measure(): boolean {
    const { clientWidth: width, clientHeight: height } = this.grid;
    if (width === 0 || height === 0) return false;
    const columns = Math.max(1, Math.floor((width + 12) / (CARD_MIN_WIDTH + 12)));
    const rows = Math.max(1, Math.floor((height + 12) / (CARD_HEIGHT + 12)));
    const perPage = columns * rows;
    if (perPage === this.perPage) return false;
    this.perPage = perPage;
    this.first = Math.floor(this.first / perPage) * perPage;
    this.grid.style.setProperty('--columns', String(columns));
    this.grid.style.setProperty('--rows', String(rows));
    return true;
  }

  private pageText(total: number): string {
    const pages = Math.max(1, Math.ceil(total / this.perPage));
    const page = Math.floor(this.first / this.perPage) + 1;
    return `Page ${page} sur ${pages} · ${total} design${total > 1 ? 's' : ''}`;
  }

  private render(): void {
    const ticket = ++this.ticket;
    for (const [tab, button] of this.tabButtons) button.setAttribute('aria-selected', String(tab === this.tab));
    this.importButton.hidden = this.tab !== 'tinkercad';

    if (document.activeElement !== this.searchField) this.searchField.value = this.query;
    this.searchInfo.replaceChildren();
    if (this.query) {
      this.searchInfo.append(phraseButton(this.actions, { text: 'Tout afficher', icon: 'close', phrase: 'tout afficher' }));
    }

    const cards = this.cards();
    const shown = cards.slice(this.first, this.first + this.perPage);
    const folder = this.tab === 'babiole' ? this.library?.folder : null;
    this.folderInfo.textContent = folder ? `Dossier des designs : ${folder}` : '';
    this.folderInfo.hidden = !folder;
    this.status.textContent = this.emptyText(cards.length);
    this.status.hidden = this.status.textContent === '';
    this.pageInfo.textContent = cards.length ? this.pageText(cards.length) : '';
    this.previousButton.classList.toggle('idle', this.first === 0);
    this.nextButton.classList.toggle('idle', this.first + this.perPage >= cards.length);

    this.grid.replaceChildren(...shown.map((card) => this.cardElement(card)));
    void this.loadThumbnails(shown, ticket);
  }

  private emptyText(count: number): string {
    if (count > 0) return '';
    if (this.query) return `Aucun design ne correspond à « ${this.query} ». Bouton Tout afficher pour revenir à la liste complète.`;
    if (this.tab === 'tinkercad') {
      return 'Aucune sauvegarde Tinkercad importée. Cliquez « Importer une sauvegarde », puis choisissez le dossier de la bibliothèque. Babiole la garde ensuite : inutile de la rouvrir à chaque lancement.';
    }
    return 'Aucun design Babiole enregistré. Dans l’éditeur, donnez un nom au design en haut, puis Enregistrer (Ctrl+S).';
  }

  private cardElement(card: Card): HTMLElement {
    const button = document.createElement('button');
    button.type = 'button';
    button.className = 'design-card';
    button.title = `Ouvrir « ${card.title} »`;
    button.dataset.thumb = card.thumbKey;
    const current = this.tab === 'babiole' && this.editor.current && card.thumbKey.startsWith(`b:${this.editor.current.id}:`);
    const tinkercadCurrent = this.tab === 'tinkercad' && this.viewer.active && this.viewer.position === card.number - 1;
    if (current || tinkercadCurrent) button.classList.add('current');

    const number = document.createElement('span');
    number.className = 'card-number';
    number.textContent = String(card.number);
    const picture = document.createElement('div');
    picture.className = 'card-picture';
    const cached = this.thumbs.get(card.thumbKey);
    if (cached) picture.append(image(cached));
    else picture.innerHTML = `<span class="card-loading">${ICONS.cube}</span>`;
    const title = document.createElement('span');
    title.className = 'card-title';
    title.textContent = card.title;
    const details = document.createElement('span');
    details.className = 'card-details';
    details.textContent = card.details;
    button.append(number, picture, title, details);
    button.addEventListener('click', () => this.actions.runPhrase(`ouvrir ${card.number}`));
    if (!card.id) return button;
    // Design Babiole : petit bouton Supprimer dans le coin (deux confirmations ensuite).
    const wrap = document.createElement('div');
    wrap.className = 'design-card-wrap';
    const remove = phraseButton(this.actions, { text: '', icon: 'trash', phrase: `supprimer design ${card.number}`, className: 'tool card-delete' });
    remove.setAttribute('aria-label', `Supprimer « ${card.title} »`);
    wrap.append(button, remove);
    return wrap;
  }

  /** Vignettes de la page visible, une à la fois ; mises en cache dans le navigateur. */
  private async loadThumbnails(cards: Card[], ticket: number): Promise<void> {
    for (const card of cards) {
      if (ticket !== this.ticket) return;
      if (this.thumbs.has(card.thumbKey)) continue;
      let url: string | null | undefined = await idbGet<string>('vignettes', card.thumbKey).catch(() => undefined);
      if (!url) {
        url = await card.thumbnail().catch(() => null);
        if (url) void idbPut('vignettes', card.thumbKey, url).catch(() => undefined);
      }
      if (!url) continue;
      this.thumbs.set(card.thumbKey, url);
      const picture = this.grid.querySelector(`[data-thumb="${CSS.escape(card.thumbKey)}"] .card-picture`);
      picture?.replaceChildren(image(url));
    }
  }
}

/**
 * Date lisible. Tinkercad donne des nanosecondes depuis 1970 (« 1795626312532000000 »),
 * Babiole une date ISO. Renvoie null si la date est illisible.
 */
function formatDate(value: string | undefined): string | null {
  if (!value) return null;
  let date: Date;
  if (/^\d+$/.test(value)) {
    let n = Number(value);
    if (n > 1e17) n /= 1e6; // nanosecondes
    else if (n > 1e14) n /= 1e3; // microsecondes
    date = new Date(n);
  } else {
    date = new Date(value);
  }
  return Number.isNaN(date.getTime()) ? null : DATE.format(date);
}

function image(url: string): HTMLImageElement {
  const img = document.createElement('img');
  img.src = url;
  img.alt = '';
  return img;
}
