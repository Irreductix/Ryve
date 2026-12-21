// Vérifier et importer un gros fichier sans bloquer personne : l'essai tourne à côté, l'écriture se fait par petits lots.

import fs from 'node:fs';
import path from 'node:path';
import { Worker } from 'node:worker_threads';

import { config } from './config.js';
import { REPRISES, reprendreParLots, marquerImport, retirerFichier } from './reprise.js';

const JOUR = 86400000;
const PREFIXE = 'verification-';

/**
 * @typedef {{ login: string, fichier: any, geste: 'verifier' | 'importer', colonnes: Record<string, number> | null, faites: number, total: number,
 *   termine: boolean, resultat: any, refus: string, erreur: string, le: number, vu: boolean, fin: Promise<void> }} Travail
 */
/** @type {Map<number, Travail>} */
const travaux = new Map();
// Un à la fois : deux gros fichiers ne se disputent ni la mémoire ni la base.
let file = Promise.resolve();

export const travailDe = (login, id) => {
  const t = travaux.get(Number(id));
  return t?.login === login ? t : null;
};

const effacer = (copie) => {
  for (const suite of ['', '-wal', '-shm', '-journal']) fs.rmSync(copie + suite, { force: true, maxRetries: 3, retryDelay: 50 });
};

// Une copie laissée par un arrêt brutal contient toute la base : elle ne doit pas traîner.
export function effacerCopies() {
  const dossier = path.dirname(config.dbPath);
  if (!fs.existsSync(dossier)) return 0;
  const restes = fs.readdirSync(dossier).filter((n) => n.startsWith(PREFIXE));
  for (const n of restes) fs.rmSync(path.join(dossier, n), { force: true });
  return restes.length;
}

/** @param {Travail} t @param {'verifier' | 'lire'} geste */
function atelier(t, geste) {
  const f = t.fichier;
  const copie = path.join(path.dirname(config.dbPath), `${PREFIXE}${process.pid}-${f.id}-${Date.now()}.db`);
  return new Promise((resolve, reject) => {
    let suite = () => reject(new Error('La lecture du fichier s’est arrêtée avant la fin.'));
    const fil = new Worker(new URL('./reprise-atelier.js', import.meta.url), {
      env: { ...process.env, DB_PATH: geste === 'verifier' ? copie : config.dbPath },
      workerData: { geste, base: config.dbPath, copie, acteur: t.login, quoi: f.quoi, equipeId: f.equipe_id, colonnes: t.colonnes, contenu: f.contenu },
    });
    fil.on('message', (m) => {
      if (m.total) Object.assign(t, m);
      else if (m.refus !== undefined) suite = () => { t.refus = m.refus; resolve(null); };
      else suite = () => resolve(m.resultat);
    });
    fil.on('error', (e) => { suite = () => reject(e); });
    fil.on('exit', () => {
      if (geste === 'verifier') effacer(copie);
      suite();
    });
  });
}

const GESTES = {
  verifier: (t) => atelier(t, 'verifier'),
  importer: async (t) => {
    const f = t.fichier;
    const lu = await atelier(t, 'lire');
    if (!lu) return null;
    t.total = lu.donnees.length;
    marquerImport(f.id);
    const bilan = await reprendreParLots(t.login, f.quoi, { def: REPRISES[f.quoi], ...lu }, {
      equipeId: f.equipe_id, colonnes: t.colonnes, avancer: (faites, total) => Object.assign(t, { faites, total }),
    });
    retirerFichier(f.id);
    return bilan;
  },
};

/** @param {string} login @param {any} fichier @param {'verifier' | 'importer'} geste @param {Record<string, number> | null} [colonnes] */
export function lancer(login, fichier, geste, colonnes = null) {
  const enCours = travailDe(login, fichier.id);
  // Deux clics sur « Importer » ne font qu'un import.
  if (enCours?.geste === 'importer' && !enCours.erreur && !enCours.refus) return enCours;
  for (const [id, t] of travaux) if (t.termine && Date.now() - t.le > JOUR) travaux.delete(id);
  /** @type {Travail} */
  const t = { login, fichier, geste, colonnes, faites: 0, total: 0, termine: false, resultat: null, refus: '', erreur: '', le: Date.now(), vu: false, fin: Promise.resolve() };
  travaux.set(Number(fichier.id), t);
  t.fin = file.then(async () => {
    try {
      t.resultat = await GESTES[geste](t);
    } catch (e) {
      console.error(`[${config.nom}] reprise :`, e);
      t.erreur = e.message;
    }
    t.termine = true;
    // Le contenu n'a plus à rester en mémoire une fois lu.
    t.fichier = { ...fichier, contenu: null };
  });
  file = t.fin;
  return t;
}

// Un petit fichier est prêt avant qu'on ait le temps d'afficher une attente.
export async function attendre(t, ms = 1500) {
  let minuterie;
  await Promise.race([t.fin, new Promise((r) => { minuterie = setTimeout(r, ms); })]);
  clearTimeout(minuterie);
  return t.termine;
}
