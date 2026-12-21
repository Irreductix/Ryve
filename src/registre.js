// Registre d'un équipement : ce qui a été fait dessus, quand, par qui, avec quel résultat et quelles pièces.
// Une ligne écrite ne se modifie pas : une erreur se corrige par une nouvelle ligne.

import path from 'node:path';

import { ouvrirDb, transaction } from './db.js';
import { tracer } from './audit.js';
import { nomsActeurs } from './administration.js';
import { deposer, valider } from './preuves.js';

export const NATURES = { entretien: 'Entretien', controle: 'Contrôle', reparation: 'Réparation', etat: 'État', autre: 'Autre' };
export const RESULTATS = { conforme: 'Conforme', reserve: 'Conforme avec réserve', non_conforme: 'Non conforme' };
// Un équipement n'est pas « en stock » : il sert, il est arrêté, ou il est parti.
export const SERVICE = { stock: 'En service', attribue: 'En service', reparation: "À l'arrêt", sorti: 'Réformé' };

const net = (v, max = 200) => String(v ?? '').trim().slice(0, max);
export const aujourdhui = () => new Date().toISOString().slice(0, 10);

// « 03/02/2026 », « 2026-02-03 », avec ou sans heure : les tableurs écrivent les deux.
export function lireDate(v, champ = 'date') {
  const t = net(v, 40).split(/[ T]/)[0];
  if (!t) return null;
  const fr = t.match(/^(\d{1,2})[/.-](\d{1,2})[/.-](\d{4}|\d{2})$/);
  const iso = fr ? `${fr[3].length === 2 ? `20${fr[3]}` : fr[3]}-${fr[2].padStart(2, '0')}-${fr[1].padStart(2, '0')}` : t;
  const d = new Date(`${iso}T00:00:00Z`);
  if (!/^\d{4}-\d{2}-\d{2}$/.test(iso) || Number.isNaN(d.getTime()) || d.toISOString().slice(0, 10) !== iso) throw new Error(`${champ} illisible : ${t}`);
  return iso;
}

export function lireMontant(v, champ = 'montant') {
  const t = net(v, 40).replace(/[\s\u00a0\u202f€]/g, '').replace(',', '.');
  if (!t) return null;
  if (!/^\d+(\.\d+)?$/.test(t)) throw new Error(`${champ} illisible : ${net(v, 40)}`);
  return Math.round(Number(t) * 100) / 100;
}

const appareil = (id) => {
  const m = ouvrirDb()
    .prepare('SELECT m.*, ty.equipe_id, ty.attribuable FROM materiels m JOIN types_materiel ty ON ty.id = m.type_id WHERE m.id = ?').get(Number(id));
  if (!m) throw new Error('Équipement introuvable.');
  return m;
};

/**
 * @param {string} acteur
 * @param {number} id
 * @param {{ nature?: string, faitLe?: string, intervenant?: string, texte: string, resultat?: string, minutes?: any, cout?: any,
 *   interventionId?: number | null, planId?: number | null, prevuLe?: string | null, trace?: boolean }} ligne
 */
export function consigner(acteur, id, {
  nature = 'entretien', faitLe = '', intervenant = '', texte, resultat = '', minutes = '', cout = '', interventionId = null, planId = null, prevuLe = null, trace = true,
}) {
  if (!Object.hasOwn(NATURES, nature)) throw new Error('Dites de quoi il s’agit : entretien, contrôle ou réparation.');
  const t = net(texte, 2000);
  if (!t) throw new Error('Dites en une phrase ce qui a été fait.');
  const le = lireDate(faitLe, 'Date') ?? aujourdhui();
  if (le > aujourdhui()) throw new Error('Cette date est dans le futur : le registre dit ce qui a été fait.');
  if (resultat && !Object.hasOwn(RESULTATS, resultat)) throw new Error('Résultat inconnu.');
  if (nature === 'controle' && !resultat) throw new Error('Un contrôle a un résultat : conforme, avec réserve, ou non conforme.');
  const m = appareil(id);
  const operation = Number(ouvrirDb()
    .prepare(
      `INSERT INTO operations (materiel_id, intervention_id, plan_id, nature, fait_le, intervenant, texte, resultat, minutes, cout, prevu_le, saisi_par)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    )
    .run(m.id, interventionId, planId, nature, le, net(intervenant) || nomsActeurs()(acteur), t, resultat || null,
      Math.max(0, Math.round(Number(minutes) || 0)) || null, lireMontant(cout, 'Coût'), prevuLe, acteur).lastInsertRowid);
  if (trace) tracer(acteur, 'equipement:consigner', { entite: 'materiel', entiteId: m.id, details: { inventaire: m.inventaire, nature, fait_le: le, resultat: resultat || null } });
  return operation;
}

export function operationsDe(id) {
  const db = ouvrirDb();
  const pieces = new Map();
  for (const d of db.prepare('SELECT * FROM documents WHERE materiel_id = ? ORDER BY id').all(Number(id))) pieces.set(d.operation_id, [...(pieces.get(d.operation_id) ?? []), d]);
  return db
    .prepare('SELECT o.*, p.libelle AS plan FROM operations o LEFT JOIN plans_entretien p ON p.id = o.plan_id WHERE o.materiel_id = ? ORDER BY o.fait_le DESC, o.id DESC')
    .all(Number(id)).map((o) => ({ ...o, documents: pieces.get(o.id) ?? [] }));
}

// Arrêter, remettre en service, réformer. Ce qui est confié à un agent se gère depuis la fiche du matériel.
export function changerService(acteur, id, { etat, motif = '' }) {
  if (!['stock', 'reparation', 'sorti'].includes(etat)) throw new Error('État inconnu.');
  const raison = net(motif, 300);
  return transaction(() => {
    const m = appareil(id);
    if (m.attribuable) throw new Error('Ce matériel est confié à des agents : son état se change depuis la page Matériel.');
    if (m.etat === etat) throw new Error(`Cet équipement est déjà « ${SERVICE[etat]} ».`);
    if (m.etat === 'sorti') throw new Error('Cet équipement est réformé.');
    if (!raison) throw new Error(etat === 'stock' ? 'Dites ce qui permet de le remettre en service.' : 'Dites pourquoi.');
    ouvrirDb()
      .prepare("UPDATE materiels SET etat = ?, motif_sortie = ?, sorti_le = ?, maj_le = datetime('now') WHERE id = ?")
      .run(etat, etat === 'stock' ? null : raison, etat === 'sorti' ? aujourdhui() : null, m.id);
    const geste = { stock: 'Remis en service', reparation: "Mis à l'arrêt", sorti: 'Réformé' }[etat];
    consigner(acteur, m.id, { nature: 'etat', texte: `${geste} : ${raison}`, trace: false });
    tracer(acteur, 'equipement:etat', { entite: 'materiel', entiteId: m.id, details: { inventaire: m.inventaire, de: SERVICE[m.etat], vers: SERVICE[etat], motif: raison } });
  });
}

// --- Pièces jointes : rapport, procès-verbal, photo ------------------------------------------------

// Un même rapport couvre souvent plusieurs appareils : le fichier est gardé une fois, et cité partout.
export function joindre(acteur, operations, { tampon, nom }) {
  valider({ tampon, nom });
  const nomOrigine = path.basename(String(nom)).slice(0, 200);
  const db = ouvrirDb();
  const { sha256, nomStocke } = deposer('equipement', tampon, nomOrigine);
  const ajouter = db.prepare('INSERT INTO documents (materiel_id, operation_id, nom_origine, fichier, sha256, taille, ajoute_par) VALUES (?, ?, ?, ?, ?, ?, ?)');
  for (const id of [].concat(operations)) {
    const o = db.prepare('SELECT materiel_id FROM operations WHERE id = ?').get(Number(id));
    if (!o) throw new Error('Opération introuvable.');
    ajouter.run(o.materiel_id, Number(id), nomOrigine, nomStocke, sha256, tampon.length, acteur);
  }
  tracer(acteur, 'equipement:joindre', { details: { nom: nomOrigine, sha256, operations: [].concat(operations).length } });
}

export const documentParId = (id) => ouvrirDb().prepare('SELECT * FROM documents WHERE id = ?').get(Number(id)) ?? null;
