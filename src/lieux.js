// Lieux : dire où aller sans avoir à chercher. Site, bâtiment, étage, porte, et un repère en clair.

import { ouvrirDb, transaction } from './db.js';
import { tracer } from './audit.js';
import { lireTableau } from './tableur.js';

const net = (v, max = 120) => String(v ?? '').replace(/\s+/g, ' ').trim().slice(0, max);
export const simplifier = (s) => String(s ?? '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/[’']/g, ' ').replace(/\s+/g, ' ').trim();

const prefixer = (mot, v) => (!v ? '' : simplifier(v).startsWith(simplifier(mot)) ? v : `${mot} ${v}`);
const nomEtage = (v) => (/^-?\d+$/.test(v) ? (Number(v) === 0 ? 'rez-de-chaussée' : `étage ${Number(v)}`) : v);

// « Hôpital Nord, bâtiment B, étage 2, porte 214 (Bureau des admissions) »
export function composerNom({ site = '', batiment = '', etage = '', porte = '', libelle = '' }) {
  const chemin = [site, prefixer('bâtiment', batiment), nomEtage(etage), prefixer('porte', porte)].filter(Boolean).join(', ');
  return chemin && libelle ? `${chemin} (${libelle})` : chemin || libelle;
}

export function creerLieu(acteur, { siteId = null, batiment = '', etage = '', porte = '', libelle = '', ufId = null, repere = '' }) {
  const db = ouvrirDb();
  const site = siteId ? db.prepare('SELECT * FROM sites WHERE id = ?').get(Number(siteId)) : null;
  const uf = ufId ? db.prepare('SELECT * FROM ufs WHERE id = ?').get(Number(ufId)) : null;
  const l = { batiment: net(batiment, 60), etage: net(etage, 40), porte: net(porte, 40), libelle: net(libelle) };
  if (!l.porte && !l.libelle) throw new Error('Indiquez au moins une porte ou un nom de lieu.');
  const nom = composerNom({ site: site?.nom, ...l });
  if (db.prepare('SELECT 1 FROM lieux WHERE nom = ?').get(nom)) throw new Error(`Le lieu « ${nom} » existe déjà.`);
  const cherche = simplifier([nom, uf?.code, uf?.libelle].filter(Boolean).join(' '));
  const id = Number(db
    .prepare('INSERT INTO lieux (nom, site_id, batiment, etage, porte, libelle, uf_id, repere, cherche) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)')
    .run(nom, site?.id ?? null, l.batiment, l.etage, l.porte, l.libelle, uf?.id ?? null, net(repere, 300) || null, cherche).lastInsertRowid);
  if (acteur) tracer(acteur, 'lieu:creer', { entite: 'lieu', entiteId: id, details: { nom } });
  return id;
}

export const lieuParId = (id) => ouvrirDb().prepare('SELECT * FROM lieux WHERE id = ?').get(Number(id)) ?? null;

function filtre(q, actifs) {
  const mots = simplifier(q).split(' ').filter(Boolean).slice(0, 6);
  const cond = [...(actifs ? ['l.actif = 1'] : []), ...mots.map(() => 'l.cherche LIKE ?')];
  return { where: cond.length ? `WHERE ${cond.join(' AND ')}` : '', args: mots.map((m) => `%${m}%`) };
}

export function chercherLieux(q = '', { limite = 12, offset = 0, actifs = true } = {}) {
  const { where, args } = filtre(q, actifs);
  return ouvrirDb()
    .prepare(
      `SELECT l.*, u.code AS uf_code, u.libelle AS uf_libelle FROM lieux l LEFT JOIN ufs u ON u.id = l.uf_id
        ${where} ORDER BY l.nom LIMIT ? OFFSET ?`,
    )
    .all(...args, limite, offset);
}

export function compterLieux(q = '', { actifs = true } = {}) {
  const { where, args } = filtre(q, actifs);
  return ouvrirDb().prepare(`SELECT COUNT(*) n FROM lieux l ${where}`).get(...args).n;
}

// Le texte saisi redevient un lieu connu s'il n'en désigne qu'un : son nom exact, ou sa seule porte.
export function reconnaitreLieu(saisie) {
  const t = net(saisie, 300);
  if (!t) return { lieu: null, libre: '' };
  const db = ouvrirDb();
  const exact = db.prepare('SELECT * FROM lieux WHERE nom = ? AND actif = 1').get(t);
  if (exact) return { lieu: exact, libre: '' };
  const porte = simplifier(t).replace(/^(porte|bureau|salle|chambre)\s+/, '');
  const parPorte = db.prepare('SELECT * FROM lieux WHERE actif = 1 AND porte = ? COLLATE NOCASE LIMIT 2').all(porte);
  return parPorte.length === 1 ? { lieu: parPorte[0], libre: '' } : { lieu: null, libre: t };
}

export function modifierRepere(acteur, id, repere) {
  const l = lieuParId(id);
  if (!l) throw new Error('Lieu introuvable.');
  ouvrirDb().prepare('UPDATE lieux SET repere = ? WHERE id = ?').run(net(repere, 300) || null, l.id);
  tracer(acteur, 'lieu:modifier', { entite: 'lieu', entiteId: l.id, details: { repere: net(repere, 300) } });
}

// Un lieu déjà cité garde sa trace : il n'est plus proposé, mais les anciennes demandes le nomment encore.
export function retirerLieu(acteur, id) {
  const l = lieuParId(id);
  if (!l) throw new Error('Lieu introuvable.');
  const db = ouvrirDb();
  const cite = db.prepare('SELECT 1 FROM interventions WHERE lieu_id = ? UNION SELECT 1 FROM postes WHERE lieu_id = ? UNION SELECT 1 FROM materiels WHERE lieu_id = ?').get(l.id, l.id, l.id);
  if (cite) db.prepare('UPDATE lieux SET actif = ? WHERE id = ?').run(l.actif ? 0 : 1, l.id);
  else db.prepare('DELETE FROM lieux WHERE id = ?').run(l.id);
  tracer(acteur, 'lieu:retirer', { entite: 'lieu', entiteId: l.id, details: { nom: l.nom, propose: cite ? !l.actif : false } });
}

// Ce que les agents écrivent faute de trouver la porte dans le plan, du plus fréquent au plus rare.
export function lieuxEcrits({ limite = 20 } = {}) {
  return ouvrirDb()
    .prepare(
      `SELECT texte, SUM(n) AS n FROM (
         SELECT lieu_libre AS texte, COUNT(*) AS n FROM interventions WHERE lieu_id IS NULL AND lieu_libre IS NOT NULL GROUP BY lieu_libre COLLATE NOCASE
         UNION ALL SELECT lieu_libre, 0 FROM postes WHERE lieu_id IS NULL AND lieu_libre IS NOT NULL
         UNION ALL SELECT lieu_libre, 0 FROM materiels WHERE lieu_id IS NULL AND lieu_libre IS NOT NULL)
       GROUP BY texte COLLATE NOCASE ORDER BY n DESC, texte LIMIT ?`,
    )
    .all(limite);
}

// « 214 bat B » et « bureau des entrées » deviennent la même porte : les demandes passées et les postes suivent.
export function rattacherLieu(acteur, texte, saisie = '') {
  const t = net(texte, 300);
  if (!lieuxEcrits({ limite: 100000 }).some((x) => x.texte.toLowerCase() === t.toLowerCase())) throw new Error('Ce lieu ne figure plus dans la liste.');
  const { lieu, libre } = reconnaitreLieu(saisie);
  if (libre) throw new Error(`« ${libre} » n'est pas dans le plan : choisissez un lieu de la liste, ou laissez vide pour ajouter « ${t} » tel quel.`);
  return transaction(() => {
    const id = lieu?.id ?? creerLieu(acteur, { libelle: t });
    const db = ouvrirDb();
    for (const table of ['interventions', 'postes', 'materiels']) {
      db.prepare(`UPDATE ${table} SET lieu_id = ?, lieu_libre = NULL WHERE lieu_id IS NULL AND lieu_libre = ? COLLATE NOCASE`).run(id, t);
    }
    tracer(acteur, 'lieu:rattacher', { entite: 'lieu', entiteId: id, details: { ecrit: t, lieu: lieuParId(id).nom } });
    return id;
  });
}

// --- Import ------------------------------------------------------------------------

export const MODELE_LIEUX = [
  ['Site', 'Bâtiment', 'Étage', 'Porte', 'Nom', 'UF', 'Repère'],
  ['Site principal', 'B', '2', 'B214', 'Bureau des admissions', '9001', "Au fond du couloir après l'accueil"],
  ['Site principal', 'A', '0', 'A012', 'Salle de soins des urgences', '2401', ''],
];

// Le plan des locaux tel que les services techniques le tiennent : une ligne par pièce.
export function importerLieux(acteur, tampon) {
  const lignes = lireTableau(tampon);
  if (!lignes.length) throw new Error('Le fichier est vide.');
  const entete = lignes[0].map(simplifier);
  const trouver = (...motifs) => entete.findIndex((n) => motifs.some((m) => m.test(n)));
  const index = {
    site: trouver(/^site/), batiment: trouver(/^bat/), etage: trouver(/^etage/, /^niveau/),
    porte: trouver(/^porte/, /^numero/, /^local/, /^piece/, /^code/), libelle: trouver(/^nom/, /^libelle/, /^designation/),
    uf: trouver(/^uf/, /^service/), repere: trouver(/^repere/, /^acces/, /^commentaire/),
  };
  if (index.porte < 0 && index.libelle < 0) throw new Error('Colonnes « Porte » ou « Nom » introuvables.');
  const db = ouvrirDb();
  const bilan = { creees: 0, modifiees: 0, erreurs: [] };
  transaction(() => {
    lignes.slice(1).forEach((l, i) => {
      const lire = (cle) => (index[cle] < 0 ? '' : net(l[index[cle]], 300));
      if (!l.some((c) => net(c))) return;
      try {
        const nomSite = lire('site');
        const site = nomSite ? db.prepare('SELECT id, nom FROM sites WHERE nom = ? COLLATE NOCASE').get(nomSite) : null;
        if (nomSite && !site) throw new Error(`site inconnu : ${nomSite}`);
        const code = lire('uf');
        const uf = code ? db.prepare('SELECT id FROM ufs WHERE code = ?').get(code) : null;
        if (code && !uf) throw new Error(`UF inconnue : ${code}`);
        const champs = { batiment: lire('batiment'), etage: lire('etage'), porte: lire('porte'), libelle: lire('libelle') };
        const connu = db.prepare('SELECT id FROM lieux WHERE nom = ?').get(composerNom({ site: site?.nom, ...champs }));
        if (connu) {
          db.prepare('UPDATE lieux SET uf_id = COALESCE(?, uf_id), repere = COALESCE(?, repere), actif = 1 WHERE id = ?').run(uf?.id ?? null, lire('repere') || null, connu.id);
          bilan.modifiees += 1;
        } else {
          creerLieu(null, { siteId: site?.id, ufId: uf?.id, repere: lire('repere'), ...champs });
          bilan.creees += 1;
        }
      } catch (e) {
        bilan.erreurs.push({ ligne: i + 2, message: e.message });
      }
    });
    tracer(acteur, 'import:lieux', { details: { creees: bilan.creees, modifiees: bilan.modifiees, erreurs: bilan.erreurs.length } });
  });
  return bilan;
}
