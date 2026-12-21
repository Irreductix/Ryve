// Postes de travail : leur inventaire, envoyé par chaque poste, et la reconnaissance de celui d'où part une demande.

import dns from 'node:dns';

import { config } from './config.js';
import { ouvrirDb, transaction } from './db.js';
import { tracer } from './audit.js';

const net = (v, max = 120) => String(v ?? '').replace(/\s+/g, ' ').trim().slice(0, max);
const nombreOuNul = (v) => (Number.isFinite(Number(v)) && v !== null && v !== '' && Number(v) >= 0 ? Math.round(Number(v) * 10) / 10 : null);

export const NOM_POSTE = /^[a-z0-9][a-z0-9_-]{0,62}$/i;
// Ce que les constructeurs laissent quand ils n'ont pas gravé de numéro.
const SERIE_VIDE = /^(0+|to be filled.*|default string|system serial number|none|n\/a|not specified|unknown)$/i;

export const normaliserIp = (ip) => String(ip ?? '').replace(/^::ffff:/i, '').trim();
const boucle = (ip) => ip === '::1' || ip.startsWith('127.');
const ipValide = (ip) => /^(\d{1,3}\.){3}\d{1,3}$/.test(ip) || /^[0-9a-f:]{3,45}$/i.test(ip);

// --- Inventaire reçu ------------------------------------------------------------------

/**
 * Chaque envoi remplace le précédent. Le lieu, lui, est conservé : il vient des demandes et des techniciens.
 * @param {any} d
 */
export function enregistrerInventaire(d, { ip: ipVue = '' } = {}) {
  const nom = net(d?.nom, 63).split('.')[0].toUpperCase();
  if (!NOM_POSTE.test(nom)) throw new Error('Nom de poste absent ou invalide.');
  const serie = net(d.numero_serie, 100);
  const disques = [].concat(d.disques ?? []).slice(0, 12)
    .map((x) => ({ nom: net(x?.nom, 20), taille_go: nombreOuNul(x?.taille_go), libre_go: nombreOuNul(x?.libre_go) })).filter((x) => x.nom);
  const ecrans = [].concat(d.ecrans ?? []).slice(0, 8)
    .map((x) => ({ modele: net(x?.modele, 80), numero_serie: net(x?.numero_serie, 60) })).filter((x) => x.modele || x.numero_serie);
  const vue = normaliserIp(ipVue);
  const adresses = [].concat(d.adresses ?? []).slice(0, 12)
    .map((a) => ({ ip: normaliserIp(net(a?.ip, 45)), mac: net(a?.mac, 20).toUpperCase() })).filter((a) => ipValide(a.ip) && !boucle(a.ip));
  if (!adresses.length && ipValide(vue) && !boucle(vue)) adresses.push({ ip: vue, mac: '' });
  const demarre = /^\d{4}-\d{2}-\d{2}[T ]\d{2}:\d{2}/.test(String(d.demarre_le ?? '')) ? String(d.demarre_le).replace('T', ' ').slice(0, 16) : null;

  return transaction(() => {
    const db = ouvrirDb();
    const champs = [net(d.fabricant, 80), net(d.modele, 120), SERIE_VIDE.test(serie) ? '' : serie, net(d.systeme), net(d.processeur),
      nombreOuNul(d.memoire_go), JSON.stringify(disques), JSON.stringify(ecrans), demarre, d.serveur ? 1 : 0];
    db.prepare(
      `INSERT INTO postes (nom, fabricant, modele, numero_serie, systeme, processeur, memoire_go, disques, ecrans, demarre_le, partage, source, vu_le)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'inventaire', datetime('now'))
       ON CONFLICT(nom) DO UPDATE SET fabricant = excluded.fabricant, modele = excluded.modele, numero_serie = excluded.numero_serie,
         systeme = excluded.systeme, processeur = excluded.processeur, memoire_go = excluded.memoire_go, disques = excluded.disques,
         ecrans = excluded.ecrans, demarre_le = excluded.demarre_le, partage = excluded.partage, source = 'inventaire', vu_le = excluded.vu_le`,
    ).run(nom, ...champs);
    const { id } = db.prepare('SELECT id FROM postes WHERE nom = ?').get(nom);
    // Une adresse n'appartient qu'au dernier poste qui l'a portée : le bail a pu changer de main.
    db.prepare('DELETE FROM poste_adresses WHERE poste_id = ?').run(id);
    const poser = db.prepare('INSERT OR REPLACE INTO poste_adresses (ip, poste_id, mac) VALUES (?, ?, ?)');
    for (const a of adresses) poser.run(a.ip, id, a.mac || null);
    return { id, nom };
  });
}

// --- Lecture --------------------------------------------------------------------------

const SELECTION = `
  SELECT p.*, COALESCE(l.nom, p.lieu_libre) AS lieu, l.repere,
         (SELECT group_concat(a.ip, ', ') FROM poste_adresses a WHERE a.poste_id = p.id) AS ip,
         (SELECT COUNT(*) FROM interventions i WHERE i.poste_id = p.id) AS nb_interventions
    FROM postes p LEFT JOIN lieux l ON l.id = p.lieu_id`;

const completer = (p) => {
  if (!p) return null;
  const adresses = ouvrirDb().prepare('SELECT ip, mac FROM poste_adresses WHERE poste_id = ? ORDER BY ip').all(p.id);
  return { ...p, disques: JSON.parse(p.disques), ecrans: JSON.parse(p.ecrans), adresses };
};

export const posteParId = (id) => completer(ouvrirDb().prepare(`${SELECTION} WHERE p.id = ?`).get(Number(id)));
export const posteParNom = (nom) => completer(ouvrirDb().prepare(`${SELECTION} WHERE p.nom = ?`).get(net(nom, 63)));
const posteParIp = (ip) => completer(ouvrirDb().prepare(`${SELECTION} JOIN poste_adresses pa ON pa.poste_id = p.id WHERE pa.ip = ?`).get(ip));

const MUET_JOURS = 30;
function filtre({ q = '', vue = '' } = {}) {
  const cond = [];
  const args = [];
  if (vue === 'muets') cond.push(`(p.vu_le IS NULL OR p.vu_le < datetime('now', '-${MUET_JOURS} days'))`);
  if (vue === 'sans-lieu') cond.push('p.lieu_id IS NULL AND p.lieu_libre IS NULL AND p.partage = 0');
  const t = net(q, 100);
  if (t) {
    cond.push(`(p.nom LIKE ? OR p.modele LIKE ? OR p.numero_serie LIKE ? OR l.nom LIKE ? OR p.lieu_libre LIKE ?
      OR EXISTS (SELECT 1 FROM poste_adresses a WHERE a.poste_id = p.id AND (a.ip LIKE ? OR a.mac LIKE ?)))`);
    args.push(...Array(7).fill(`%${t}%`));
  }
  return { where: cond.length ? `WHERE ${cond.join(' AND ')}` : '', args };
}

export function listerPostes({ q = '', vue = '', limite = 50, offset = 0 } = {}) {
  const { where, args } = filtre({ q, vue });
  return ouvrirDb().prepare(`${SELECTION} ${where} ORDER BY p.nom LIMIT ? OFFSET ?`).all(...args, limite, offset);
}
export function compterPostes(criteres = {}) {
  const { where, args } = filtre(criteres);
  return ouvrirDb().prepare(`SELECT COUNT(*) n FROM postes p LEFT JOIN lieux l ON l.id = p.lieu_id ${where}`).get(...args).n;
}

// Ce qui saute aux yeux avant même de se déplacer.
export function constats(p, maintenant = Date.now()) {
  const jours = (d) => Math.floor((maintenant - Date.parse(`${String(d).replace(' ', 'T')}${String(d).length > 16 ? '' : ':00'}Z`)) / 86400000);
  const liste = [];
  for (const d of p.disques) {
    if (d.taille_go && d.libre_go !== null && d.libre_go < 30 && d.libre_go / d.taille_go < 0.1) liste.push(`Disque ${d.nom} presque plein : ${String(d.libre_go).replace('.', ',')} Go libres sur ${String(d.taille_go).replace('.', ',')}.`);
  }
  if (p.demarre_le && jours(p.demarre_le) >= 30) liste.push(`Pas redémarré depuis ${jours(p.demarre_le)} jours.`);
  if (p.vu_le && jours(p.vu_le) >= MUET_JOURS) liste.push(`Aucune nouvelle de ce poste depuis ${jours(p.vu_le)} jours : l'inventaire peut être périmé.`);
  return liste;
}

// Le matériel du parc qui est ce poste : même numéro de série, sinon même numéro que son nom.
export function materielDuPoste(p) {
  const db = ouvrirDb();
  const parSerie = p.numero_serie ? db.prepare('SELECT id FROM materiels WHERE numero_serie = ? COLLATE NOCASE').get(p.numero_serie) : null;
  return (parSerie ?? db.prepare('SELECT id FROM materiels WHERE inventaire = ?').get(p.nom))?.id ?? null;
}

// --- Où se trouve ce poste -----------------------------------------------------------------

// Un texte libre ne remplace jamais un lieu du plan : « mon bureau » n'efface pas « porte B214 ».
/** @param {string} acteur @param {number} id @param {{ lieuId?: number | null, libre?: string, force?: boolean }} place */
export function situerPoste(acteur, id, { lieuId = null, libre = '', force = false }) {
  const p = posteParId(id);
  if (!p) throw new Error('Poste introuvable.');
  const texte = net(libre, 300);
  if (p.partage || (!lieuId && (!texte || (p.lieu_id && !force))) || (lieuId && lieuId === p.lieu_id) || (!lieuId && texte === p.lieu_libre)) return false;
  ouvrirDb().prepare('UPDATE postes SET lieu_id = ?, lieu_libre = ? WHERE id = ?').run(lieuId, lieuId ? null : texte, p.id);
  tracer(acteur, 'poste:situer', { entite: 'poste', entiteId: p.id, details: { poste: p.nom, avant: p.lieu ?? null, lieu: posteParId(p.id).lieu } });
  return true;
}

export function supprimerPoste(acteur, id) {
  const p = posteParId(id);
  if (!p) throw new Error('Poste introuvable.');
  ouvrirDb().prepare('DELETE FROM postes WHERE id = ?').run(p.id);
  tracer(acteur, 'poste:supprimer', { entite: 'poste', entiteId: p.id, details: { poste: p.nom } });
}

// --- D'où part cette demande ? ------------------------------------------------------------

const parDefaut = (ip) => {
  const r = new dns.promises.Resolver({ timeout: 800, tries: 1 });
  return r.reverse(ip);
};
let interroger = parDefaut;
const memoire = new Map();
// Pour les tests, qui n'ont pas de DNS.
export function remplacerDns(fn) {
  interroger = fn ?? parDefaut;
  memoire.clear();
}

// Le nom que le DNS interne donne à l'adresse, gardé dix minutes.
async function nomParDns(ip) {
  if (!config.posteDns) return null;
  const garde = memoire.get(ip);
  if (garde && garde.expire > Date.now()) return garde.nom;
  let nom = null;
  try {
    const brut = String((await interroger(ip))?.[0] ?? '').split('.')[0].toUpperCase();
    if (NOM_POSTE.test(brut)) nom = brut;
  } catch {
    /* pas de nom pour cette adresse */
  }
  if (memoire.size > 5000) memoire.clear();
  memoire.set(ip, { nom, expire: Date.now() + 600000 });
  return nom;
}

export const SOURCES = { raccourci: 'le raccourci du bureau', inventaire: "l'inventaire du poste", dns: 'le DNS' };

/**
 * Trois indices, du plus sûr au moins sûr : le raccourci ouvert sur le poste, son dernier inventaire, le DNS.
 * @param {{ ip?: string, annonce?: string }} requete
 * @returns {Promise<{ ip: string, nom: string | null, poste: any, source: string | null, partage: boolean }>}
 */
export async function reconnaitrePoste({ ip: brute = '', annonce = '' } = {}) {
  const ip = normaliserIp(brute);
  const rendre = (nom, poste, source) => ({ ip, nom: poste?.partage ? null : nom, poste: poste?.partage ? null : poste, source, partage: Boolean(poste?.partage) });
  if (NOM_POSTE.test(annonce)) return rendre(annonce.toUpperCase(), posteParNom(annonce), 'raccourci');
  if (!ip || boucle(ip)) return rendre(null, null, null);
  const p = posteParIp(ip);
  const age = p?.vu_le ? (Date.now() - Date.parse(`${p.vu_le.replace(' ', 'T')}Z`)) / 86400000 : Infinity;
  if (p && age <= 2) return rendre(p.nom, p, 'inventaire');
  const nom = await nomParDns(ip);
  if (nom) return rendre(nom, posteParNom(nom), 'dns');
  return p && age <= MUET_JOURS ? rendre(p.nom, p, 'inventaire') : rendre(null, null, null);
}
