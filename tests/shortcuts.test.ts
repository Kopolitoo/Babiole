import { describe, expect, it } from 'vitest';
import { parse } from '../src/core/parser';
import { findShortcut, shortcutLabel, type ShortcutContext } from '../src/ui/shortcuts';

const ctx: ShortcutContext = { viewerActive: false, pageOpen: false, hasSelection: false, pendingQuestion: false, angle: 45 };
const key = (k: string, extra: Partial<KeyboardEvent> = {}) =>
  ({ key: k, code: '', ctrlKey: false, metaKey: false, altKey: false, shiftKey: false, ...extra }) as KeyboardEvent;

describe('raccourcis clavier', () => {
  it('relie les touches de Tinkercad aux phrases', () => {
    expect(findShortcut(key('f'), ctx)?.phrase).toBe('cadrer');
    expect(findShortcut(key('F', { shiftKey: true }), ctx)?.phrase).toBe('cadrer');
    expect(findShortcut(key('s', { ctrlKey: true }), ctx)?.phrase).toBe('enregistrer');
    expect(findShortcut(key('s'), ctx)?.phrase).toBe('solide');
    expect(findShortcut(key('z', { ctrlKey: true, shiftKey: true }), ctx)?.phrase).toBe('rétablir');
    expect(findShortcut(key('&', { code: 'Digit1' }), ctx)?.phrase).toBe('vue dessus'); // AZERTY
    expect(findShortcut(key('x'), ctx)).toBeNull();
    expect(findShortcut(key('r'), ctx)?.phrase).toBe('tourner z 45');
    expect(findShortcut(key('R', { shiftKey: true }), ctx)?.phrase).toBe('tourner z -45');
    expect(parse('tourner z -45').ok).toBe(true);
  });

  it('Échap dépend du contexte', () => {
    expect(findShortcut(key('Escape'), ctx)?.phrase).toBeNull();
    expect(findShortcut(key('Escape'), { ...ctx, hasSelection: true })?.phrase).toBe('aucun');
    expect(findShortcut(key('Escape'), { ...ctx, viewerActive: true })?.phrase).toBe('fermer tinkercad');
    expect(findShortcut(key('Escape'), { ...ctx, pendingQuestion: true, hasSelection: true })?.phrase).toBe('rester');
  });

  it('un panneau d’outil ouvert donne leur sens aux chiffres et aux lettres', () => {
    expect(findShortcut(key('l'), ctx)?.phrase).toBe('aligner');
    expect(findShortcut(key('l'), { ...ctx, viewerActive: true })?.phrase).toBe('liste');
    expect(findShortcut(key('3'), { ...ctx, tool: 'aligner' })?.phrase).toBe('aligner droite');
    expect(findShortcut(key('3'), ctx)?.phrase).toBe('vue droite');
    expect(findShortcut(key('x'), { ...ctx, tool: 'miroir' })?.phrase).toBe('miroir x');
    expect(findShortcut(key('t'), { ...ctx, tool: 'couleurs' })?.phrase).toBe('basculer transparent');
    const custom = { ...ctx, tool: 'couleurs' as const, colorTab: 'personnalise' as const, colorMode: 'rgb' as const };
    expect(findShortcut(key('7'), custom)?.phrase).toBe('couleur rouge plus 1');
    expect(findShortcut(key('%', { code: 'Digit5', shiftKey: true }), custom)?.phrase).toBe('couleur vert moins 10');
    expect(findShortcut(key('9'), { ...custom, colorMode: 'hsb' })?.phrase).toBe('couleur luminosite plus 1');
    expect(findShortcut(key('7'), { ...custom, colorTab: 'predefinies' })?.phrase ?? '').not.toMatch(/^couleur/);
    expect(findShortcut(key('k'), custom)?.phrase).toBe('basculer mode couleurs');
    expect(findShortcut(key('t'), ctx)?.phrase).toBe('tourner x 45');
    expect(findShortcut(key('!', { code: 'Digit1', shiftKey: true }), { ...ctx, tool: 'vue' })?.phrase).toBe('vue direction -1 -1 1');
    expect(findShortcut(key('&', { code: 'Digit1' }), { ...ctx, tool: 'vue' })?.phrase).toBe('vue direction -1 -1 0');
    expect(findShortcut(key('5'), { ...ctx, tool: 'vue' })?.phrase).toBe('vue iso');
    expect(findShortcut(key('Escape'), { ...ctx, tool: 'vue', hasSelection: true })?.phrase).toBe('fermer outil');
    for (const k of ['c', 'm', 'v']) expect(parse(findShortcut(key(k), ctx)!.phrase!).ok, k).toBe(true);
    expect(parse('vue direction -1 -1 1')).toEqual({ ok: true, actions: [{ type: 'viewDirection', direction: { x: -1, y: -1, z: 1 } }] });
  });

  it('chaque phrase de raccourci est comprise, et les boutons affichent leur touche', () => {
    for (const k of ['f', 'h', 's', 'b', '1', '2', '3', '5', '+', '-', 'e', 'l', 'home', 'delete', 'f1']) {
      const phrase = findShortcut(key(k === 'home' ? 'Home' : k === 'delete' ? 'Delete' : k === 'f1' ? 'F1' : k), ctx)?.phrase;
      expect(phrase, k).toBeTruthy();
      expect(parse(phrase!).ok, phrase!).toBe(true);
    }
    expect(shortcutLabel('cadrer')).toBe('F');
    expect(shortcutLabel('droite 5')).toBe('→');
    expect(shortcutLabel('fermer tinkercad')).toBe('Échap');
  });
});
