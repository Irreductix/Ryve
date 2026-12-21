// Contrats d'entretien et pièces détachées : qui appeler, jusqu'à quand, et ce qui reste sur l'étagère.

import { ouvrirDb, transaction } from './db.js';
import { tracer } from './audit.js';
import { ajouterPeriode } from './preventif.js';
import { lireDate, lireMontant, aujourdhui } from './registre.js';

const net = (v, max = 200) => String(v ?? '').trim().slice(0, max);
const requis = (v, message, max) => {
  const t = net(v, max);
  if (!t) throw new Error(message);
  return t;
};
const parmi = (alias, equipes) => (equipes.length ? `${alias}.equipe_id IN (${equipes.map(() => '?').join(',')})` : '0');

// --- Contrats ------------------------------------------------------------------------------------

const CONTRAT = `SELECT c.*, e.libelle AS equipe, (SELECT COUNT(*) FROM materiels m WHERE m.contrat_id = c.id AND m.etat <> 'sorti') AS nb
  FROM contrats c JOIN equipes e ON e.id = c.equipe_id`;

export const contratParId = (id) => ouvrirDb().prepare(`${CONTRAT} WHERE c.id = ?`).get(Number(id)) ?? null;
export const listerContrats = (equipes, { clos = true } = {}) =>
  ouvrirDb().prepare(`${CONTRAT} WHERE ${parmi('c', equipes)} ${clos ? '' : 'AND c.clos = 0'} ORDER BY c.clos, c.fin IS NULL, c.fin, c.libelle`).all(...equipes);

// Passé la date de préavis, le contrat se reconduit ou s'éteint sans qu'on ait choisi.
export function etatContrat(c, jour = aujourdhui()) {
  if (c.clos) return { cle: 'clos', libelle: 'Clos' };
  if (!c.fin) return { cle: 'ok', libelle: 'Sans date de fin' };
  if (c.fin < jour) return { cle: 'fini', libelle: 'Terminé' };
  const decider = ajouterPeriode(c.fin, -c.preavis_jours, 'jour');
  if (decider <= ajouterPeriode(jour, 60, 'jour')) return { cle: 'decider', libelle: 'À décider', avant: decider < jour ? null : decider };
  return { cle: 'ok', libelle: 'En cours' };
}
export const contratsADecider = (equipes) => listerContrats(equipes, { clos: false }).filter((c) => ['fini', 'decider'].includes(etatContrat(c).cle));

/** @param {string} acteur @param {any} c */
export function enregistrerContrat(acteur, { id = 0, equipeId, ...c }) {
  const debut = lireDate(c.debut, 'Début');
  const fin = lireDate(c.fin, 'Fin');
  if (debut && fin && fin < debut) throw new Error('Le contrat finirait avant de commencer.');
  const champs = {
    equipe_id: equipeId, prestataire: requis(c.prestataire, 'Indiquez avec quelle société.', 120), libelle: requis(c.libelle, 'Donnez un nom au contrat.', 160), numero: net(c.numero, 80) || null,
    telephone: net(c.telephone, 40) || null, courriel: net(c.courriel, 200) || null, debut, fin, preavis_jours: Math.min(Math.max(Math.round(Number(c.preavisJours) || 0), 0), 730),
    montant: lireMontant(c.montant, 'Montant'), couverture: net(c.couverture, 1000) || null, clos: c.clos ? 1 : 0,
  };
  const db = ouvrirDb();
  const noms = Object.keys(champs);
  let contratId = id;
  if (id) {
    const r = db.prepare(`UPDATE contrats SET ${noms.map((n) => `${n} = ?`).join(', ')} WHERE id = ? AND equipe_id = ?`).run(...Object.values(champs), id, equipeId);
    if (!r.changes) throw new Error('Contrat introuvable.');
  } else contratId = Number(db.prepare(`INSERT INTO contrats (${noms.join(', ')}) VALUES (${noms.map(() => '?').join(', ')})`).run(...Object.values(champs)).lastInsertRowid);
  tracer(acteur, 'contrat:enregistrer', { entite: 'contrat', entiteId: contratId, details: { libelle: champs.libelle, prestataire: champs.prestataire, fin, clos: Boolean(champs.clos) } });
  return contratId;
}

// Un numéro par ligne, ou séparés par des virgules : on couvre dix appareils d'un coup.
export function couvrir(acteur, contratId, saisie, { retirer = 0 } = {}) {
  const c = contratParId(contratId);
  if (!c) throw new Error('Contrat introuvable.');
  const db = ouvrirDb();
  if (retirer) {
    db.prepare('UPDATE materiels SET contrat_id = NULL WHERE id = ? AND contrat_id = ?').run(retirer, c.id);
    tracer(acteur, 'contrat:retirer', { entite: 'contrat', entiteId: c.id, details: { equipement: retirer } });
    return 0;
  }
  const numeros = [...new Set(net(saisie, 20000).split(/[\s,;]+/).filter(Boolean))];
  if (!numeros.length) throw new Error("Tapez au moins un numéro d'inventaire.");
  return transaction(() => {
    const trouver = db.prepare('SELECT m.id FROM materiels m JOIN types_materiel ty ON ty.id = m.type_id WHERE m.inventaire = ? AND ty.equipe_id = ?');
    const inconnus = numeros.filter((n) => !trouver.get(n, c.equipe_id));
    if (inconnus.length) throw new Error(`Numéros inconnus de l'équipe ${c.equipe} : ${inconnus.slice(0, 10).join(', ')}.`);
    for (const n of numeros) db.prepare('UPDATE materiels SET contrat_id = ? WHERE id = ?').run(c.id, trouver.get(n, c.equipe_id).id);
    tracer(acteur, 'contrat:couvrir', { entite: 'contrat', entiteId: c.id, details: { equipements: numeros.length } });
    return numeros.length;
  });
}

// --- Pièces ----------------------------------------------------------------------------------------

export const pieceParId = (id) => ouvrirDb().prepare('SELECT p.*, e.libelle AS equipe FROM pieces p JOIN equipes e ON e.id = p.equipe_id WHERE p.id = ?').get(Number(id)) ?? null;
export function listerPieces(equipes, { q = '', manquantes = false, actives = true } = {}) {
  const t = net(q, 100);
  return ouvrirDb()
    .prepare(
      `SELECT p.*, e.libelle AS equipe FROM pieces p JOIN equipes e ON e.id = p.equipe_id WHERE ${parmi('p', equipes)} ${actives ? 'AND p.actif = 1' : ''}
        ${manquantes ? 'AND p.quantite <= p.seuil' : ''} ${t ? 'AND (p.reference LIKE ? OR p.libelle LIKE ? OR p.emplacement LIKE ? OR p.fournisseur LIKE ?)' : ''} ORDER BY p.libelle, p.reference LIMIT 1000`,
    )
    .all(...equipes, ...(t ? Array(4).fill(`%${t}%`) : []));
}
export const mouvementsDe = (pieceId, { limite = 100 } = {}) => ouvrirDb()
  .prepare('SELECT v.*, m.inventaire FROM piece_mouvements v LEFT JOIN materiels m ON m.id = v.materiel_id WHERE v.piece_id = ? ORDER BY v.id DESC LIMIT ?').all(Number(pieceId), limite);
export const piecesUtilisees = ({ interventionId = 0, materielId = 0 }) => ouvrirDb()
  .prepare(`SELECT v.*, p.libelle, p.reference FROM piece_mouvements v JOIN pieces p ON p.id = v.piece_id WHERE v.quantite < 0 AND ${interventionId ? 'v.intervention_id' : 'v.materiel_id'} = ? ORDER BY v.id DESC LIMIT 200`)
  .all(Number(interventionId || materielId));

const entier = (v, message) => {
  const n = Number(net(v, 12) || NaN);
  if (!Number.isInteger(n) || n < 0 || n > 1000000) throw new Error(message);
  return n;
};

function bouger(acteur, pieceId, quantite, motif, { interventionId = null, materielId = null } = {}) {
  const db = ouvrirDb();
  // Conditionné au stock : deux techniciens ne prennent pas la même dernière pièce.
  const r = db.prepare('UPDATE pieces SET quantite = quantite + ? WHERE id = ? AND quantite + ? >= 0').run(quantite, pieceId, quantite);
  if (!r.changes) throw new Error(`Il n'en reste que ${pieceParId(pieceId)?.quantite ?? 0}.`);
  db.prepare('INSERT INTO piece_mouvements (piece_id, quantite, motif, intervention_id, materiel_id, auteur) VALUES (?, ?, ?, ?, ?, ?)').run(pieceId, quantite, net(motif, 300) || null, interventionId, materielId, acteur);
}

/** @param {string} acteur @param {any} p */
export function enregistrerPiece(acteur, { id = 0, equipeId, ...p }) {
  const db = ouvrirDb();
  const champs = {
    equipe_id: equipeId, reference: requis(p.reference, 'Indiquez la référence.', 80), libelle: requis(p.libelle, 'Donnez un nom à la pièce.', 160), seuil: entier(p.seuil || '0', "Le seuil d'alerte est un nombre entier."),
    emplacement: net(p.emplacement, 120) || null, fournisseur: net(p.fournisseur, 120) || null, prix: lireMontant(p.prix, 'Prix'), actif: p.actif === false ? 0 : 1,
  };
  if (db.prepare('SELECT 1 FROM pieces WHERE equipe_id = ? AND reference = ? AND id <> ?').get(equipeId, champs.reference, id)) throw new Error(`La référence ${champs.reference} existe déjà.`);
  const noms = Object.keys(champs);
  return transaction(() => {
    let pieceId = id;
    if (id) {
      const r = db.prepare(`UPDATE pieces SET ${noms.map((n) => `${n} = ?`).join(', ')} WHERE id = ? AND equipe_id = ?`).run(...Object.values(champs), id, equipeId);
      if (!r.changes) throw new Error('Pièce introuvable.');
    } else {
      pieceId = Number(db.prepare(`INSERT INTO pieces (${noms.join(', ')}) VALUES (${noms.map(() => '?').join(', ')})`).run(...Object.values(champs)).lastInsertRowid);
      const n = entier(p.quantite || '0', 'La quantité est un nombre entier.');
      if (n) bouger(acteur, pieceId, n, 'Stock de départ');
    }
    tracer(acteur, 'piece:enregistrer', { entite: 'piece', entiteId: pieceId, details: { reference: champs.reference, libelle: champs.libelle } });
    return pieceId;
  });
}

// Entrée d'une livraison, ou comptage de l'étagère : l'écart est gardé, avec son auteur.
export function approvisionner(acteur, id, { geste, quantite, motif = '' }) {
  const p = pieceParId(id);
  if (!p) throw new Error('Pièce introuvable.');
  const n = entier(quantite, 'La quantité est un nombre entier.');
  const ecart = geste === 'compter' ? n - p.quantite : n;
  if (!ecart) throw new Error(geste === 'compter' ? 'Le compte est déjà bon.' : 'Indiquez combien.');
  return transaction(() => {
    bouger(acteur, p.id, ecart, net(motif) || (geste === 'compter' ? 'Comptage' : 'Livraison'));
    tracer(acteur, 'piece:approvisionner', { entite: 'piece', entiteId: p.id, details: { reference: p.reference, ecart } });
  });
}

/** @param {string} acteur @param {number} id @param {{ quantite: any, equipes: number[], interventionId?: number | null, materielId?: number | null }} sortie */
export function sortirPiece(acteur, id, { quantite, equipes, interventionId = null, materielId = null }) {
  const p = pieceParId(id);
  if (!p?.actif || !equipes.includes(p.equipe_id)) throw new Error('Choisissez une pièce de votre stock.');
  const n = entier(quantite, 'La quantité est un nombre entier.');
  if (!n) throw new Error('Indiquez combien.');
  return transaction(() => {
    bouger(acteur, p.id, -n, null, { interventionId, materielId });
    tracer(acteur, 'piece:sortir', { entite: 'piece', entiteId: p.id, details: { reference: p.reference, quantite: n, intervention: interventionId } });
    return pieceParId(p.id);
  });
}
