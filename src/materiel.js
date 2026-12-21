// Matériel confié aux agents et aux services : parc, attributions, demandes.

import { ouvrirDb, transaction } from './db.js';
import { tracer } from './audit.js';
import { trouverOuCreerAgent, dateFinValide } from './habilitations.js';
import { retoursAttendus } from './retours.js';

export const ETATS = { stock: 'En stock', attribue: 'Attribué', reparation: 'En réparation', sorti: 'Sorti du parc' };

export const RAISONS = {
  panne: 'En panne',
  casse: 'Cassé',
  perte: 'Perdu',
  vol: 'Volé',
  vetuste: 'Trop ancien ou trop lent',
};

// Ce que devient l'ancien matériel quand on le remplace.
const SUITE_RAISON = { panne: 'reparation', casse: 'reparation', perte: 'sorti', vol: 'sorti', vetuste: 'sorti' };

export const LIB_DEMANDE = { demandee: 'Demandée', remise: 'Remis', resolue: 'Réglée', refusee: 'Refusée' };

export const TYPES_COURANTS = [
  'Ordinateur portable', 'Ordinateur fixe', 'Écran', 'Téléphone', 'Tablette', 'Imprimante', 'Lecteur de carte', 'Accessoire',
];

const aujourdhui = () => new Date().toISOString().slice(0, 10);
const net = (v, max = 200) => String(v ?? '').trim().slice(0, max);
const requis = (v, message, max) => {
  const t = net(v, max);
  if (!t) throw new Error(message);
  return t;
};

// --- Types ---------------------------------------------------------------------

// Les types remis à des agents ou à des services ; `tous` ajoute ceux qu'une équipe entretient sans les confier.
export function listerTypes({ actifs = false, tous = false } = {}) {
  return ouvrirDb()
    .prepare(
      `SELECT ty.*, (SELECT COUNT(*) FROM materiels m WHERE m.type_id = ty.id) AS nb,
              (SELECT COUNT(*) FROM materiels m WHERE m.type_id = ty.id AND m.etat = 'stock') AS en_stock
         FROM types_materiel ty WHERE 1 ${actifs ? 'AND ty.actif = 1' : ''} ${tous ? '' : 'AND ty.attribuable = 1'} ORDER BY ty.ordre, ty.libelle`,
    )
    .all();
}

// Tant qu'aucun type n'est déclaré, le matériel reste invisible.
export const materielActif = () => Boolean(ouvrirDb().prepare('SELECT 1 FROM types_materiel WHERE actif = 1 AND attribuable = 1 LIMIT 1').get());

export function typeParId(id) {
  return ouvrirDb().prepare('SELECT * FROM types_materiel WHERE id = ?').get(Number(id)) ?? null;
}

/** @param {string} acteur @param {{ libelle: string, equipeId?: number | null, attribuable?: boolean }} type */
export function creerType(acteur, { libelle, equipeId = null, attribuable = true }) {
  const l = requis(libelle, 'Donnez un nom à ce type de matériel.', 80);
  const db = ouvrirDb();
  if (db.prepare('SELECT 1 FROM types_materiel WHERE libelle = ? COLLATE NOCASE').get(l)) throw new Error(`« ${l} » existe déjà.`);
  const ordre = db.prepare('SELECT COALESCE(MAX(ordre), 0) + 1 AS n FROM types_materiel').get().n;
  const id = Number(db.prepare('INSERT INTO types_materiel (libelle, ordre, equipe_id, attribuable) VALUES (?, ?, ?, ?)').run(l, ordre, equipeId || null, attribuable ? 1 : 0).lastInsertRowid);
  tracer(acteur, 'materiel:type-creer', { entite: 'type_materiel', entiteId: id, details: { libelle: l } });
  return id;
}

export function ajouterTypesCourants(acteur) {
  const connus = new Set(listerTypes().map((t) => t.libelle.toLowerCase()));
  const neufs = TYPES_COURANTS.filter((l) => !connus.has(l.toLowerCase()));
  return transaction(() => neufs.map((libelle) => creerType(acteur, { libelle })).length);
}

export function basculerType(acteur, id) {
  const t = typeParId(id);
  if (!t) throw new Error('Type de matériel introuvable.');
  ouvrirDb().prepare('UPDATE types_materiel SET actif = ? WHERE id = ?').run(t.actif ? 0 : 1, t.id);
  tracer(acteur, 'materiel:type-modifier', { entite: 'type_materiel', entiteId: t.id, details: { actif: !t.actif } });
}

// Qui l'entretient, et s'il se confie à des agents. Changer d'équipe, c'est changer qui lit son registre.
export function reglerType(acteur, id, { equipeId = null, attribuable = true }) {
  const t = typeParId(id);
  if (!t) throw new Error('Type de matériel introuvable.');
  const db = ouvrirDb();
  if (equipeId && !db.prepare('SELECT 1 FROM equipes WHERE id = ?').get(Number(equipeId))) throw new Error('Équipe introuvable.');
  if (!equipeId && !attribuable) throw new Error("Ni confié ni entretenu, ce type n'apparaîtrait nulle part : gardez au moins l'un des deux.");
  if (!attribuable && t.attribuable && db.prepare("SELECT 1 FROM materiels WHERE type_id = ? AND etat = 'attribue' LIMIT 1").get(t.id)) {
    throw new Error('Des appareils de ce type sont encore confiés à quelqu’un : reprenez-les d’abord.');
  }
  if (!equipeId && db.prepare('SELECT 1 FROM plans_entretien WHERE type_id = ? LIMIT 1').get(t.id)) throw new Error('Des entretiens sont prévus pour ce type : il lui faut une équipe.');
  if (t.equipe_id && Number(equipeId) !== t.equipe_id && db.prepare('SELECT 1 FROM materiels WHERE type_id = ? AND contrat_id IS NOT NULL LIMIT 1').get(t.id)) {
    throw new Error('Des appareils de ce type sont sous un contrat de son équipe actuelle : retirez-les d’abord du contrat.');
  }
  db.prepare('UPDATE types_materiel SET equipe_id = ?, attribuable = ? WHERE id = ?').run(Number(equipeId) || null, attribuable ? 1 : 0, t.id);
  tracer(acteur, 'materiel:type-modifier', { entite: 'type_materiel', entiteId: t.id, details: { equipe: Number(equipeId) || null, attribuable } });
}

// --- Parc ----------------------------------------------------------------------

export function creerMateriel(acteur, { inventaire, typeId, modele = '', numeroSerie = '', siteId = null }) {
  const inv = requis(inventaire, "Le numéro d'inventaire est obligatoire.", 60);
  const type = typeParId(typeId);
  if (!type) throw new Error('Choisissez un type de matériel.');
  const db = ouvrirDb();
  if (db.prepare('SELECT 1 FROM materiels WHERE inventaire = ? COLLATE NOCASE').get(inv)) throw new Error(`Le numéro ${inv} est déjà utilisé.`);
  const id = Number(db
    .prepare('INSERT INTO materiels (inventaire, type_id, modele, numero_serie, site_id) VALUES (?, ?, ?, ?, ?)')
    .run(inv, type.id, net(modele), net(numeroSerie, 100), siteId || null).lastInsertRowid);
  tracer(acteur, 'materiel:creer', { entite: 'materiel', entiteId: id, details: { inventaire: inv, type: type.libelle } });
  return id;
}

// Le parc se remplit en remettant : un numéro inconnu est enregistré si son modèle est donné.
export function retrouverOuCreer(acteur, { inventaire, modele = '', numeroSerie = '', typeId, siteId = null }) {
  const inv = requis(inventaire, "Tapez ou scannez le numéro d'inventaire du matériel remis.", 60);
  const connu = ouvrirDb().prepare('SELECT id FROM materiels WHERE inventaire = ?').get(inv);
  if (connu) return connu.id;
  if (!net(modele)) throw new Error(`Le numéro ${inv} n'est pas au parc. Vérifiez-le, ou indiquez son modèle pour l'ajouter.`);
  return creerMateriel(acteur, { inventaire: inv, typeId, modele, numeroSerie, siteId });
}

const SELECTION = `
  SELECT m.*, ty.libelle AS type_libelle, ty.equipe_id, ty.attribuable, s.nom AS site_nom,
         t.id AS attribution_id, t.du, t.date_fin, t.retour_demande_le, t.agent_id, t.uf_id,
         ag.matricule, ag.nom, ag.prenom, u.code AS uf_code, u.libelle AS uf_libelle
    FROM materiels m
    JOIN types_materiel ty ON ty.id = m.type_id
    LEFT JOIN sites s ON s.id = m.site_id
    LEFT JOIN attributions t ON t.materiel_id = m.id AND t.au IS NULL
    LEFT JOIN agents ag ON ag.id = t.agent_id
    LEFT JOIN ufs u ON u.id = t.uf_id`;

export const nomMateriel = (m) => [m.type_libelle, m.marque, m.modele].filter(Boolean).join(' ');

export const nomDetenteur = (m) =>
  m.agent_id ? `${m.nom} ${m.prenom}`.trim() : m.uf_id ? `${m.uf_code} ${m.uf_libelle}` : '';

function filtresParc({ etat = '', typeId = 0, q = '' } = {}) {
  const cond = ['m.type_id IN (SELECT id FROM types_materiel WHERE attribuable = 1)'];
  const args = [];
  if (etat === 'recuperer') {
    cond.push('(t.retour_demande_le IS NOT NULL OR t.date_fin < ?)');
    args.push(aujourdhui());
  } else if (Object.hasOwn(ETATS, etat)) {
    cond.push('m.etat = ?');
    args.push(etat);
  }
  if (Number(typeId)) {
    cond.push('m.type_id = ?');
    args.push(Number(typeId));
  }
  const terme = net(q, 100);
  if (terme) {
    cond.push(`(m.inventaire LIKE ? OR m.numero_serie LIKE ? OR m.modele LIKE ? OR ag.nom LIKE ? OR ag.prenom LIKE ?
      OR ag.matricule LIKE ? OR u.code LIKE ? OR u.libelle LIKE ?)`);
    args.push(...Array(8).fill(`%${terme}%`));
  }
  return { where: cond.length ? `WHERE ${cond.join(' AND ')}` : '', args };
}

export function listerMateriels({ etat = '', typeId = 0, q = '', limite = 50, offset = 0 } = {}) {
  const { where, args } = filtresParc({ etat, typeId, q });
  return ouvrirDb().prepare(`${SELECTION} ${where} ORDER BY m.inventaire LIMIT ? OFFSET ?`).all(...args, limite, offset);
}

export function compterMateriels(criteres = {}) {
  const { where, args } = filtresParc(criteres);
  return ouvrirDb()
    .prepare(
      `SELECT COUNT(*) n FROM materiels m LEFT JOIN attributions t ON t.materiel_id = m.id AND t.au IS NULL
         LEFT JOIN agents ag ON ag.id = t.agent_id LEFT JOIN ufs u ON u.id = t.uf_id ${where}`,
    )
    .get(...args).n;
}

export function materielParId(id) {
  const db = ouvrirDb();
  const m = db.prepare(`${SELECTION} WHERE m.id = ?`).get(Number(id));
  if (!m) return null;
  m.attributions = db
    .prepare(
      `SELECT t.*, ag.matricule, ag.nom, ag.prenom, u.code AS uf_code, u.libelle AS uf_libelle,
              a.inventaire AS remplace_inventaire
         FROM attributions t LEFT JOIN agents ag ON ag.id = t.agent_id LEFT JOIN ufs u ON u.id = t.uf_id
         LEFT JOIN materiels a ON a.id = t.remplace_id
        WHERE t.materiel_id = ? ORDER BY t.id DESC`,
    )
    .all(m.id);
  m.remplacePar = db
    .prepare(
      `SELECT n.id, n.inventaire, t.du FROM attributions t JOIN materiels n ON n.id = t.materiel_id
        WHERE t.remplace_id = ? ORDER BY t.id DESC LIMIT 1`,
    )
    .get(m.id) ?? null;
  return m;
}

export function materielsDeAgent(matricule) {
  const m = net(matricule, 40);
  return m ? ouvrirDb().prepare(`${SELECTION} WHERE ag.matricule = ? ORDER BY t.du DESC, m.id DESC`).all(m) : [];
}

// Conditionné à l'état : deux gestionnaires ne remettent pas le même matériel.
export function attribuer(acteur, id, { agent = null, ufId = null, motif = '', dateFin = '', demandeId = null, remplaceId = null } = {}) {
  const fin = dateFinValide(dateFin);
  return transaction(() => {
    const db = ouvrirDb();
    const m = materielParId(id);
    if (!m) throw new Error('Matériel introuvable.');
    if (!m.attribuable) throw new Error(`${m.inventaire} est entretenu par une équipe, il ne se remet pas à un agent.`);
    const ag = agent ? trouverOuCreerAgent(agent) : null;
    const uf = !ag && ufId ? db.prepare('SELECT * FROM ufs WHERE id = ?').get(Number(ufId)) : null;
    if (!ag && !uf) throw new Error('Indiquez à quel agent ou à quel service ce matériel est remis.');
    const r = db.prepare("UPDATE materiels SET etat = 'attribue', maj_le = datetime('now') WHERE id = ? AND etat = 'stock'").run(m.id);
    if (!r.changes) throw new Error(`${m.inventaire} n'est pas en stock : il ne peut pas être remis.`);
    db.prepare(
      `INSERT INTO attributions (materiel_id, agent_id, uf_id, du, date_fin, motif, demande_id, remplace_id, remis_par)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    ).run(m.id, ag?.id ?? null, uf?.id ?? null, aujourdhui(), fin, net(motif, 300), demandeId, remplaceId, acteur);
    tracer(acteur, 'materiel:remettre', {
      entite: 'materiel', entiteId: m.id, details: { inventaire: m.inventaire, a: ag ? ag.matricule : uf.code, motif: net(motif, 300), demande: demandeId },
    });
    return materielParId(m.id);
  });
}

// Rendu, mis en réparation ou sorti du parc : l'attribution en cours se ferme.
export function changerEtat(acteur, id, { etat, motif = '' }) {
  if (!['stock', 'reparation', 'sorti'].includes(etat)) throw new Error('État inconnu.');
  const raison = net(motif, 300);
  if (etat === 'sorti' && !raison) throw new Error('Indiquez pourquoi ce matériel sort du parc : don, destruction, perte, vol.');
  return transaction(() => {
    const db = ouvrirDb();
    const m = materielParId(id);
    if (!m) throw new Error('Matériel introuvable.');
    if (m.etat === etat) throw new Error(`Ce matériel est déjà « ${ETATS[etat]} ».`);
    if (m.etat === 'sorti') throw new Error('Ce matériel est sorti du parc.');
    db.prepare("UPDATE materiels SET etat = ?, motif_sortie = ?, maj_le = datetime('now') WHERE id = ?").run(etat, etat === 'sorti' ? raison : null, m.id);
    if (m.attribution_id) {
      db.prepare('UPDATE attributions SET au = ?, motif_retour = ?, repris_par = ? WHERE id = ?').run(aujourdhui(), raison || ETATS[etat], acteur, m.attribution_id);
    }
    tracer(acteur, m.attribution_id ? 'materiel:reprendre' : 'materiel:etat', {
      entite: 'materiel', entiteId: m.id, details: { inventaire: m.inventaire, de: m.etat, vers: etat, motif: raison, rendu_par: nomDetenteur(m) || null },
    });
    return materielParId(m.id);
  });
}

// --- Demandes ------------------------------------------------------------------

const SELECTION_DEMANDE = `
  SELECT d.*, ty.libelle AS type_libelle, ag.matricule, ag.nom, ag.prenom, ag.email,
         u.code AS uf_code, u.libelle AS uf_libelle, s.nom AS site_nom,
         m.inventaire, m.modele, r.inventaire AS remis_inventaire, r.modele AS remis_modele
    FROM demandes_materiel d
    JOIN types_materiel ty ON ty.id = d.type_id
    JOIN agents ag ON ag.id = d.agent_id
    LEFT JOIN ufs u ON u.id = d.uf_id
    LEFT JOIN sites s ON s.id = d.site_id
    LEFT JOIN materiels m ON m.id = d.materiel_id
    LEFT JOIN materiels r ON r.id = d.materiel_remis_id`;

export function creerDemandeMateriel(acteur, {
  agent, typeId = 0, materielId = null, raison = '', commentaire = '', ufId = null, siteId = null, dateFin = '', demandeur = '',
}) {
  const fin = dateFinValide(dateFin);
  return transaction(() => {
    const db = ouvrirDb();
    const beneficiaire = trouverOuCreerAgent(agent);
    let type = typeParId(typeId);
    if ((materielId || raison) && !Object.hasOwn(RAISONS, raison)) throw new Error('Indiquez ce qui est arrivé au matériel.');
    if (!raison && !net(commentaire)) throw new Error('Dites en une phrase à quoi servira ce matériel.');
    if (materielId) {
      const m = materielParId(materielId);
      if (!m || m.agent_id !== beneficiaire.id) throw new Error("Ce matériel n'est pas enregistré au nom de cet agent.");
      const deja = db.prepare("SELECT id FROM demandes_materiel WHERE materiel_id = ? AND statut = 'demandee'").get(m.id);
      if (deja) throw new Error(`Ce problème est déjà signalé (demande n° ${deja.id}).`);
      type = typeParId(m.type_id);
    }
    if (!type || (!materielId && !(type.actif && type.attribuable))) throw new Error('Choisissez un type de matériel.');
    const id = Number(db
      .prepare(
        `INSERT INTO demandes_materiel (agent_id, type_id, materiel_id, raison, commentaire, uf_id, site_id, date_fin, demandeur, cree_par, date_demande)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      )
      .run(beneficiaire.id, type.id, materielId || null, raison || null, net(commentaire, 2000) || null,
        ufId || null, siteId || null, fin, net(demandeur), acteur, aujourdhui()).lastInsertRowid);
    tracer(acteur, 'materiel:demander', {
      entite: 'demande_materiel', entiteId: id, details: { matricule: beneficiaire.matricule, type: type.libelle, raison: raison || null },
    });
    return demandeMaterielParId(id);
  });
}

export function demandeMaterielParId(id) {
  return ouvrirDb().prepare(`${SELECTION_DEMANDE} WHERE d.id = ?`).get(Number(id)) ?? null;
}

export function listerDemandesMateriel({ enAttente = false, creePar = '', assigneA = '', libres = false } = {}) {
  const cond = [];
  const args = [];
  if (enAttente) cond.push("d.statut = 'demandee'");
  if (libres) cond.push('d.assigne_a IS NULL');
  if (assigneA) {
    cond.push('d.assigne_a = ?');
    args.push(assigneA);
  }
  if (creePar) {
    cond.push('d.cree_par = ?');
    args.push(creePar);
  }
  return ouvrirDb()
    .prepare(`${SELECTION_DEMANDE} ${cond.length ? `WHERE ${cond.join(' AND ')}` : ''} ORDER BY d.date_demande ${enAttente ? 'ASC, d.id ASC' : 'DESC, d.id DESC'} LIMIT 500`)
    .all(...args);
}

export const compterATraiterMateriel = () =>
  ouvrirDb().prepare("SELECT COUNT(*) n FROM demandes_materiel WHERE statut = 'demandee'").get().n + retoursAttendus().length;

function demandeOuverte(id) {
  const d = demandeMaterielParId(id);
  if (!d) throw new Error('Demande introuvable.');
  if (d.statut !== 'demandee') throw new Error('Cette demande a déjà été traitée.');
  return d;
}

export function prendreDemande(acteur, id, { lacher = false } = {}) {
  const d = demandeOuverte(id);
  ouvrirDb().prepare('UPDATE demandes_materiel SET assigne_a = ? WHERE id = ?').run(lacher ? null : acteur, d.id);
  tracer(acteur, lacher ? 'materiel:demande-rendre' : 'materiel:demande-prendre', { entite: 'demande_materiel', entiteId: d.id });
}

const motifRemise = (d) =>
  !d.raison ? net(d.commentaire, 300)
    : `Remplace ${d.inventaire ?? `un matériel (${d.type_libelle.toLowerCase()})`} : ${RAISONS[d.raison].toLowerCase()}`;

function clore(acteur, d, statut, { reponse = '', materielRemisId = null } = {}) {
  ouvrirDb()
    .prepare('UPDATE demandes_materiel SET statut = ?, reponse = ?, materiel_remis_id = ?, traite_par = ?, traite_le = ? WHERE id = ?')
    .run(statut, net(reponse, 300) || null, materielRemisId, acteur, aujourdhui(), d.id);
  return demandeMaterielParId(d.id);
}

// Remettre solde la demande ; pour un remplacement, l'ancien matériel est repris dans le même geste.
export function honorerDemande(acteur, id, { inventaire, modele = '', numeroSerie = '' }) {
  return transaction(() => {
    const d = demandeOuverte(id);
    const neuf = materielParId(retrouverOuCreer(acteur, { inventaire, modele, numeroSerie, typeId: d.type_id, siteId: d.site_id }));
    if (d.materiel_id) {
      const ancien = materielParId(d.materiel_id);
      if (ancien?.agent_id === d.agent_id) {
        changerEtat(acteur, ancien.id, { etat: SUITE_RAISON[d.raison], motif: `${RAISONS[d.raison]}, remplacé par ${neuf.inventaire}` });
      }
    }
    attribuer(acteur, neuf.id, {
      agent: { matricule: d.matricule, nom: d.nom, prenom: d.prenom }, dateFin: d.date_fin ?? '', demandeId: d.id,
      remplaceId: d.materiel_id, motif: motifRemise(d),
    });
    tracer(acteur, 'materiel:demande-servir', { entite: 'demande_materiel', entiteId: d.id, details: { inventaire: neuf.inventaire } });
    return clore(acteur, d, 'remise', { materielRemisId: neuf.id });
  });
}

export function refuserDemandeMateriel(acteur, id, { motif }) {
  const m = requis(motif, 'Un refus doit être motivé : le demandeur doit pouvoir le lire.', 300);
  const d = demandeOuverte(id);
  tracer(acteur, 'materiel:demande-refuser', { entite: 'demande_materiel', entiteId: d.id, details: { motif: m } });
  return clore(acteur, d, 'refusee', { reponse: m });
}

// Réparé sur place, retrouvé : rien n'est remis, l'agent garde son matériel.
export function reglerDemande(acteur, id, { motif }) {
  const m = requis(motif, 'Dites en un mot comment le problème a été réglé.', 300);
  const d = demandeOuverte(id);
  if (!d.raison) throw new Error('Seul un problème signalé peut être réglé sans remise.');
  tracer(acteur, 'materiel:demande-regler', { entite: 'demande_materiel', entiteId: d.id, details: { motif: m } });
  return clore(acteur, d, 'resolue', { reponse: m });
}

export function etapeMateriel(d, { nomDe = (l) => l } = {}) {
  if (d.statut === 'demandee') return d.assigne_a ? `Préparée par ${nomDe(d.assigne_a)}` : 'En attente de préparation';
  if (d.statut === 'remise') return `Remis le ${String(d.traite_le).split('-').reverse().join('/')}${d.remis_inventaire ? `, ${d.remis_inventaire}` : ''}`;
  if (d.statut === 'resolue') return `Réglée : ${d.reponse}`;
  return `Refusée : ${d.reponse}`;
}

export const objetDemande = (d) =>
  d.raison ? `${[d.type_libelle, d.modele].filter(Boolean).join(' ')} : ${RAISONS[d.raison].toLowerCase()}` : d.type_libelle;
