import { describe, expect, it } from 'vitest';
import { Editor } from '../src/core/editor';
import { GEAR_MODULES, THREADS, threadDepth } from '../src/core/standards';

describe('générateurs aux normes métriques', () => {
  it('ne propose que des normes métriques', () => {
    expect(THREADS.every((t) => t.label.startsWith('M'))).toBe(true);
    expect(THREADS.find((t) => t.label === 'M6')).toMatchObject({ diameter: 6, pitch: 1 });
    expect(THREADS.find((t) => t.label === 'M10 × 1,25')).toMatchObject({ diameter: 10, pitch: 1.25 });
    expect(GEAR_MODULES.every((m) => m.label.startsWith('Module'))).toBe(true);
    expect(threadDepth(1)).toBeCloseTo(0.5413, 3);
  });

  it('le diamètre de l’engrenage suit le module et les dents', () => {
    const editor = new Editor();
    editor.runText('engrenage');
    expect(editor.doc.get(1)!.size).toMatchObject({ x: 22, y: 22 }); // module 1, 20 dents
    editor.runText('propriété dents 30');
    expect(editor.doc.get(1)!.size).toMatchObject({ x: 32, y: 32 });
    const m2 = GEAR_MODULES.findIndex((m) => m.module === 2);
    editor.runText(`propriété module ${m2}`);
    expect(editor.doc.get(1)!.size).toMatchObject({ x: 64, y: 64 });
    // Le diamètre est imposé par la norme ; la hauteur (épaisseur) reste libre.
    editor.runText('longueur 50');
    editor.runText('hauteur 12');
    expect(editor.doc.get(1)!.size).toEqual({ x: 64, y: 64, z: 12 });
  });

  it('la tige filetée a le diamètre de sa norme, moins le jeu', () => {
    const editor = new Editor();
    editor.runText('filetage');
    expect(editor.doc.get(1)!.size).toMatchObject({ x: 6, y: 6 });
    const m8 = THREADS.findIndex((t) => t.label === 'M8');
    editor.runText(`propriété taille ${m8}`);
    expect(editor.doc.get(1)!.size).toMatchObject({ x: 8, y: 8 });
    editor.runText('propriété jeu 0,2');
    expect(editor.doc.get(1)!.size).toMatchObject({ x: 7.6, y: 7.6 });
    editor.runText('annuler');
    expect(editor.doc.get(1)!.size).toMatchObject({ x: 8 });
  });
});

describe('diamètre imposé', () => {
  it('le dit quand on change seulement la longueur', () => {
    const editor = new Editor();
    editor.runText('engrenage');
    const feedback = editor.runText('longueur 50');
    expect(feedback.ok).toBe(false);
  });
});

describe('côtés de la tige filetée', () => {
  it('monte jusqu’à 240', () => {
    const editor = new Editor();
    editor.runText('filetage');
    editor.runText('propriété côtés 240');
    expect(editor.doc.get(1)!.parametres?.cotes).toBe(240);
    editor.runText('propriété côtés 300');
    expect(editor.doc.get(1)!.parametres?.cotes).toBe(240);
  });
});
