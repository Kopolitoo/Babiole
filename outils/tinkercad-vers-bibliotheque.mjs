#!/usr/bin/env node
/**
 * Convertit les sauvegardes Tinkercad (scripts de sauvegarde lancés dans le navigateur)
 * en une bibliothèque que la visionneuse de Babiole sait ouvrir : un dossier avec
 * index.json et un fichier .json.gz par design.
 *
 * Usage :
 *   node outils/tinkercad-vers-bibliotheque.mjs <sauvegarde.json.gz> [maillages.json.gz] <dossier de sortie>
 *
 * Sans le fichier des maillages, la visionneuse dessine les formes de base mais pas les
 * fichiers importés, textes, esquisses et anciens générateurs.
 */
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { gunzipSync, gzipSync } from 'node:zlib';

const args = process.argv.slice(2);
if (args.length < 2 || args.length > 3) {
  console.error('Usage : node outils/tinkercad-vers-bibliotheque.mjs <sauvegarde.json.gz> [maillages.json.gz] <dossier de sortie>');
  process.exit(1);
}
const [cheminSauvegarde, cheminMaillages, sortie] = args.length === 3 ? args : [args[0], null, args[1]];

const lire = (chemin) => {
  const octets = readFileSync(chemin);
  const texte = octets[0] === 0x1f && octets[1] === 0x8b ? gunzipSync(octets).toString('utf8') : octets.toString('utf8');
  return JSON.parse(texte);
};

const sauvegarde = lire(cheminSauvegarde);
if (sauvegarde.format !== 'babiole-tinkercad-backup') throw new Error(`${cheminSauvegarde} n'est pas une sauvegarde Tinkercad`);
const maillages = cheminMaillages ? lire(cheminMaillages) : { designs: [], maillages: {} };
if (cheminMaillages && maillages.format !== 'babiole-tinkercad-maillages') throw new Error(`${cheminMaillages} n'est pas un fichier de maillages`);
const maillagesParDesign = new Map(maillages.designs.map((d) => [d.id, d]));

mkdirSync(join(sortie, 'designs'), { recursive: true });
const index = [];
for (const d of sauvegarde.designs) {
  const m = maillagesParDesign.get(d.id) ?? { formes: {}, manquants: [] };
  const cles = new Set(Object.values(m.formes));
  const fichier = `designs/${d.id}.json.gz`;
  const contenu = {
    id: d.id,
    titre: d.titre,
    mtime: d.mtime,
    editor3d: d.editor3d,
    formes: m.formes,
    maillages: Object.fromEntries([...cles].map((c) => [c, maillages.maillages[c]]).filter(([, v]) => v)),
    manquants: m.manquants ?? [],
  };
  writeFileSync(join(sortie, fichier), gzipSync(JSON.stringify(contenu)));
  index.push({ id: d.id, titre: d.titre, mtime: d.mtime, fichier, nbNoeuds: Object.keys(d.editor3d.nodes ?? {}).length });
}
// Plus récent d'abord, comme dans Tinkercad.
index.sort((a, b) => (BigInt(b.mtime ?? 0) > BigInt(a.mtime ?? 0) ? 1 : -1));
writeFileSync(join(sortie, 'index.json'), JSON.stringify({ format: 'babiole-tinkercad-bibliotheque', version: 1, designs: index }, null, 1));
console.log(`${index.length} designs écrits dans ${sortie}`);
