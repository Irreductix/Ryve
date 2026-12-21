// Équipements : ce qu'une équipe entretient, du pousse-seringue au groupe électrogène. Le même parc que le
// matériel des agents : seul change ce qu'on en fait.

import { ouvrirDb, transaction } from './db.js';
import { tracer } from './audit.js';
import { equipesDe } from './equipes.js';
import { creerType } from './materiel.js';
import { reconnaitreLieu } from './lieux.js';
import { NATURES, RESULTATS, SERVICE, lireDate, lireMontant } from './registre.js';
import { programmer } from './preventif.js';

export const CRITICITES = ['Courante', 'Importante', 'Vitale'];

const net = (v, max = 200) => String(v ?? '').trim().slice(0, max);
const requis = (v, message, max) => {
  const t = net(v, max);
  if (!t) throw new Error(message);
  return t;
};

export const equipementsActifs = () => Boolean(ouvrirDb().prepare('SELECT 1 FROM types_materiel WHERE equipe_id IS NOT NULL LIMIT 1').get());

// Lire tout le parc : l'administrateur, le contrôleur, le gestionnaire du matériel. Écrire : l'équipe qui entretient.
export const equipesLues = (u) => (['admin', 'controleur', 'materiel'].includes(u.role)
  ? ouvrirDb().prepare('SELECT id FROM equipes').all().map((e) => e.id) : equipesDe(u));
export const entretient = (u, equipeId) => Boolean(equipeId) && equipesDe(u).includes(equipeId);

export const typesEntretenus = (equipes) => ouvrirDb()
  .prepare('SELECT ty.*, e.libelle AS equipe, (SELECT COUNT(*) FROM materiels m WHERE m.type_id = ty.id) AS nb FROM types_materiel ty JOIN equipes e ON e.id = ty.equipe_id ORDER BY ty.libelle').all()
  .filter((t) => equipes.includes(t.equipe_id));

const DEPUIS = `FROM materiels m
    JOIN types_materiel ty ON ty.id = m.type_id
    JOIN equipes e ON e.id = ty.equipe_id
    LEFT JOIN lieux l ON l.id = m.lieu_id
    LEFT JOIN attributions t ON t.materiel_id = m.id AND t.au IS NULL
    LEFT JOIN ufs u ON u.id = COALESCE(m.uf_id, t.uf_id)
    LEFT JOIN contrats c ON c.id = m.contrat_id`;
const PROCHAINE = '(SELECT MIN(x.prochaine) FROM echeances x JOIN plans_entretien p ON p.id = x.plan_id AND p.actif = 1 WHERE x.materiel_id = m.id)';
const SELECTION = `SELECT m.*, ty.libelle AS type_libelle, ty.equipe_id, ty.attribuable, e.libelle AS equipe, COALESCE(l.nom, m.lieu_libre) AS lieu, l.repere,
    u.code AS uf_code, u.libelle AS uf_libelle, c.libelle AS contrat, c.prestataire, c.numero AS contrat_numero, c.telephone AS contrat_telephone,
    c.fin AS contrat_fin, c.couverture AS contrat_couverture, ${PROCHAINE} AS prochaine ${DEPUIS}`;

export const nomEquipement = (m) => [m.type_libelle, m.marque, m.modele].filter(Boolean).join(' ');
export const equipementParId = (id) => ouvrirDb().prepare(`${SELECTION} WHERE m.id = ?`).get(Number(id)) ?? null;

// Par son étiquette, sinon par son numéro de série s'il n'en désigne qu'un. Une douchette rend l'adresse entière du code QR.
export function parEtiquette(saisie) {
  const lu = String(saisie ?? '').trim().match(/^https?:\/\/[^\s]+\/e\/([^/?#\s]+)$/i)?.[1];
  let t = net(saisie, 100);
  try {
    if (lu) t = net(decodeURIComponent(lu), 100);
  } catch { /* adresse mal formée : on garde ce qui a été tapé */ }
  if (!t) return null;
  const db = ouvrirDb();
  const m = db.prepare('SELECT id, inventaire FROM materiels WHERE inventaire = ?').get(t);
  if (m) return m;
  const series = db.prepare("SELECT id, inventaire FROM materiels WHERE numero_serie = ? COLLATE NOCASE AND etat <> 'sorti' LIMIT 2").all(t);
  return series.length === 1 ? series[0] : null;
}

/** @param {{ equipes?: number[] | null, vue?: string, typeId?: number, contratId?: number, lieuId?: number, apres?: number, q?: string }} [criteres] */
function filtre({ equipes = null, vue = '', typeId = 0, contratId = 0, lieuId = 0, apres = 0, q = '' } = {}) {
  const cond = [];
  const args = [];
  const un = (sql, ...v) => { cond.push(sql); args.push(...v); };
  if (equipes) un(equipes.length ? `ty.equipe_id IN (${equipes.map(() => '?').join(',')})` : '0', ...equipes);
  if (vue === 'arret') cond.push("m.etat = 'reparation'");
  else if (vue === 'reforme') cond.push("m.etat = 'sorti'");
  else cond.push("m.etat <> 'sorti'");
  if (vue === 'oublies') cond.push(`m.obligation = 1 AND ${PROCHAINE} IS NULL`);
  if (typeId) un('m.type_id = ?', typeId);
  if (contratId) un('m.contrat_id = ?', contratId);
  if (lieuId) un('m.lieu_id = ?', lieuId);
  if (apres) un('m.id > ?', apres);
  const mots = net(q, 100).split(/\s+/).filter(Boolean).slice(0, 5);
  for (const t of mots) {
    un(`(m.inventaire LIKE ? OR m.numero_serie LIKE ? OR m.marque LIKE ? OR m.modele LIKE ? OR ty.libelle LIKE ? OR l.nom LIKE ? OR m.lieu_libre LIKE ?
      OR u.code LIKE ? OR u.libelle LIKE ? OR m.fournisseur LIKE ?)`, ...Array(10).fill(`%${t}%`));
  }
  return { where: `WHERE ${cond.join(' AND ')}`, args };
}

/** @param {{ limite?: number, offset?: number, parId?: boolean, [critere: string]: any }} [options] */
export function listerEquipements({ limite = 50, offset = 0, parId = false, ...criteres } = {}) {
  const { where, args } = filtre(criteres);
  return ouvrirDb().prepare(`${SELECTION} ${where} ORDER BY ${parId ? 'm.id' : 'ty.libelle, m.inventaire'} LIMIT ? OFFSET ?`).all(...args, limite, offset);
}
export function compterEquipements(criteres = {}) {
  const { where, args } = filtre(criteres);
  return ouvrirDb().prepare(`SELECT COUNT(*) n ${DEPUIS} ${where}`).get(...args).n;
}

// Un type inconnu se crée en l'écrivant ; il appartient alors à l'équipe et n'est pas proposé aux agents.
function typeDe(acteur, libelle, equipeId) {
  const l = requis(libelle, "Dites quel type d'équipement c'est.", 80);
  const db = ouvrirDb();
  const t = db.prepare('SELECT ty.*, e.libelle AS equipe FROM types_materiel ty LEFT JOIN equipes e ON e.id = ty.equipe_id WHERE ty.libelle = ? COLLATE NOCASE').get(l);
  if (!t) return creerType(acteur, { libelle: l, equipeId, attribuable: false });
  if (t.equipe_id !== equipeId) {
    throw new Error(t.equipe ? `« ${t.libelle} » est entretenu par l'équipe ${t.equipe}.` : `« ${t.libelle} » est du matériel confié aux agents. L'administrateur peut désigner l'équipe qui l'entretient.`);
  }
  return t.id;
}

function normaliser(e) {
  const db = ouvrirDb();
  const endroit = reconnaitreLieu(e.lieu);
  const ufId = Number(e.ufId) || null;
  if (ufId && !db.prepare('SELECT 1 FROM ufs WHERE id = ?').get(ufId)) throw new Error('Service inconnu.');
  return {
    marque: net(e.marque, 80), modele: net(e.modele), numero_serie: net(e.numeroSerie, 100), lieu_id: endroit.lieu?.id ?? null, lieu_libre: endroit.libre || null, uf_id: ufId,
    mise_en_service: lireDate(e.miseEnService, 'Mise en service'), garantie_fin: lireDate(e.garantieFin, 'Fin de garantie'), fournisseur: net(e.fournisseur, 120) || null,
    prix: lireMontant(e.prix, 'Prix'), criticite: Math.min(Math.max(Number(e.criticite) || 0, 0), 2), obligation: e.obligation ? 1 : 0, note: net(e.note, 2000) || null,
  };
}

/**
 * Crée, ou corrige si `id` est donné. L'équipe ne change pas : c'est le type qui la porte.
 * @param {string} acteur @param {any} e
 */
export function enregistrerEquipement(acteur, { id = 0, equipeId, ...e }) {
  const inventaire = requis(e.inventaire, "Le numéro d'inventaire est obligatoire : c'est lui qui est collé sur l'appareil.", 60);
  const champs = normaliser(e);
  return transaction(() => {
    const db = ouvrirDb();
    if (db.prepare('SELECT 1 FROM materiels WHERE inventaire = ? AND id <> ?').get(inventaire, id)) throw new Error(`Le numéro ${inventaire} est déjà utilisé.`);
    const contrat = Number(e.contratId) ? db.prepare('SELECT id FROM contrats WHERE id = ? AND equipe_id = ?').get(Number(e.contratId), equipeId) : null;
    if (Number(e.contratId) && !contrat) throw new Error('Ce contrat est tenu par une autre équipe.');
    const typeId = typeDe(acteur, e.type, equipeId);
    const valeurs = { inventaire, type_id: typeId, contrat_id: contrat?.id ?? null, ...champs };
    const noms = Object.keys(valeurs);
    let equipementId = id;
    if (id) {
      const avant = equipementParId(id);
      if (!avant || avant.equipe_id !== equipeId) throw new Error('Équipement introuvable.');
      db.prepare(`UPDATE materiels SET ${noms.map((n) => `${n} = ?`).join(', ')}, maj_le = datetime('now') WHERE id = ?`).run(...Object.values(valeurs), id);
      // Changer de type, c'est changer d'entretiens : les anciens ne le concernent plus.
      if (avant.type_id !== typeId) db.prepare('DELETE FROM echeances WHERE materiel_id = ?').run(id);
      const change = noms.filter((n) => String(avant[n] ?? '') !== String(valeurs[n] ?? ''));
      tracer(acteur, 'equipement:modifier', { entite: 'materiel', entiteId: id, details: { inventaire, champs: change } });
    } else {
      equipementId = Number(db.prepare(`INSERT INTO materiels (${noms.join(', ')}) VALUES (${noms.map(() => '?').join(', ')})`).run(...Object.values(valeurs)).lastInsertRowid);
      tracer(acteur, 'equipement:creer', { entite: 'materiel', entiteId: equipementId, details: { inventaire } });
    }
    programmer(db.prepare('SELECT * FROM materiels WHERE id = ?').get(equipementId));
    return equipementId;
  });
}

export function deplacer(acteur, id, saisie) {
  const m = equipementParId(id);
  if (!m) throw new Error('Équipement introuvable.');
  const { lieu, libre } = reconnaitreLieu(saisie);
  if (!lieu && !libre) throw new Error('Dites où il se trouve maintenant.');
  ouvrirDb().prepare("UPDATE materiels SET lieu_id = ?, lieu_libre = ?, maj_le = datetime('now') WHERE id = ?").run(lieu?.id ?? null, libre || null, m.id);
  tracer(acteur, 'equipement:deplacer', { entite: 'materiel', entiteId: m.id, details: { inventaire: m.inventaire, de: m.lieu, vers: lieu?.nom ?? libre } });
}

export { NATURES, RESULTATS, SERVICE };
