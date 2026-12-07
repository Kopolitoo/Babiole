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
