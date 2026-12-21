// Fil séparé : lit un tableur et essaie l'import sur une copie de la base, pendant que le serveur répond aux autres.

import { parentPort, workerData } from 'node:worker_threads';
import { DatabaseSync } from 'node:sqlite';

const { geste, base, copie, acteur, quoi, equipeId, colonnes } = workerData;
const tampon = Buffer.from(workerData.contenu);
const avancer = (faites, total) => parentPort.postMessage({ faites, total });

if (geste === 'verifier') {
  const originale = new DatabaseSync(base);
  originale.exec('PRAGMA busy_timeout = 5000');
  originale.exec(`VACUUM INTO '${copie.replace(/'/g, "''")}'`);
  originale.close();
}
// La base ouverte par ces modules est celle de DB_PATH, choisie par qui a lancé ce fil : la copie pour un essai.
const { fermerDb, ouvrirDb } = await import('./db.js');
const { lireReprise, reprendre } = await import('./reprise.js');
try {
  if (geste === 'verifier') ouvrirDb().exec('PRAGMA synchronous = OFF');
  const lecture = lireReprise(quoi, tampon, { equipeId, colonnes });
  const { entete, index, donnees, premiere } = lecture;
  if (geste === 'lire') parentPort.postMessage({ resultat: { entete, index, donnees, premiere } });
  else {
    let bilan = null;
    let manque = '';
    try {
      bilan = reprendre(acteur, quoi, tampon, { equipeId, simuler: true, colonnes, lecture, avancer });
    } catch (e) {
      manque = e.message;
    }
    const exemple = entete.map((_, i) => String(donnees.find((l) => String(l[i] ?? '').trim())?.[i] ?? ''));
    parentPort.postMessage({ resultat: { entete, index, exemple, total: donnees.length, bilan, manque } });
  }
} catch (e) {
  parentPort.postMessage({ refus: e.message });
} finally {
  fermerDb();
}
