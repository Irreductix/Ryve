// Entretien périodique : ce qui revient, tous les combien, sur quels équipements, et la prochaine date de chacun.

import { ouvrirDb, transaction } from './db.js';
import { tracer } from './audit.js';
import { consigner, changerService, joindre, lireDate, aujourdhui } from './registre.js';

export const UNITES = { jour: 'jours', semaine: 'semaines', mois: 'mois', an: 'ans' };
export const periode = (p) => (p.tous_les === 1 ? { jour: 'tous les jours', semaine: 'toutes les semaines', mois: 'tous les mois', an: 'tous les ans' }[p.unite]
  : `${p.unite === 'semaine' ? 'toutes' : 'tous'} les ${p.tous_les} ${UNITES[p.unite]}`);

const net = (v, max = 200) => String(v ?? '').trim().slice(0, max);
const requis = (v, message, max) => {
  const t = net(v, max);
  if (!t) throw new Error(message);
  return t;
};

// Le 31 janvier plus un mois tombe le 28 février, pas le 3 mars.
export function ajouterPeriode(date, tousLes, unite) {
  const d = new Date(`${date}T00:00:00Z`);
  if (unite === 'jour' || unite === 'semaine') d.setUTCDate(d.getUTCDate() + tousLes * (unite === 'semaine' ? 7 : 1));
  else {
    const jour = d.getUTCDate();
    d.setUTCDate(1);
    d.setUTCMonth(d.getUTCMonth() + tousLes * (unite === 'an' ? 12 : 1));
    d.setUTCDate(Math.min(jour, new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth() + 1, 0)).getUTCDate()));
  }
  return d.toISOString().slice(0, 10);
}

const PLAN = `SELECT p.*, ty.libelle AS type_libelle, ty.equipe_id, e.libelle AS equipe,
    (SELECT COUNT(*) FROM echeances x JOIN materiels m ON m.id = x.materiel_id WHERE x.plan_id = p.id AND m.etat <> 'sorti') AS nb
  FROM plans_entretien p JOIN types_materiel ty ON ty.id = p.type_id JOIN equipes e ON e.id = ty.equipe_id`;

export const planParId = (id) => ouvrirDb().prepare(`${PLAN} WHERE p.id = ?`).get(Number(id)) ?? null;
export const listerPlans = ({ equipes = null, typeId = 0 } = {}) =>
  ouvrirDb().prepare(`${PLAN} ORDER BY p.actif DESC, ty.libelle, p.libelle`).all()
    .filter((p) => (!equipes || equipes.includes(p.equipe_id)) && (!typeId || p.type_id === typeId));

// La date part du dernier entretien fait, sinon de la mise en service. Repris sans historique, un appareil
// de dix ans est à voir maintenant : il n'a pas neuf ans de retard.
export function prochaineDate(plan, materiel) {
  const dernier = ouvrirDb().prepare('SELECT MAX(fait_le) AS le FROM operations WHERE plan_id = ? AND materiel_id = ?').get(plan.id, materiel.id).le;
  if (dernier) return ajouterPeriode(dernier, plan.tous_les, plan.unite);
  const date = ajouterPeriode(materiel.mise_en_service ?? aujourdhui(), plan.tous_les, plan.unite);
  return date < aujourdhui() ? aujourdhui() : date;
}

const inscrire = (planId, materielId, prochaine) =>
  ouvrirDb().prepare('INSERT OR IGNORE INTO echeances (plan_id, materiel_id, prochaine) VALUES (?, ?, ?)').run(planId, materielId, prochaine).changes;

// Un équipement qui arrive hérite des entretiens de son type.
export function programmer(materiel) {
  let n = 0;
  for (const p of ouvrirDb().prepare('SELECT * FROM plans_entretien WHERE type_id = ? AND tout_le_type = 1 AND actif = 1').all(materiel.type_id)) {
    n += inscrire(p.id, materiel.id, prochaineDate(p, materiel));
  }
  return n;
}

/** @param {any} plan */
const lirePlan = ({ libelle, nature = 'entretien', tousLes, unite, reglementaire = false, consignes = '' }) => {
  const n = Math.round(Number(tousLes));
  if (!(n >= 1 && n <= 520) || !Object.hasOwn(UNITES, unite)) throw new Error('Dites tous les combien : par exemple 12 mois.');
  return [requis(libelle, "Donnez un nom à cet entretien.", 120), nature === 'controle' ? 'controle' : 'entretien', n, unite, reglementaire ? 1 : 0, net(consignes, 4000) || null];
};

/**
 * @param {string} acteur
 * @param {{ libelle: string, typeId: number, nature?: string, tousLes: any, unite: string, reglementaire?: boolean, consignes?: string,
 *   materielId?: number, premiere?: string, etalerMois?: any, inscrits?: boolean }} plan
 */
export function creerPlan(acteur, { typeId, materielId = 0, premiere = '', etalerMois = 0, inscrits = true, ...champs }) {
  const db = ouvrirDb();
  const type = db.prepare('SELECT * FROM types_materiel WHERE id = ? AND equipe_id IS NOT NULL').get(Number(typeId));
  if (!type) throw new Error('Choisissez un type d’équipement entretenu par une équipe.');
  const valeurs = lirePlan(champs);
  const debut = lireDate(premiere, 'Première date');
  const etaler = Math.min(Math.max(Math.round(Number(etalerMois) || 0), 0), 60);
  return transaction(() => {
    const id = Number(db
      .prepare('INSERT INTO plans_entretien (libelle, nature, tous_les, unite, reglementaire, consignes, type_id, tout_le_type) VALUES (?, ?, ?, ?, ?, ?, ?, ?)')
      .run(...valeurs, type.id, materielId || !inscrits ? 0 : 1).lastInsertRowid);
    const plan = db.prepare('SELECT * FROM plans_entretien WHERE id = ?').get(id);
    const cibles = !inscrits ? [] : materielId
      ? db.prepare("SELECT * FROM materiels WHERE id = ? AND type_id = ? AND etat <> 'sorti'").all(Number(materielId), type.id)
      : db.prepare("SELECT * FROM materiels WHERE type_id = ? AND etat <> 'sorti' ORDER BY inventaire").all(type.id);
    // Trois cents pousse-seringues ne passent pas à l'atelier le même jour.
    const pas = cibles.length > 1 ? (etaler * 30.4) / cibles.length : 0;
    cibles.forEach((m, i) => inscrire(id, m.id, debut || pas ? ajouterPeriode(debut ?? aujourdhui(), Math.floor(i * pas), 'jour') : prochaineDate(plan, m)));
    tracer(acteur, 'entretien:planifier', { entite: 'plan_entretien', entiteId: id, details: { libelle: valeurs[0], type: type.libelle, tous_les: `${valeurs[2]} ${valeurs[3]}`, equipements: cibles.length } });
    return id;
  });
}

// Changer la périodicité recalcule les dates à partir de ce qui a été fait ; ce qui n'a jamais été fait garde la sienne.
export function modifierPlan(acteur, id, { actif = true, ...champs }) {
  const p = planParId(id);
  if (!p) throw new Error('Entretien introuvable.');
  const valeurs = lirePlan(champs);
  return transaction(() => {
    const db = ouvrirDb();
    db.prepare('UPDATE plans_entretien SET libelle = ?, nature = ?, tous_les = ?, unite = ?, reglementaire = ?, consignes = ?, actif = ? WHERE id = ?').run(...valeurs, actif ? 1 : 0, p.id);
    if (valeurs[2] !== p.tous_les || valeurs[3] !== p.unite) {
      const nouveau = planParId(p.id);
      const dater = db.prepare('UPDATE echeances SET prochaine = ? WHERE plan_id = ? AND materiel_id = ?');
      for (const m of db.prepare('SELECT m.* FROM echeances x JOIN materiels m ON m.id = x.materiel_id WHERE x.plan_id = ? AND EXISTS (SELECT 1 FROM operations o WHERE o.plan_id = x.plan_id AND o.materiel_id = m.id)').all(p.id)) {
        dater.run(prochaineDate(nouveau, m), p.id, m.id);
      }
    }
    tracer(acteur, 'entretien:modifier', { entite: 'plan_entretien', entiteId: p.id, details: { libelle: valeurs[0], tous_les: `${valeurs[2]} ${valeurs[3]}`, actif: Boolean(actif) } });
  });
}

export function suivreEquipement(acteur, planId, materielId, { suivre = true, prochaine = '' } = {}) {
  const db = ouvrirDb();
  const p = planParId(planId);
  const m = db.prepare('SELECT * FROM materiels WHERE id = ?').get(Number(materielId));
  if (!p || !m || p.type_id !== m.type_id) throw new Error("Cet entretien ne concerne pas ce type d'équipement.");
  const date = lireDate(prochaine, 'Date');
  if (!suivre) db.prepare('DELETE FROM echeances WHERE plan_id = ? AND materiel_id = ?').run(p.id, m.id);
  else {
    db.prepare('INSERT INTO echeances (plan_id, materiel_id, prochaine) VALUES (?, ?, ?) ON CONFLICT (plan_id, materiel_id) DO UPDATE SET prochaine = excluded.prochaine')
      .run(p.id, m.id, date ?? prochaineDate(p, m));
  }
  tracer(acteur, suivre ? 'entretien:dater' : 'entretien:retirer', { entite: 'materiel', entiteId: m.id, details: { inventaire: m.inventaire, entretien: p.libelle, ...(date ? { prochaine: date } : {}) } });
}

// --- Ce qui arrive ------------------------------------------------------------------------------

const DANS = `FROM echeances x JOIN plans_entretien p ON p.id = x.plan_id JOIN materiels m ON m.id = x.materiel_id
  JOIN types_materiel ty ON ty.id = m.type_id LEFT JOIN lieux l ON l.id = m.lieu_id LEFT JOIN ufs u ON u.id = m.uf_id`;

/** @param {{ equipes?: number[] | null, avant?: string, apres?: string, typeId?: number, planId?: number, materielId?: number, q?: string }} [criteres] */
function filtre({ equipes = null, avant = '', apres = '', typeId = 0, planId = 0, materielId = 0, q = '' } = {}) {
  const cond = ['p.actif = 1', "m.etat <> 'sorti'"];
  const args = [];
  const un = (sql, ...v) => { cond.push(sql); args.push(...v); };
  if (equipes) un(equipes.length ? `ty.equipe_id IN (${equipes.map(() => '?').join(',')})` : '0', ...equipes);
  if (avant) un('x.prochaine < ?', avant);
  if (apres) un('x.prochaine >= ?', apres);
  if (typeId) un('m.type_id = ?', typeId);
  if (planId) un('p.id = ?', planId);
  if (materielId) un('m.id = ?', materielId);
  const t = net(q, 100);
  if (t) un('(m.inventaire LIKE ? OR m.modele LIKE ? OR m.marque LIKE ? OR l.nom LIKE ? OR m.lieu_libre LIKE ? OR u.libelle LIKE ? OR p.libelle LIKE ?)', ...Array(7).fill(`%${t}%`));
  return { where: `WHERE ${cond.join(' AND ')}`, args };
}

/** @param {{ limite?: number, [critere: string]: any }} [options] */
export function listerEcheances({ limite = 300, ...criteres } = {}) {
  const { where, args } = filtre(criteres);
  return ouvrirDb()
    .prepare(
      `SELECT x.prochaine, x.plan_id, p.libelle AS plan, p.nature, p.tous_les, p.unite, p.reglementaire, p.consignes, m.id, m.inventaire, m.marque, m.modele, m.etat,
              m.criticite, ty.libelle AS type_libelle, ty.equipe_id, COALESCE(l.nom, m.lieu_libre) AS lieu, u.libelle AS service,
              (SELECT MAX(o.fait_le) FROM operations o WHERE o.plan_id = p.id AND o.materiel_id = m.id) AS dernier
         ${DANS} ${where} ORDER BY x.prochaine, p.reglementaire DESC, m.criticite DESC, m.inventaire LIMIT ?`,
    )
    .all(...args, limite);
}

export function compterEcheances(criteres = {}) {
  const { where, args } = filtre(criteres);
  return ouvrirDb().prepare(`SELECT COUNT(*) n ${DANS} ${where}`).get(...args).n;
}

/**
 * Un compte rendu pour un ou plusieurs équipements. `cibles` : « entretien-équipement », comme les cases cochées.
 * @param {string} acteur
 * @param {string[]} cibles
 * @param {{ faitLe?: string, intervenant?: string, texte?: string, resultat?: string, minutes?: any, cout?: any, arreter?: boolean, equipes?: number[] | null,
 *   piece?: { tampon: Buffer, nom: string } | null }} compteRendu
 */
export function faireEntretiens(acteur, cibles, { faitLe = '', intervenant = '', texte = '', resultat = '', minutes = '', cout = '', arreter = false, equipes = null, piece = null }) {
  if (!cibles.length) throw new Error('Cochez au moins un équipement.');
  const le = lireDate(faitLe, 'Date') ?? aujourdhui();
  return transaction(() => {
    const db = ouvrirDb();
    const operations = cibles.map((c) => {
      const [planId, materielId] = String(c).split('-').map(Number);
      const e = listerEcheances({ planId, materielId, equipes })[0];
      if (!planId || !materielId || !e) throw new Error('Un des entretiens cochés n’existe plus : rechargez la page.');
      // Un compte rendu ancien, saisi après coup, ne répond pas à la date attendue et ne la fait pas reculer.
      const prevuLe = e.dernier && e.dernier > le ? null : e.prochaine;
      const id = consigner(acteur, e.id, { intervenant, minutes, cout, nature: e.nature, faitLe: le, texte: net(texte, 2000) || `${e.plan} fait.`, resultat, planId, prevuLe });
      const { le: dernier } = db.prepare('SELECT MAX(fait_le) AS le FROM operations WHERE plan_id = ? AND materiel_id = ?').get(planId, e.id);
      db.prepare('UPDATE echeances SET prochaine = ? WHERE plan_id = ? AND materiel_id = ?').run(ajouterPeriode(dernier, e.tous_les, e.unite), planId, e.id);
      if (arreter && resultat === 'non_conforme' && e.etat === 'stock') {
        const { attribuable } = db.prepare('SELECT ty.attribuable FROM materiels m JOIN types_materiel ty ON ty.id = m.type_id WHERE m.id = ?').get(e.id);
        if (!attribuable) changerService(acteur, e.id, { etat: 'reparation', motif: `${e.plan}, non conforme` });
      }
      return id;
    });
    if (piece) joindre(acteur, operations, piece);
    return operations;
  });
}
