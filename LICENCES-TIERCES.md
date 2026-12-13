# Licences des éléments tiers

Babiole est sous licence MIT (fichier `LICENSE`). Il utilise ou contient les éléments
suivants, chacun sous sa propre licence.

## Inclus dans le dépôt

| Élément | Où | Licence | Auteur |
|---|---|---|---|
| Polices Droid Sans, Droid Serif, Droid Sans Mono | `src/core/polices` | Apache 2.0 (texte complet : `LICENCE-APACHE-2.0.txt`) | Copyright (C) 2008 The Android Open Source Project |

Modification : les polices viennent du format « typeface » de three.js
(`examples/fonts/droid`) et ont été réduites aux caractères latins (ASCII, Latin-1, Latin
étendu A, ponctuation française et €).

## Inclus dans l'application construite (`npm run build`)

| Paquet | Licence | Auteur |
|---|---|---|
| three | MIT | Copyright © 2010-2026 three.js authors |
| manifold-3d | Apache 2.0 (texte complet : `LICENCE-APACHE-2.0.txt`) | The Manifold Authors |
| workbox (via vite-plugin-pwa) | MIT | Google LLC |

Toute version construite de Babiole diffusée à d'autres (dossier `dist`, archive,
installateur) doit être accompagnée de ce fichier, de `LICENCE-APACHE-2.0.txt` et des
fichiers de licence de ces paquets (dans `node_modules/<paquet>/LICENSE`).

## Outils de développement (non inclus dans l'application)

vite, vite-plugin-pwa, vitest (MIT), TypeScript (Apache 2.0), @types/three et @types/node (MIT).

## Téléchargé sur la machine de l'utilisateur

La fenêtre Babiole sous Windows (`outils/fenetre`) télécharge au premier lancement le kit
Microsoft WebView2 depuis NuGet, sous la licence de Microsoft. Il n'est pas dans ce dépôt.

## Marques

Babiole est un projet indépendant, ni affilié à Autodesk, ni approuvé par Autodesk.
Tinkercad est une marque déposée d'Autodesk, Inc. Babiole ne contient ni code, ni images,
ni icônes, ni modèles 3D de Tinkercad.
