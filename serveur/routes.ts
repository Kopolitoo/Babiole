/// <reference types="node" />
/**
 * Adresses /__babiole/… du serveur local, communes au serveur de développement (Vite, voir
 * vite.config.ts) et au serveur de la version installée (serveur/production.ts) :
 * - /__babiole/vie : signe de vie de la fenêtre (arrêt automatique du serveur) ;
 * - /__babiole/fichier?chemin=… : fichier ouvert d'un double-clic dans l'Explorateur ;
 * - /__babiole/bibliotheque/… : designs en fichiers .babiole (serveur/bibliotheque.ts).
 * Ce code tourne dans Node, sur l'ordinateur de l'utilisateur ; rien ne part sur Internet.
 */
import { readFile } from 'node:fs/promises';
import type { IncomingMessage, ServerResponse } from 'node:http';
import { bibliotheque } from './bibliotheque';

/** Une fenêtre réduite n'envoie plus qu'un signe par minute : on attend 3 minutes. */
export const DELAI_ARRET = 180_000;

/**
 * Dernier signe de vie, gardé pour tout le processus : Vite redémarre le serveur dans le même
 * processus quand vite.config.ts ou un fichier qu'il importe change (mise à jour de Babiole) ;
 * sinon la minuterie de l'ancien serveur, qui ne voyait plus aucun signe, arrêtait tout le
 * serveur trois minutes après la mise à jour, fenêtre ouverte ou non.
 */
const etat = ((globalThis as { __babioleVie?: { dernier: number; minuterie?: NodeJS.Timeout } }).__babioleVie ??= {
  dernier: 0,
});

/** Arrête le processus quand plus aucune fenêtre de Babiole ne donne signe de vie. */
export function arretAutomatique(): void {
  if (etat.minuterie) return;
  etat.minuterie = setInterval(() => {
    if (etat.dernier > 0 && Date.now() - etat.dernier > DELAI_ARRET) {
      console.log('Plus aucune fenêtre de Babiole : arrêt du serveur.');
      process.exit(0);
    }
  }, 15_000);
  etat.minuterie.unref();
}

/** Signe de vie : répond « ok ». */
export function vie(_req: IncomingMessage, res: ServerResponse): void {
  etat.dernier = Date.now();
  res.setHeader('Cache-Control', 'no-store');
  res.end('ok');
}

/** Fichier ouvert d'un double-clic : seulement les formats que Babiole sait lire. */
export function fichier(req: IncomingMessage, res: ServerResponse): void {
  const chemin = new URL(req.url ?? '', 'http://localhost').searchParams.get('chemin') ?? '';
  if (!/\.(babiole|stl|obj)$/i.test(chemin)) {
    res.statusCode = 400;
    res.end('format refusé');
    return;
  }
  readFile(chemin).then(
    (data) => res.end(data),
    () => {
      res.statusCode = 404;
      res.end('fichier introuvable');
    },
  );
}

/** Les adresses, sans le préfixe /__babiole (comme les reçoit un middleware Vite monté dessus). */
export const ROUTES: Record<string, (req: IncomingMessage, res: ServerResponse) => void> = {
  '/__babiole/vie': vie,
  '/__babiole/fichier': fichier,
  '/__babiole/bibliotheque': (req, res) => void bibliotheque(req, res),
};
