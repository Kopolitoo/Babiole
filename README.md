# Babiole

Logiciel de dessin 3D inspiré de Tinkercad, hors-ligne et multi-plateformes,
utilisable avec la voix ou la poursuite oculaire, pensé pour les personnes tétraplégiques.

Babiole est une application web qui fonctionne sans connexion une fois chargée
(application web progressive). Elle tourne dans n'importe quel navigateur récent
sous Windows, Linux ou macOS, et peut s'installer comme une application.

## Démarrer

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
  « bibliothèque » l'affiche ou la masque ;
- **en bas**, la barre de commande vocale ; le retour de chaque commande s'affiche juste au-dessus.

## Page des designs

« designs » (ou le bouton Designs en haut) ouvre une page plein écran, comme le tableau de bord
de Tinkercad, avec deux onglets :

- **Mes designs Babiole** : les designs enregistrés par « enregistrer » ou
  « enregistrer sous Support téléphone » (Ctrl+S). Ils restent dans le navigateur, sur l'ordinateur ;
- **Sauvegarde Tinkercad** : la bibliothèque produite par l'outil de conversion. Elle est copiée
  dans Babiole au premier import : inutile de rouvrir le dossier aux lancements suivants.

Grandes cartes numérotées avec vignette, par pages (pas de défilement) : « ouvrir 12 »,
« page suivante », « page précédente », « chercher fauteuil », « tout afficher », « éditeur ».
Ouvrir un design Babiole remplace la scène ; « annuler » rend la scène d'avant.

## Piloter à la voix

Tout se fait depuis la barre de commande en bas de l'écran. Dictez une phrase :
avec l'**exécution automatique** cochée, une phrase comprise part toute seule après
une courte pause, sans avoir à dire « Entrée ». Une phrase incomprise reste affichée,
sélectionnée, prête à être redictée.

| Pour… | Dites |
| --- | --- |
| Créer | « cube 20 », « boîte 30 20 10 », « cylindre 10 30 » (diamètre puis hauteur), « sphère 15 » |
| Autres formes | « cône », « pyramide », « toit », « coin », « demi-cylindre », « demi-sphère », « tore », « tube », « paraboloïde », « prisme » |
| Dimensions | « longueur 30 », « largeur 20 », « hauteur 10 », « diamètre 15 », « taille 30 20 10 » |
| Trou | « trou » (ou « perçage »), « solide » |
| Tourner | « tourner 45 » (autour de la verticale), « tourner x 90 », « tourner y moins 15 », « redresser » |
| Sélectionner | « sélectionner 2 », « sélectionner 1 et 3 », « tout sélectionner », « aucun » |
| Déplacer | « déplacer x 10 », « droite 5 », « avant 2 », « monter 3 », « descendre 1 » |
| Modifier | « dupliquer », « supprimer », « annuler », « rétablir » |
| Copier | « copier », « coller » (Ctrl+C, Ctrl+V), aussi depuis un design Tinkercad affiché |
| Bibliothèque | « bibliothèque », « formes », « masquer la bibliothèque » |
| Designs | « enregistrer », « enregistrer sous Support téléphone », « nouveau design », « designs », « mes designs », « onglet tinkercad » |
| Voir | « vue dessus », « vue face », « vue droite », « vue iso », « zoom avant », « zoom arrière », « cadrer » (sélection, ou toute la scène) |
| Enchaîner | « cube 20 puis monter 10 » |
| Aide | « aide » |

Chaque design a son propre historique : « annuler » ne revient jamais sur un autre design. Avant
d'ouvrir un autre design (ou d'en commencer un nouveau), si le design ouvert a des modifications non
enregistrées, Babiole demande : « enregistrer » (ou « oui »), « ne pas enregistrer » (ou « non »),
« rester » (ou Échap).

### Raccourcis clavier

Comme dans Tinkercad, chaque bouton a sa touche, affichée dans son infobulle. Le champ de commande
garde le focus pour Dragon : les raccourcis jouent quand il est vide. Une lettre ou un chiffre seul
y devient le raccourci s'il reste seul un court instant (une phrase dictée ou tapée n'est pas gênée).

| Touche | Action | Touche | Action |
| --- | --- | --- | --- |
| F | cadrer | Origine | vue d'accueil |
| 1 / 2 / 3 | vue dessus / face / côté | 5 | vue 2D ou perspective |
| + / − | zoom | B | bibliothèque |
| H / S | perçage / solide | Flèches, Ctrl+↑↓ | déplacer, monter, descendre |
| Ctrl+Z / Ctrl+Y | annuler / rétablir | Ctrl+S | enregistrer |
| Ctrl+C / Ctrl+V / Ctrl+D | copier / coller / dupliquer | Suppr | supprimer |
| Ctrl+A / Échap | tout / aucun (Échap ferme aussi l'aperçu ou la page) | Ctrl+O / Alt+N | designs / nouveau |
| Ctrl+G / Ctrl+Maj+G | regrouper / dissocier | | |
| E / L | modifier / liste (Tinkercad) | Page préc. / suiv. | design ou page précédent / suivant |
| Alt+1 / 2 / 3 | mode pièces / final / calculé | F1 | aide |
| R / Maj+R | tourner autour de Z | T, G (Maj : autre sens) | tourner autour de X, Y ; Alt+R redresser |

Les nombres peuvent être en chiffres ou en lettres (« vingt-deux », « deux virgule cinq »).
Les accents, majuscules et la ponctuation ajoutée par Dragon sont ignorés.

## Piloter au regard

- Chaque forme porte une grosse pastille numérotée : la viser la sélectionne.
- Tous les boutons font au moins 76 pixels et sont bien espacés.
- Chaque bouton envoie la même phrase qu'à la voix ; son infobulle l'affiche.
- Aucune action n'exige de glisser-déposer.

## Organisation du code

```
src/core/       modèle et logique, sans dépendance à Three.js (testé)
  document.ts   les formes de la scène (millimètres, axe Z vers le haut)
  history.ts    commandes et annuler / rétablir
  shapes.ts     catalogue des formes de base (noms, mots dits, tailles)
  commands.ts   ajouter, supprimer, déplacer, dupliquer, modifier
  parser.ts     phrase dictée → actions
  editor.ts     point d'entrée unique : texte, boutons et clics passent par ici
src/view/       rendu 3D avec Three.js
src/ui/         barre du haut, caméra, inspecteur, bibliothèque, barre de commande
tests/          tests unitaires (Vitest)
```

## Feuille de route

Déjà fait :

- [x] Fondations : scène, sélection, annuler / rétablir, barre de commande vocale, hors-ligne.
- [x] Interface inspirée de Tinkercad : barre du haut, caméra à gauche, inspecteur, bibliothèque à droite.
- [x] 13 formes de base, dimensions, solide / perçage, dupliquer.
- [x] Sauvegarde des designs Tinkercad en ligne, visionneuse avec calcul des trous et groupes.
- [x] Page des designs : designs Babiole enregistrés et sauvegarde Tinkercad importée.

À faire :

1. **Manipulation**
   - [x] Flèches du clavier : gauche, droite, haut, bas pour déplacer ; Ctrl+flèche haut / bas pour
     monter ou descendre.
   - [x] Titre du design éditable en haut de l'écran (nommer, renommer), et « renommer » à la voix.
   - [x] Bouton dans la colonne de gauche pour passer de la perspective à la vue 2D (orthogonale).
   - [ ] Cube de vue (choisir la direction de la caméra en visant une face).
   - [x] Tourner (onglet Tourner de l'inspecteur, angles 15, 45 ou 90°, touches R, T, G).
   - [ ] Couleurs (couleurs prédéfinies, transparence), miroir, aligner.
2. **Groupement et modèle**
   - [x] Regrouper (Ctrl+G) et dissocier (Ctrl+Maj+G), trous calculés (manifold-3d), groupes
     multicolores ; modèle aligné sur Tinkercad (rotations, groupes imbriqués, maillages).
   - [ ] Regrouper en lot (sans fusion) et choisir la couleur unique d'un groupe.
3. **Fichiers** : import et export STL / OBJ, export et import des designs Babiole en fichiers sur
   le disque.
4. **Échange avec Tinkercad**
   - [x] Sauvegarder l'essentiel de ses créations en ligne, au cas où Tinkercad disparaîtrait.
   - [x] Copier des objets d'un design Tinkercad et les coller dans Babiole.
   - [x] Ouvrir un design Tinkercad dans l'éditeur pour le modifier (« modifier ») : formes de
     base (tournées, en miroir ou non) et groupes avec ou sans perçage deviennent modifiables ;
     seuls les générateurs et textes restent des objets figés (déplaçables d'un bloc).
   - [ ] Copier depuis Babiole vers Tinkercad, et inversement.
   - [ ] Générateurs de formes de Tinkercad dans la bibliothèque.
5. **Glisser-déposer** (en plus des phrases et des boutons, jamais à leur place)
   - [ ] Faire glisser une forme de la bibliothèque vers le plan de travail.
   - [ ] La poser sur une face d'un volume déjà présent, pour l'y coller.
6. **Confort** : clic par fixation du regard, raccourcis vocaux, essais avec Dragon et Tobii.

## Licence

MIT

## Lancer sous Windows

Double-cliquer sur `Lancer-Babiole.bat` : il installe ou met à jour les dépendances, démarre
Babiole et l'ouvre dans le navigateur par défaut. Fermer la fenêtre noire arrête Babiole.

## Visionneuse Tinkercad

Babiole sait afficher, en lecture seule, des designs Tinkercad sauvegardés depuis son propre
compte (formes, trous, groupes, couleurs, fichiers importés).

1. Sauvegarder ses designs avec les scripts de sauvegarde lancés dans le navigateur
   (format interne `babiole-tinkercad-backup` et maillages `babiole-tinkercad-maillages`).
2. Les convertir en bibliothèque :
   `node outils/tinkercad-vers-bibliotheque.mjs sauvegarde.json.gz maillages.json.gz bibliotheque-tinkercad`
3. Dans Babiole : page Designs, onglet « Sauvegarde Tinkercad », bouton « Importer une sauvegarde »
   (ou « importer tinkercad »), choisir le
   dossier `bibliotheque-tinkercad`.

Commandes : « design 12 », « design boîte à bruit », « suivant », « précédent », « liste »,
« mode pièces » (chaque forme, trous en gris), « mode final » (objets calculés par Tinkercad),
« fermer tinkercad ».

Chaque objet du design porte une pastille numérotée : « sélectionner 2 » (ou viser la pastille),
« copier », « éditeur », « coller » l'apporte dans le design Babiole ouvert. « Modifier » (bouton
de la barre du haut) convertit tout le design affiché en design Babiole, enregistré dans Mes designs.
Pendant l'aperçu, le titre affiche « Tinkercad · nom du design », la bibliothèque et les outils
d'édition sont grisés ; « enregistrer » fait comme « modifier ». Après l'ouverture d'un autre
design, « annuler » revient au design précédent, modifications comprises, et « enregistrer » le garde.
