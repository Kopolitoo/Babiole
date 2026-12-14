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
| vite-plugin-pwa (inscription du mode hors-ligne) | MIT | Anthony Fu et contributeurs |

`npm run build` joint automatiquement à la version construite, dans `dist/licences`, la
licence de Babiole, ce fichier, `LICENCE-APACHE-2.0.txt` et le fichier de licence de chacun
de ces paquets (liste `LICENCES_JOINTES` dans `vite.config.ts`, à compléter pour tout
nouveau paquet inclus dans l'application). Toute copie diffusée de Babiole (dossier,
archive, installateur, .exe) doit garder ce dossier.

## Outils de développement (non inclus dans l'application)

vite, vite-plugin-pwa, vitest (MIT), TypeScript (Apache 2.0), @types/three et @types/node (MIT).

## Fenêtre Babiole sous Windows (`Babiole.exe`)

| Élément | Licence | Auteur |
|---|---|---|
| Kit WebView2 (`Microsoft.Web.WebView2.Core.dll`, `Microsoft.Web.WebView2.WinForms.dll`, `WebView2Loader.dll`) | BSD 3 clauses (redistribution permise avec la licence et les mentions) | Microsoft Corporation |

`outils/fenetre/construire.ps1` télécharge ce kit depuis NuGet et le place à côté de
`Babiole.exe` (`outils/fenetre/bin`), avec un dossier `licences` qui contient sa licence
(`WebView2-LICENSE.txt`), ses mentions de composants tiers (`WebView2-NOTICE.txt`) et les
licences de Babiole. Le kit n'est pas dans ce dépôt. Le moteur WebView2 Runtime, lui, fait
partie de Windows 10 et 11 et n'est pas redistribué par Babiole. Le nom de Microsoft ne
doit pas servir à promouvoir Babiole (condition de la licence BSD).

## Installateur Windows (`Babiole-…-setup.exe`)

| Élément | Licence | Auteur |
|---|---|---|
| Node.js (`node\node.exe`), avec ses composants | MIT et licences de ses composants, toutes dans son fichier `LICENSE` | OpenJS Foundation et contributeurs de Node.js |
| Inno Setup (programme d'installation) | licence Inno Setup : gratuit pour un projet non commercial comme Babiole ; les installateurs fabriqués se diffusent librement | Jordan Russell et Martijn Laan |

`installateur/preparer.ps1` télécharge Node.js depuis nodejs.org (empreinte SHA-256 vérifiée)
et place sa licence complète à côté de `node.exe` (`node\LICENSE.txt`) et dans le dossier
`licences` (`Node.js-LICENSE.txt`), avec celles de Babiole et du kit WebView2. L'application
installée (`app\licences`) garde aussi les siennes.

## Marques

Babiole est un projet indépendant, ni affilié à Autodesk, ni approuvé par Autodesk.
Tinkercad est une marque déposée d'Autodesk, Inc. Babiole ne contient ni code, ni images,
ni icônes, ni modèles 3D de Tinkercad.
