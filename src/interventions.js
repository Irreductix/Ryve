// Pannes et travaux : une seule file, des équipes, et pour chaque demande l'endroit exact où aller.

import { ouvrirDb, transaction } from './db.js';
import { tracer } from './audit.js';
import { trouverOuCreerAgent } from './habilitations.js';
import { materielParId, creerDemandeMateriel } from './materiel.js';
import { domaineParId, listerEquipes } from './equipes.js';
import { reconnaitreLieu } from './lieux.js';
import { situerPoste } from './postes.js';
import { parEtiquette } from './equipements.js';
import { consigner } from './registre.js';

export const GENRES = { panne: 'Panne', besoin: 'Besoin nouveau' };
export const GENES = ['Gênant, mais je peux travailler', 'Je ne peux plus travailler', 'Danger, ou soins bloqués'];
export const LIB_ETAT = { ouverte: 'À traiter', attente: 'En attente', resolue: 'Réglée', annulee: 'Sans suite' };
const REOUVERTURE_JOURS = 30;

const net = (v, max = 300) => String(v ?? '').trim().slice(0, max);
const requis = (v, message, max) => {
  const t = net(v, max);
  if (!t) throw new Error(message);
  return t;
};

const SELECTION = `
  SELECT i.*, d.libelle AS domaine, d.icone, d.appareil AS domaine_appareil, d.equipe_id, e.libelle AS equipe, e.courriel AS equipe_courriel,
         e.telephone AS equipe_telephone, ag.matricule, ag.nom, ag.prenom, ag.email, COALESCE(l.nom, i.lieu_libre) AS lieu, l.repere,
         m.inventaire, m.modele, ty.equipe_id AS materiel_equipe_id, a.libelle AS application
    FROM interventions i
    JOIN domaines d ON d.id = i.domaine_id
    JOIN equipes e ON e.id = d.equipe_id
    JOIN agents ag ON ag.id = i.agent_id
    LEFT JOIN lieux l ON l.id = i.lieu_id
    LEFT JOIN materiels m ON m.id = i.materiel_id
    LEFT JOIN types_materiel ty ON ty.id = m.type_id
    LEFT JOIN applications a ON a.id = i.application_id`;

export const interventionParId = (id) => ouvrirDb().prepare(`${SELECTION} WHERE i.id = ?`).get(Number(id)) ?? null;

/**
 * @param {string} acteur
 * @param {{ genre: string, domaineId: number, description: string, gene?: number, agent: any, telephone?: string, surPlace?: string,
 *   lieu?: string, origine?: any, appareil?: string, applicationId?: number }} demande
 */
export function creerIntervention(acteur, { genre, domaineId, description, gene = 0, agent, telephone = '', surPlace = '', lieu = '', origine = null, appareil = '', applicationId = 0 }) {
  if (!Object.hasOwn(GENRES, genre)) throw new Error('Indiquez si quelque chose est en panne, ou si vous avez un besoin nouveau.');
  const texte = requis(description, 'Dites en une phrase ce qui se passe.', 2000);
  const domaine = domaineParId(domaineId);
  if (!domaine?.actif) throw new Error('Choisissez de quoi il s’agit.');
  const endroit = reconnaitreLieu(lieu);
  if (!endroit.lieu && !endroit.libre) throw new Error("Indiquez où aller : sans l'endroit, personne ne peut intervenir après votre départ.");
  return transaction(() => {
    const db = ouvrirDb();
    const ag = trouverOuCreerAgent(agent);
    const etiquette = net(appareil, 80);
    const connu = etiquette ? db.prepare('SELECT id FROM postes WHERE nom = ?').get(etiquette) : null;
    const parc = parEtiquette(etiquette);
    const app = domaine.logiciel && applicationId ? db.prepare('SELECT id FROM applications WHERE id = ?').get(Number(applicationId)) : null;
    // Le poste d'où part la demande n'est le poste en cause que si l'agent n'en désigne pas un autre.
    const vise = domaine.appareil === 'poste' && !etiquette ? origine?.poste ?? null : null;
    const id = Number(db
      .prepare(
        `INSERT INTO interventions (genre, domaine_id, description, gene, agent_id, cree_par, telephone, sur_place, lieu_id, lieu_libre,
           poste_id, poste_nom, poste_source, ip, appareil, materiel_id, application_id)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      )
      .run(genre, domaine.id, texte, genre === 'panne' ? Math.min(Math.max(Number(gene) || 0, 0), 2) : 0, ag.id, acteur,
        net(telephone, 40) || null, net(surPlace, 200) || null, endroit.lieu?.id ?? null, endroit.libre || null,
        connu?.id ?? vise?.id ?? null, origine?.nom ?? null, origine?.source ?? null, origine?.ip || null,
        etiquette || null, parc?.id ?? null, app?.id ?? null).lastInsertRowid);
    if (vise) situerPoste(acteur, vise.id, { lieuId: endroit.lieu?.id ?? null, libre: endroit.libre });
    tracer(acteur, 'intervention:creer', { entite: 'intervention', entiteId: id, details: { genre, domaine: domaine.libelle, matricule: ag.matricule } });
    return interventionParId(id);
  });
}

/**
 * @param {{ etats?: string[] | null, equipes?: number[] | null, creePar?: string, assigneA?: string, libres?: boolean, q?: string,
 *   domaineId?: number, genre?: string, lieuId?: number, posteId?: number, materielId?: number, sauf?: number }} [criteres]
 */
function filtre({ etats = null, equipes = null, creePar = '', assigneA = '', libres = false, q = '', domaineId = 0, genre = '', lieuId = 0, posteId = 0, materielId = 0, sauf = 0 } = {}) {
  const cond = [];
  const args = [];
  const un = (sql, v) => { cond.push(sql); args.push(v); };
  const parmi = (col, valeurs) => { cond.push(valeurs.length ? `${col} IN (${valeurs.map(() => '?').join(',')})` : '0'); args.push(...valeurs); };
  if (etats) parmi('i.statut', etats);
  if (equipes) parmi('d.equipe_id', equipes);
  if (creePar) un('i.cree_par = ? COLLATE NOCASE', creePar);
  if (assigneA) un('i.assigne_a = ? COLLATE NOCASE', assigneA);
  if (libres) cond.push('i.assigne_a IS NULL');
  if (Number(domaineId)) un('i.domaine_id = ?', Number(domaineId));
  if (Object.hasOwn(GENRES, genre)) un('i.genre = ?', genre);
  if (Number(lieuId)) un('i.lieu_id = ?', Number(lieuId));
  if (Number(posteId)) un('i.poste_id = ?', Number(posteId));
  if (Number(materielId)) un('i.materiel_id = ?', Number(materielId));
  if (Number(sauf)) un('i.id <> ?', Number(sauf));
  const t = net(q, 100);
  if (t) {
    cond.push(`(CAST(i.id AS TEXT) = ? OR i.description LIKE ? OR ag.nom LIKE ? OR ag.matricule LIKE ? OR l.nom LIKE ? OR i.lieu_libre LIKE ?
      OR i.poste_nom LIKE ? OR i.ip LIKE ? OR i.appareil LIKE ? OR i.reponse LIKE ?)`);
    args.push(t.replace(/^n?°?\s*/i, ''), ...Array(9).fill(`%${t}%`));
  }
  return { where: cond.length ? `WHERE ${cond.join(' AND ')}` : '', args };
}

// Le danger passe devant, puis ce qui empêche de travailler, puis l'ancienneté.
/** @param {{ recentes?: boolean, limite?: number, offset?: number, [critere: string]: any }} [options] */
export function listerInterventions({ recentes = false, limite = 500, offset = 0, ...criteres } = {}) {
  const { where, args } = filtre(criteres);
  return ouvrirDb().prepare(`${SELECTION} ${where} ORDER BY ${recentes ? 'i.id DESC' : 'i.gene DESC, i.id'} LIMIT ? OFFSET ?`).all(...args, limite, offset);
}

export function compterInterventions(criteres = {}) {
  const { where, args } = filtre(criteres);
  return ouvrirDb()
    .prepare(`SELECT COUNT(*) n FROM interventions i JOIN domaines d ON d.id = i.domaine_id JOIN agents ag ON ag.id = i.agent_id LEFT JOIN lieux l ON l.id = i.lieu_id ${where}`)
    .get(...args).n;
}

export const notesDe = (id, { internes = false } = {}) =>
  ouvrirDb().prepare(`SELECT * FROM intervention_notes WHERE intervention_id = ? ${internes ? '' : 'AND interne = 0'} ORDER BY id`).all(Number(id));

// Ce que l'agent avait donné la dernière fois : il ne le retape pas.
export function habitudes(login) {
  const d = ouvrirDb()
    .prepare(
      `SELECT i.telephone, i.sur_place, COALESCE(l.nom, i.lieu_libre) AS lieu FROM interventions i LEFT JOIN lieux l ON l.id = i.lieu_id
        WHERE i.cree_par = ? COLLATE NOCASE ORDER BY i.id DESC LIMIT 1`,
    )
    .get(login);
  return { telephone: d?.telephone ?? '', surPlace: d?.sur_place ?? '', lieu: d?.lieu ?? '' };
}

export const estDuDemandeur = (u, i) => i.cree_par.toLowerCase() === u.login.toLowerCase() || (Boolean(u.matricule) && i.matricule === u.matricule);

// --- Traitement ------------------------------------------------------------------------------

const ouverte = (id) => {
  const i = interventionParId(id);
  if (!i) throw new Error('Demande introuvable.');
  if (!['ouverte', 'attente'].includes(i.statut)) throw new Error('Cette demande est déjà close.');
  return i;
};
const changer = (id, champs) => {
  const noms = Object.keys(champs);
  ouvrirDb().prepare(`UPDATE interventions SET ${noms.map((n) => `${n} = ?, `).join('')}maj_le = datetime('now') WHERE id = ?`).run(...Object.values(champs), Number(id));
  return interventionParId(id);
};
const ecrire = (id, auteur, texte, interne = false) =>
  ouvrirDb().prepare('INSERT INTO intervention_notes (intervention_id, auteur, texte, interne) VALUES (?, ?, ?, ?)').run(Number(id), auteur, texte, interne ? 1 : 0);
const maintenant = () => new Date().toISOString().slice(0, 19).replace('T', ' ');
const saisir = (i) => (i.pris_le ? {} : { pris_le: maintenant() });
const trace = (acteur, action, id, details = null) => tracer(acteur, `intervention:${action}`, { entite: 'intervention', entiteId: Number(id), details });

// Vide : la demande retourne à la file. Seul un membre de l'équipe, ou soi-même, peut la tenir.
export function confier(acteur, id, login) {
  const i = ouverte(id);
  const l = net(login, 100);
  if (l && l.toLowerCase() !== String(acteur).toLowerCase() && !listerEquipes().find((e) => e.id === i.equipe_id)?.membres.includes(l.toLowerCase())) {
    throw new Error(`${l} ne fait pas partie de l'équipe ${i.equipe}.`);
  }
  trace(acteur, l ? 'confier' : 'rendre', i.id, l ? { a: l } : null);
  return changer(i.id, { assigne_a: l || null, ...(l ? saisir(i) : {}) });
}

// Mal classée : on corrige pour l'agent, sans rien lui redemander.
export function reclasser(acteur, id, { genre, domaineId }) {
  const i = ouverte(id);
  const d = domaineParId(domaineId);
  if (!d || !Object.hasOwn(GENRES, genre)) throw new Error('Choisissez un domaine et dites si c’est une panne ou un besoin.');
  if (d.id === i.domaine_id && genre === i.genre) throw new Error('Rien à changer : la demande est déjà classée ainsi.');
  trace(acteur, 'reclasser', i.id, { de: `${i.genre}, ${i.domaine}`, vers: `${genre}, ${d.libelle}` });
  return changer(i.id, {
    genre, domaine_id: d.id, gene: genre === 'panne' ? i.gene : 0, ...(d.equipe_id === i.equipe_id ? {} : { assigne_a: null }),
  });
}

export function mettreEnAttente(acteur, id, { motif }) {
  const i = ouverte(id);
  const m = requis(motif, "Dites ce qu'on attend : l'agent le lira.");
  return transaction(() => {
    ecrire(i.id, acteur, m);
    trace(acteur, 'attendre', i.id, { motif: m });
    return changer(i.id, { statut: 'attente', assigne_a: i.assigne_a ?? acteur, ...saisir(i) });
  });
}

export function reprendre(acteur, id) {
  const i = ouverte(id);
  trace(acteur, 'reprendre', i.id);
  return changer(i.id, { statut: 'ouverte' });
}

// Une réponse de l'agent remet la demande dans la file : c'est souvent elle qu'on attendait.
export function noter(acteur, id, { texte, interne = false, demandeur = false }) {
  const i = ouverte(id);
  const t = requis(texte, 'Écrivez votre message.', 2000);
  return transaction(() => {
    ecrire(i.id, acteur, t, interne && !demandeur);
    trace(acteur, interne && !demandeur ? 'noter' : 'repondre', i.id);
    return changer(i.id, !demandeur ? saisir(i) : i.statut === 'attente' ? { statut: 'ouverte' } : {});
  });
}

const clore = (acteur, i, statut, reponse, plus = {}) => changer(i.id, { statut, reponse, traite_par: acteur, traite_le: maintenant(), ...plus });

/** @param {string} acteur @param {number} id @param {{ motif?: string, demandeur?: boolean }} suite */
export function regler(acteur, id, { motif = '', demandeur = false }) {
  const i = ouverte(id);
  const m = demandeur ? net(motif) || 'Le demandeur indique que tout est rentré dans l’ordre.' : requis(motif, 'Dites en une phrase ce qui a été fait.', 1000);
  return transaction(() => {
    trace(acteur, 'regler', i.id, { reponse: m });
    // Ce qui a été réparé s'écrit aussi au registre de l'équipement, sans ressaisie.
    if (!demandeur && i.materiel_equipe_id && i.genre === 'panne') consigner(acteur, i.materiel_id, { nature: 'reparation', texte: m, interventionId: i.id, trace: false });
    return clore(acteur, i, 'resolue', m, demandeur ? {} : saisir(i));
  });
}

export function classerSansSuite(acteur, id, { motif }) {
  const i = ouverte(id);
  const m = requis(motif, 'Dites pourquoi : l’agent doit pouvoir le lire.', 1000);
  trace(acteur, 'sans-suite', i.id, { motif: m });
  return clore(acteur, i, 'annulee', m, saisir(i));
}

export const peutRouvrir = (i, maintenant = Date.now()) =>
  i.statut === 'resolue' && maintenant - Date.parse(`${String(i.traite_le).replace(' ', 'T')}Z`) < REOUVERTURE_JOURS * 86400000;

// « Ce n'est pas réglé » : la même demande repart, avec son histoire, chez la même personne.
export function rouvrir(acteur, id, { motif }) {
  const i = interventionParId(id);
  if (!i) throw new Error('Demande introuvable.');
  if (!peutRouvrir(i)) throw new Error('Cette demande ne peut plus être rouverte : faites-en une nouvelle.');
  const m = requis(motif, 'Dites ce qui ne va toujours pas.', 1000);
  return transaction(() => {
    ecrire(i.id, acteur, m);
    trace(acteur, 'rouvrir', i.id, { motif: m });
    return changer(i.id, { statut: 'ouverte', traite_le: null, traite_par: null, remplacement_id: null, rouvertures: i.rouvertures + 1 });
  });
}

// L'appareil en panne doit être changé : la demande de matériel se crée d'ici et la panne l'attend.
export function demanderRemplacement(acteur, id) {
  const i = ouverte(id);
  if (i.remplacement_id) throw new Error('Un remplacement est déjà demandé.');
  const m = i.materiel_id ? materielParId(i.materiel_id) : null;
  if (!m?.attribuable) throw new Error("Cet appareil n'est pas du matériel confié aux agents : ajoutez-le d'abord au parc, ou passez par une demande de matériel.");
  return transaction(() => {
    const aLui = m.agent_id === i.agent_id;
    const d = creerDemandeMateriel(acteur, {
      agent: { matricule: i.matricule, nom: i.nom, prenom: i.prenom }, materielId: aLui ? m.id : null, typeId: m.type_id, raison: 'panne',
      commentaire: `${aLui ? '' : `Remplace ${m.inventaire}. `}Panne n° ${i.id} : ${i.description}`, demandeur: `${i.nom} ${i.prenom}`.trim(),
    });
    ecrire(i.id, acteur, 'Un appareil de remplacement est en préparation.');
    trace(acteur, 'remplacer', i.id, { demande: d.id, inventaire: m.inventaire });
    changer(i.id, { statut: 'attente', assigne_a: i.assigne_a ?? acteur, remplacement_id: d.id, ...saisir(i) });
    return d;
  });
}

// Remis ou réparé : la panne qui attendait se ferme avec. Refusé : elle revient dans la file.
export function suivreRemplacement(acteur, demande, reponse) {
  const i = ouvrirDb().prepare("SELECT id FROM interventions WHERE remplacement_id = ? AND statut IN ('ouverte','attente')").get(demande.id);
  if (!i) return null;
  if (demande.statut !== 'refusee') return regler(acteur, i.id, { motif: reponse });
  ecrire(i.id, acteur, `Remplacement refusé : ${demande.reponse}`, true);
  return changer(i.id, { statut: 'ouverte', remplacement_id: null });
}

export function rattacherMateriel(acteur, id, inventaire) {
  const i = ouverte(id);
  const m = parEtiquette(inventaire);
  if (!m) throw new Error(`Aucun matériel ne porte le numéro ${net(inventaire, 60) || 'demandé'}.`);
  trace(acteur, 'materiel', i.id, { inventaire: m.inventaire });
  return changer(i.id, { materiel_id: m.id });
}

export function etapeIntervention(i, { nomDe = (l) => l } = {}) {
  if (i.statut === 'resolue') return 'Réglée';
  if (i.statut === 'annulee') return 'Sans suite';
  if (i.statut === 'attente') return 'En attente';
  return i.assigne_a ? `${nomDe(i.assigne_a)} s'en occupe` : `Envoyée à l'équipe ${i.equipe}`;
}

export const titreIntervention = (i) => {
  const t = i.description.replace(/\s+/g, ' ');
  return t.length > 70 ? `${t.slice(0, 67).replace(/\s\S*$/, '')}…` : t;
};
