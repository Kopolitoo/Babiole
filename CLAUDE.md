# Babiole : consignes pour les contributions

- L'utilisateur principal est tétraplégique et pilote au regard (Tobii) et au clavier : il lance
  les raccourcis à la voix avec le logiciel vocea. Il n'y a plus de barre de commande à dicter.
  Toute nouvelle fonction doit avoir un bouton (taille commune `--target` dans `src/styles.css`,
  44 px depuis décembre 2026 : l'utilisateur préfère des boutons compacts) et un raccourci clavier façon
  Tinkercad (table dans `src/ui/shortcuts.ts`, rappelé dans l'infobulle et l'aide F1). Le
  glisser-déposer est permis (l'utilisateur l'a demandé pour poser une forme), mais toujours en plus
  d'un bouton ou d'une touche, jamais à leur place. En interne, boutons et touches envoient une phrase d'action
  (`src/core/parser.ts`), ce qui garde la logique testable.
- Interface, messages et commentaires en français.
- Toute modification de la scène passe par une `Command` (`src/core/history.ts`) pour
  qu'« annuler » fonctionne.
- `src/core/` ne dépend pas de Three.js et est couvert par des tests Vitest.
- Avant de proposer un changement : `npm test` et `npm run build`.
