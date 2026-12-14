# Babiole

Logiciel de dessin 3D inspiré de Tinkercad, hors-ligne et multi-plateformes,
utilisable à la poursuite oculaire et au clavier (raccourcis, qu'un logiciel vocal peut lancer),
pensé pour les personnes tétraplégiques.

Babiole est un projet indépendant, ni affilié à Autodesk, ni approuvé par Autodesk.
Tinkercad est une marque déposée d'Autodesk, Inc. Babiole ne contient ni code, ni images,
ni icônes, ni modèles 3D de Tinkercad, et ne se connecte jamais à ses serveurs.

Babiole est une application web qui fonctionne sans connexion une fois chargée
(application web progressive). Elle tourne dans n'importe quel navigateur récent
sous Windows, Linux ou macOS, et peut s'installer comme une application.

## Installer sous Windows

Télécharger l'installateur `Babiole-…-setup.exe` sur la page
[kopol.xyz/babiole](https://kopol.xyz/babiole/) (ou sur la page
[Releases](https://github.com/Kopolitoo/Babiole/releases/latest)), puis l'ouvrir. Rien d'autre à
installer : Node.js et la fenêtre de Babiole sont dedans. Pas de droits administrateur, une seule
page (raccourci sur le Bureau, coché), puis « Installer » et « Terminer » : Babiole démarre.
L'installateur n'est pas signé : si Windows affiche « Windows a protégé votre ordinateur »,
cliquer sur « Informations complémentaires », puis « Exécuter quand même ».

## Démarrer (développement)

Il faut [Node.js](https://nodejs.org/) 22.12 ou plus récent.

```bash
npm install
npm run dev       # serveur de développement sur http://localhost:5173
npm test          # tests unitaires
npm run build     # version finale dans dist/
npm run preview   # sert dist/ sur http://localhost:4173 (mode hors-ligne actif)
```

Le mode hors-ligne ne fonctionne qu'avec la version finale (`build` puis `preview`).
Après une première visite, la page se recharge même sans réseau. Dans Chrome ou Edge,
l'icône « Installer » de la barre d'adresse en fait une application à part entière.

## L'écran

Disposition inspirée de Tinkercad, pour garder un maximum de place à la vue 3D :

- **en haut**, la barre d'outils : annuler, rétablir, dupliquer, supprimer, tout / aucun,
  puis les designs Tinkercad, la bibliothèque et l'aide ;
- **à gauche** de la vue, les boutons de caméra : accueil, zoom, dessus, face, côté ;
- **en haut à droite** de la vue, l'inspecteur de la sélection : solide ou perçage,
  dimensions (− / +), pas de 1, 5 ou 10 mm et déplacement ;
- **à droite**, la bibliothèque : formes de base (une tuile = une forme) et designs Tinkercad.
  B l'affiche ou la masque ;
- **en bas** de la vue, le retour de la dernière action.

## Page des designs

Le bouton Designs en haut (Ctrl+O) ouvre une page plein écran, comme le tableau de bord
de Tinkercad, avec deux onglets :

- **Mes designs Babiole** : les designs enregistrés (Ctrl+S). Ils restent dans le navigateur, sur l'ordinateur ;
- **Sauvegarde Tinkercad** : la bibliothèque produite par l'outil de conversion. Elle est copiée
  dans Babiole au premier import : inutile de rouvrir le dossier aux lancements suivants.

Grandes cartes avec vignette, par pages (pas de défilement) : viser une carte l'ouvre ;
Page préc. / Page suiv. changent de page ; le champ « Chercher » (Ctrl+F) trie à chaque lettre ;
Échap revient à l'éditeur.

## Historique et enregistrement

Chaque design a son propre historique : annuler ne revient jamais sur un autre design. Avant
d'ouvrir un autre design (ou d'en commencer un nouveau), si le design ouvert a des modifications non
enregistrées, Babiole demande : Enregistrer, Ne pas enregistrer ou Rester (Échap).

### Raccourcis clavier

Comme dans Tinkercad, chaque bouton a sa touche, affichée dans son infobulle, et F1 en donne la
liste. Les touches agissent tout de suite, sauf quand on écrit dans un champ (nom du design,
recherche) : Échap en sort.

| Touche | Action | Touche | Action |
| --- | --- | --- | --- |
| F | cadrer | Origine | vue d'accueil |
| 1 / 2 / 3 | vue dessus / face / côté | 5 | vue 2D ou perspective |
| + / − | zoom | B | bibliothèque |
| H / S | perçage / solide | Flèches, Ctrl+↑↓ | déplacer, monter, descendre |
| Ctrl+Z / Ctrl+Y | annuler / rétablir | Ctrl+S | enregistrer |
| Ctrl+C / Ctrl+V / Ctrl+D | copier / coller / dupliquer | Suppr | supprimer |
| Ctrl+A / Échap | tout / aucun (Échap ferme aussi l'aperçu ou la page) | Ctrl+O / Alt+N | designs / nouveau |
| Ctrl+G / Ctrl+Maj+G | regrouper / dissocier | Ctrl+B | regrouper en lot (sans fusion) |
| E / L | modifier / liste (Tinkercad) | Page préc. / suiv. | design ou page précédent / suivant |
| Alt+1 / 2 / 3 | mode pièces / final / calculé | F1 | aide |
| R / Maj+R | tourner autour de Z | T, G (Maj : autre sens) | tourner autour de X, Y ; Alt+R redresser |
| C | couleurs (ou clic sur Solide) | L | aligner (L = liste dans l'aperçu Tinkercad) |
| M | miroir | V | directions de la vue (cube de vue) |

Quand un panneau d'outil est ouvert, ses touches passent avant les autres, et Échap le ferme :

- **Couleurs** : le panneau s'ouvre à côté de l'inspecteur, avec deux onglets (P) comme dans
  Tinkercad. « Prédéfinies » : 36 couleurs nommées. « Personnalisé » : réglage RGB ou HSB (K) par
  boutons − / + (touches 7 8 9 pour augmenter les trois canaux, 4 5 6 pour diminuer, Maj pour 10),
  code hexadécimal (I pour l'écrire, Entrée pour appliquer, J pour le copier). Transparent
  (Inactif / Mixte / Activé, touche T) et Multicolore (groupes, Inactif / Activé, touche U).
  Colorer un perçage le rend solide, colorer un groupe lui donne une seule couleur.
- **Aligner** : 1 à 9 (gauche, centre X, droite ; avant, centre Y, arrière ; bas, milieu Z, haut) ; X, Y, Z répartissent trois formes ou plus à espaces égaux.
  Les neuf poignées apparaissent aussi dans la vue 3D autour de la sélection ; les survoler (au regard)
  montre le résultat en fantôme bleu avant de cliquer.
  Il faut au moins deux formes ; elles s'alignent sur leur encombrement commun.
- **Miroir** : X, Y ou Z retourne la sélection autour de son centre, même une forme non symétrique.
  Trois poignées ⇆ ⇅ dans la vue, avec le même aperçu au survol.
- **Directions** : les chiffres sont disposés comme le pavé numérique (8 arrière, 2 avant, 4 gauche,
  6 droite…) ; seuls, la caméra est à hauteur ; avec Maj, en plongée (Maj+5 dessus) ; avec Alt, par en
  dessous (Alt+5 dessous). Le cube en haut à gauche tourne avec la caméra.

## Piloter au regard

- Chaque forme porte une grosse pastille numérotée : la viser la sélectionne.
- Boutons compacts (44 pixels, variable `--target` de `src/styles.css`), tous avec un raccourci clavier.
- Chaque bouton a un raccourci clavier ; son infobulle l'affiche.
- Aucune action n'exige de glisser-déposer : il existe en plus (formes de la bibliothèque), jamais à la place d'un bouton.

## Organisation du code

```
src/core/       modèle et logique, sans dépendance à Three.js (testé)
  document.ts   les formes de la scène (millimètres, axe Z vers le haut)
  history.ts    commandes et annuler / rétablir
  shapes.ts     catalogue des formes de base (noms, mots dits, tailles)
  commands.ts   ajouter, supprimer, déplacer, dupliquer, modifier
  parser.ts     phrase d'action (« tourner z 45 ») → actions ; chaque bouton et touche en envoie une
  editor.ts     point d'entrée unique : boutons, touches et clics passent par ici
src/view/       rendu 3D avec Three.js
src/ui/         barre du haut, caméra, inspecteur, bibliothèque, raccourcis (shortcuts.ts)
tests/          tests unitaires (Vitest)
```

## Feuille de route

Déjà fait :

- [x] Fondations : scène, sélection, annuler / rétablir, hors-ligne.
- [x] Un raccourci clavier par bouton ; la barre de commande vocale a été retirée (décembre 2026).
- [x] Interface inspirée de Tinkercad : barre du haut, caméra à gauche, inspecteur, bibliothèque à droite.
- [x] 13 formes de base, dimensions, solide / perçage, dupliquer.
- [x] Sauvegarde des designs Tinkercad en ligne, visionneuse avec calcul des trous et groupes.
- [x] Page des designs : designs Babiole enregistrés et sauvegarde Tinkercad importée.

À faire :

1. **Manipulation**
   - [x] Flèches du clavier : gauche, droite, haut, bas pour déplacer ; Ctrl+flèche haut / bas pour
     monter ou descendre.
   - [x] Titre du design éditable en haut de l'écran (nommer, renommer).
   - [x] Bouton dans la colonne de gauche pour passer de la perspective à la vue 2D (orthogonale).
   - [x] Cube de vue : il suit la caméra ; le viser ouvre les 26 directions (touche V).
   - [x] Tourner (onglet Tourner de l'inspecteur, angles 15, 45 ou 90°, touches R, T, G).
   - [x] Couleurs (36 prédéfinies, personnalisées RGB / HSB / HEX, transparent, multicolore), miroir, aligner.
   - [x] Verrouiller (Ctrl+L), masquer (Ctrl+H), afficher les formes masquées (Ctrl+Maj+H).
   - [x] Poignées Aligner et Miroir dans la vue 3D, avec aperçu fantôme au survol.
   - [x] Propriétés des formes, affichées dans l'inspecteur sous les dimensions (O : les chiffres les règlent) : rayon et étapes de la boîte, rayon des arêtes verticales et des bords de la boîte arrondie (forme propre à Babiole, la boîte restant celle de Tinkercad), côtés, biseau et segments du cylindre et du prisme, rayon supérieur du cône, étapes de la sphère, côtés, étapes et « à plat » du tore, épaisseur du tube.
   - [x] Répartir à espaces égaux (panneau Aligner, touches X, Y, Z).
   - [x] Dimensions et propriétés saisies dans des champs toujours éditables (N, puis Tab).
   - [x] Lancement sur « Mes designs » ; sauvegarde automatique ; les 100 dernières modifications sont gardées avec le design (annuler après réouverture).
   - [x] Supprimer un design (corbeille de sa carte), avec deux confirmations.
2. **Groupement et modèle**
   - [x] Regrouper (Ctrl+G) et dissocier (Ctrl+Maj+G), trous calculés (manifold-3d), groupes
     multicolores ; modèle aligné sur Tinkercad (rotations, groupes imbriqués, maillages).
   - [x] Dissocier : chaque forme garde sa propre couleur ; colorer un groupe colore ses formes.
   - [x] Regrouper en lot (bouton En lot, Ctrl+B) : les formes sont épinglées ensemble sans être
     fusionnées, chacune garde sa couleur, les trous ne percent pas ; dissocier est immédiat.
   - [x] Un nouveau groupe prend la couleur de la première forme sélectionnée ; il n'est multicolore
     que si l'on active « Multicolore » dans le panneau des couleurs.
3. **Fichiers**
   - [x] Export STL (Ctrl+E) : formes sélectionnées, sinon toute la scène.
   - [x] Panneau Exporter (bouton Exporter, Ctrl+Maj+E) : STL (S), OBJ (O), ou design Babiole
     entier dans un fichier `.babiole` (B), qui garde toutes les formes modifiables.
   - [x] Importer (bouton Importer, Ctrl+I, ou fichier glissé sur la fenêtre) : un STL (binaire
     ou texte) ou un OBJ devient un objet importé posé à côté des formes ; un `.babiole` s'ouvre
     comme un design et rejoint « Mes designs ».
4. **Échange avec Tinkercad**
   - [x] Sauvegarder l'essentiel de ses créations en ligne, au cas où Tinkercad disparaîtrait.
   - [x] Copier des objets d'un design Tinkercad et les coller dans Babiole.
   - [x] Ouvrir un design Tinkercad dans l'éditeur pour le modifier (Modifier, E) : formes de
     base (tournées, en miroir ou non) et groupes avec ou sans perçage deviennent modifiables ;
     seuls certains anciens générateurs et les fichiers importés restent des objets figés (déplaçables d'un bloc).
   - [x] Texte 3D (bibliothèque : Texte) : polices Droid de Tinkercad (Sans, Serif, Mono), texte
     changé dans l'inspecteur (K), la longueur suit le texte ; les textes des designs Tinkercad
     deviennent des formes Texte modifiables.
   - [ ] Copier depuis Babiole vers Tinkercad, et inversement.
   - [x] Générateurs de Tinkercad, premiers repris (rangée « Générateurs Tinkercad » de la
     bibliothèque) : engrenage à dents rondes, tige filetée libre, tube cintré (section ronde
     ou carrée, coude, entrée et sortie), tube conique, hélice (section dessinée dans l'écran
     d'esquisse, touche K, section qui peut s'affiner jusqu'au bout comme la corne en spirale) ;
     anneaux, engrenages droits, cames, doubles cônes et dômes deviennent des tores, engrenages,
     extrusions, pivots et demi-sphères modifiables ; ceux des designs Tinkercad (et leurs
     sphères et œufs, devenus paraboloïdes) deviennent modifiables.
   - [x] Menu en haut de la bibliothèque pour choisir le groupe de formes (formes de base,
     générateurs Babiole, générateurs Tinkercad, toutes) ; Maj+B passe au groupe suivant.
   - [x] Engrenage conique (module, dents, angle de pression, angle du cône, largeur des dents ; forme approchée).
   - [x] Engrenage couronne (« ProGear » : dents, base, corps, sommet, espace, biseau, angle hélicoïdal ; identique au maillage Tinkercad) et banane (courbure, étapes).
   - Ressort et plaque à picots de Tinkercad : abandonnés (le ressort se fait avec l'hélice).
   - [x] Générateurs Babiole aux normes métriques : engrenage (module ISO 54, développante 20°, dents, alésage) et tige filetée (M1,6 à M36, gros pas et pas fins, profil ISO 68, jeu pour l'impression).
   - [x] Extrusion d'un profil : éditeur d'esquisse plein écran (grille aimantée, Plume, Modifier, points anguleux ou lissés, aperçu 3D), hauteur, qualité, échelles haut et base, torsion.
   - [x] Pivot : la même esquisse, vue de côté, tournée autour de l'axe vertical (début, balayage, côtés, qualité).
5. **Glisser-déposer** (en plus des boutons et des touches, jamais à leur place)
   - [x] Faire glisser une forme de la bibliothèque vers le plan de travail : un fantôme suit le pointeur.
   - [x] La poser sur le dessus d'un volume déjà présent.
   - [x] La coller sur une face de côté : elle s'oriente selon la face.
   - [x] Éclairer la face visée pendant le glisser-déposer (en jaune, avec son contour).
6. **Couleurs et vue**
   - [x] Miroir et Aligner se ferment quand plus rien n'est sélectionné.
   - [x] Le panneau des couleurs se ferme aussi quand plus rien n'est sélectionné.
   - [x] Un clic sur une couleur l'applique et ferme le panneau.
   - [x] Cadrer (F) rapproche 1,6 fois plus : l'objet remplit la vue.
7. **Confort**
   - [x] Une fenêtre dédiée à Babiole au lieu du terminal et du navigateur, plein écran avec F11.
   - [x] Logo de Babiole (application, onglet, icône des fichiers `.babiole`) et fenêtre propre
     `Babiole.exe` (mini navigateur WebView2) pour ne plus dépendre du navigateur par défaut.
   - [ ] Clic par fixation du regard, essais avec vocea et Tobii.

## Licence

MIT (fichier `LICENSE`). Les éléments tiers (polices Droid, Three.js, manifold-3d…) gardent
leur licence, listée dans `LICENCES-TIERCES.md` ; texte complet de la licence Apache 2.0 dans
`LICENCE-APACHE-2.0.txt`. La version construite (`dist/licences`) et la fenêtre Windows
(`outils/fenetre/bin/licences`) emportent ces licences avec elles, prêtes à être diffusées.

## Lancer sous Windows

Double-cliquer sur `Lancer-Babiole.bat` : il installe ou met à jour les dépendances, puis
`outils/lancer-babiole.ps1` démarre le serveur caché et ouvre Babiole dans sa propre fenêtre :
`Babiole.exe`, un mini navigateur sans onglets ni barre d'adresse (moteur WebView2 d'Edge, déjà
dans Windows 10 et 11), à l'icône de Babiole, que les outils d'accessibilité voient comme une
application et non comme un navigateur. Il est construit au premier lancement par
`outils/fenetre/construire.ps1` (paquet WebView2 téléchargé sur nuget.org, compilé par le
`csc.exe` de .NET Framework 4) dans `outils/fenetre/bin`. S'il manque, Babiole s'ouvre en
secours dans le navigateur par défaut (mode application d'Edge, Chrome ou Brave). Le serveur s'arrête tout seul environ trois minutes après la fermeture de la dernière
fenêtre de Babiole ; ses messages sont dans le dossier `journaux`. Bouton « Plein écran » en
bas de la colonne de gauche, ou F11.

Les designs sont enregistrés en fichiers `.babiole` (un par design, au nom du design, avec son
aperçu) dans `Images\Babiole` ; page des designs : bouton « Dossier » (Ctrl+Maj+O) pour l'ouvrir
dans l'Explorateur, « Changer de dossier » (Ctrl+Maj+D) pour en choisir un autre (les designs y
sont copiés, l'ancien dossier reste intact). Réglage gardé dans `%APPDATA%\Babiole\reglages.json`.
Au premier lancement, les designs enregistrés dans le navigateur y sont recopiés une fois.
Supprimer un design met son fichier à la corbeille de Windows. Sans le serveur local (appli
installée hors ligne), les designs restent dans le navigateur.

Fichiers `.babiole` dans l'Explorateur : lancer une fois `Associer-fichiers-Babiole.bat`
(sans droits administrateur). Les fichiers `.babiole` prennent l'icône de Babiole et s'ouvrent
d'un double-clic (`outils/ouvrir-babiole.vbs`, sans fenêtre de terminal). Un design déjà dans
« Mes designs » et pas plus ancien que le fichier est rouvert tel quel, sans doublon.
Le même script installe la vignette d'aperçu : il compile `outils/apercu/ApercuBabiole.cs` avec
le compilateur C# de .NET Framework 4 (fourni avec Windows) et l'enregistre comme fournisseur de
miniatures. L'Explorateur montre alors l'image que Babiole range en tête de chaque fichier
`.babiole` exporté (champ `apercu`).
Pour défaire : `Associer-fichiers-Babiole.bat retirer`.

## Installateur Windows

`installateur/preparer.ps1 <version>` (Windows, après `npm ci`) fabrique
`installateur/sortie/Babiole-<version>-setup.exe` avec [Inno Setup](https://jrsoftware.org/isinfo.php)
(`installateur/Babiole.iss`), sur le modèle de l'installateur de Prunel. Il contient :

| Dossier installé | Contenu |
|---|---|
| `Babiole.exe`, kit WebView2, `licences` | la fenêtre (`outils/fenetre`) ; démarre elle-même le serveur caché |
| `node` | `node.exe` de Node.js (version fixée dans `preparer.ps1`, empreinte SHA-256 vérifiée) |
| `serveur` | `babiole-serveur.mjs` : `serveur/production.ts` construit par `npm run build:serveur` |
| `app` | l'application construite (`npm run build`) |
| `apercu` | `ApercuBabiole.dll`, la vignette des fichiers `.babiole` |

Installation pour l'utilisateur courant, sans droits administrateur, dans
`%LOCALAPPDATA%\Programs\Babiole` : menu Démarrer, Bureau, « Paramètres > Applications »
pour désinstaller, et fichiers `.babiole` associés (icône, double-clic, vignette ; remplace
l'association faite par `Associer-fichiers-Babiole.bat`). Les designs, les réglages et la mémoire
de la fenêtre ne sont jamais touchés. La version installée tourne sur le port 5180 (5173 reste
au serveur de développement : les deux ne se mélangent pas). Le serveur n'écoute que
`127.0.0.1`, refuse les demandes d'un autre site, et s'arrête trois minutes après la dernière
fenêtre ; ses messages sont dans `%LOCALAPPDATA%\Babiole\journaux\serveur.log`.

À chaque changement, la vérification automatique (`.github/workflows/ci.yml`) fabrique un
installateur d'essai, téléchargeable 7 jours dans l'onglet « Actions ».

**Publier une version** : onglet « Actions » > « Publier une version » > « Run workflow »,
taper le numéro (par exemple `0.1.0`). GitHub teste Babiole, fabrique l'installateur et prépare
un brouillon de release (`.github/workflows/release.yml`). Relire le brouillon sur la page
« Releases », puis « Publish release ». Le fichier est alors téléchargeable directement à
l'adresse `https://github.com/Kopolitoo/Babiole/releases/download/v0.1.0/Babiole-0.1.0-setup.exe` :
c'est elle que la page Babiole de kopol.xyz donne, à mettre à jour avec le numéro.

## Visionneuse Tinkercad

Babiole sait afficher, en lecture seule, des designs Tinkercad sauvegardés depuis son propre
compte (formes, trous, groupes, couleurs, fichiers importés).

Chacun ne sauvegarde que ses propres designs, sous sa responsabilité. La voie normale est
l'export officiel de Tinkercad, un design à la fois (STL ou OBJ), que Babiole ouvre avec
Importer (Ctrl+I). La lecture du format interne, qui garde les formes modifiables, passe par
des scripts lancés par l'utilisateur dans son propre navigateur ; ils ne font pas partie de
ce dépôt. Les conditions d'utilisation d'Autodesk interdisent la collecte automatisée de
contenu : à éviter de répéter, au risque de voir son compte Tinkercad suspendu.

1. Obtenir une sauvegarde de ses propres designs
   (format interne `babiole-tinkercad-backup` et maillages `babiole-tinkercad-maillages`).
2. Les convertir en bibliothèque :
   `node outils/tinkercad-vers-bibliotheque.mjs sauvegarde.json.gz maillages.json.gz bibliotheque-tinkercad`
3. Dans Babiole : page Designs, onglet « Sauvegarde Tinkercad », bouton « Importer une sauvegarde »
   choisir le
   dossier `bibliotheque-tinkercad`.

Touches : Page préc. / Page suiv. (design précédent / suivant), L (liste), Alt+1 mode pièces
(chaque forme, trous en gris), Alt+2 mode final (objets calculés par Tinkercad), Échap (fermer).

Chaque objet du design porte une pastille numérotée : la viser la sélectionne ;
Ctrl+C, Échap puis Ctrl+V l'apporte dans le design Babiole ouvert. Modifier (E, bouton
de la barre du haut) convertit tout le design affiché en design Babiole, enregistré dans Mes designs.
Pendant l'aperçu, le titre affiche « Tinkercad · nom du design », la bibliothèque et les outils
d'édition sont grisés ; Enregistrer (Ctrl+S) fait comme Modifier.
