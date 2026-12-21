// Équipes techniques, et domaines : ce qui se signale, et chez qui cela arrive.

import { ouvrirDb, transaction } from './db.js';
import { tracer } from './audit.js';
import { memeGroupe } from './roles.js';

const net = (v, max = 300) => String(v ?? '').trim().slice(0, max);
const requis = (v, message, max) => {
  const t = net(v, max);
  if (!t) throw new Error(message);
  return t;
};

// --- Équipes ---------------------------------------------------------------------------

export function listerEquipes() {
  const db = ouvrirDb();
  const membres = new Map();
  for (const m of db.prepare('SELECT * FROM equipe_membres ORDER BY login').all()) {
    membres.set(m.equipe_id, [...(membres.get(m.equipe_id) ?? []), m.login.toLowerCase()]);
  }
  return db.prepare('SELECT * FROM equipes ORDER BY libelle').all().map((e) => ({ ...e, membres: membres.get(e.id) ?? [] }));
}

const listeLogins = (v) => [...new Set([].concat(v ?? []).flatMap((x) => String(x).split(/[\s,;]+/)).map((x) => x.trim().toLowerCase()).filter(Boolean))];

/**
 * @param {string} acteur
 * @param {{ id?: number, libelle: string, courriel?: string, telephone?: string, groupe?: string, voitPostes?: boolean, membres?: string | string[] }} equipe
 */
export function enregistrerEquipe(acteur, { id = 0, libelle, courriel = '', telephone = '', groupe = '', voitPostes = false, membres }) {
  const l = requis(libelle, "Donnez un nom à l'équipe.", 80);
  const logins = membres === undefined ? null : listeLogins(membres);
  for (const x of logins ?? []) if (!/^[\w.@\\-]{1,100}$/.test(x)) throw new Error(`Identifiant invalide : ${x}`);
  const db = ouvrirDb();
  if (db.prepare('SELECT 1 FROM equipes WHERE libelle = ? AND id <> ?').get(l, id)) throw new Error(`L'équipe « ${l} » existe déjà.`);
  return transaction(() => {
    const champs = [l, net(courriel, 200) || null, net(telephone, 40) || null, net(groupe, 300) || null, voitPostes ? 1 : 0];
    let equipeId = id;
    if (id) {
      const r = db.prepare('UPDATE equipes SET libelle = ?, courriel = ?, telephone = ?, groupe = ?, voit_postes = ? WHERE id = ?').run(...champs, id);
      if (!r.changes) throw new Error('Équipe introuvable.');
    } else {
      equipeId = Number(db.prepare('INSERT INTO equipes (libelle, courriel, telephone, groupe, voit_postes) VALUES (?, ?, ?, ?, ?)').run(...champs).lastInsertRowid);
    }
    if (logins) {
      db.prepare('DELETE FROM equipe_membres WHERE equipe_id = ?').run(equipeId);
      const ajouter = db.prepare('INSERT OR IGNORE INTO equipe_membres (equipe_id, login) VALUES (?, ?)');
      for (const x of logins) ajouter.run(equipeId, x);
    }
    tracer(acteur, 'equipe:enregistrer', { entite: 'equipe', entiteId: equipeId, details: { libelle: l, ...(logins ? { membres: logins } : {}) } });
    return equipeId;
  });
}

export function supprimerEquipe(acteur, id) {
  const db = ouvrirDb();
  const { n } = db.prepare('SELECT COUNT(*) n FROM domaines WHERE equipe_id = ?').get(Number(id));
  if (n) throw new Error(`Impossible : ${n} domaine(s) arrivent chez cette équipe. Confiez-les d'abord à une autre.`);
  const tenu = db.prepare('SELECT (SELECT COUNT(*) FROM types_materiel WHERE equipe_id = ?1) + (SELECT COUNT(*) FROM contrats WHERE equipe_id = ?1) + (SELECT COUNT(*) FROM pieces WHERE equipe_id = ?1) AS n').get(Number(id)).n;
  if (tenu) throw new Error('Impossible : cette équipe entretient des équipements, ou tient des contrats ou des pièces.');
  db.prepare('DELETE FROM equipes WHERE id = ?').run(Number(id));
  tracer(acteur, 'equipe:supprimer', { entite: 'equipe', entiteId: Number(id) });
}

// Quand une équipe désigne un groupe de l'annuaire, ce groupe fait foi à chaque connexion.
export function suivreGroupes(login, groupes = []) {
  const db = ouvrirDb();
  const l = String(login).toLowerCase();
  for (const e of db.prepare("SELECT id, groupe FROM equipes WHERE COALESCE(groupe, '') <> ''").all()) {
    if (groupes.some((g) => memeGroupe(g, e.groupe))) db.prepare('INSERT OR IGNORE INTO equipe_membres (equipe_id, login) VALUES (?, ?)').run(e.id, l);
    else db.prepare('DELETE FROM equipe_membres WHERE equipe_id = ? AND login = ?').run(e.id, l);
  }
}

// Les équipes dont on traite les demandes : les siennes, toutes pour l'administrateur.
export function equipesDe(u) {
  if (!u) return [];
  const db = ouvrirDb();
  return (u.role === 'admin' ? db.prepare('SELECT id FROM equipes').all()
    : db.prepare('SELECT equipe_id AS id FROM equipe_membres WHERE login = ?').all(u.login)).map((e) => e.id);
}

// Un électricien n'a pas à lire l'inventaire des ordinateurs : c'est l'équipe qui en donne le droit.
export function voitPostes(u) {
  if (!u) return false;
  if (['admin', 'materiel', 'controleur'].includes(u.role)) return true;
  return Boolean(ouvrirDb()
    .prepare('SELECT 1 FROM equipe_membres m JOIN equipes e ON e.id = m.equipe_id WHERE m.login = ? AND e.voit_postes = 1').get(u.login));
}

// --- Domaines --------------------------------------------------------------------------

const DOMAINE = `SELECT d.*, e.libelle AS equipe, e.telephone AS equipe_telephone, e.courriel AS equipe_courriel
  FROM domaines d JOIN equipes e ON e.id = d.equipe_id`;

export function listerDomaines({ actifs = false, genre = '' } = {}) {
  const cond = [...(actifs ? ['d.actif = 1'] : []), ...(['panne', 'besoin'].includes(genre) ? [`COALESCE(d.${genre}, '') <> ''`] : [])];
  return ouvrirDb().prepare(`${DOMAINE} ${cond.length ? `WHERE ${cond.join(' AND ')}` : ''} ORDER BY d.ordre, d.libelle`).all();
}
export const domaineParId = (id) => ouvrirDb().prepare(`${DOMAINE} WHERE d.id = ?`).get(Number(id)) ?? null;

// Tant qu'aucun domaine n'est déclaré, pannes et travaux restent invisibles.
export const interventionsActives = () => Boolean(ouvrirDb().prepare('SELECT 1 FROM domaines WHERE actif = 1 LIMIT 1').get());

export const ICONES_DOMAINE = {
  ordinateur: 'Ordinateur', fenetre: 'Logiciel', imprimante: 'Imprimante', telephone: 'Téléphone', reseau: 'Réseau', eclair: 'Électricité',
  goutte: 'Eau', porte: 'Porte', medical: 'Appareil médical', chaleur: 'Température', uf: 'Bâtiment', outil: 'Outil', question: 'Question',
};

/** @param {string} acteur @param {any} champs */
export function enregistrerDomaine(acteur, {
  id = 0, libelle, equipeId, icone = 'outil', panne = '', besoin = '', mots = '', appareil = '', logiciel = false, actif = true,
}) {
  const l = requis(libelle, 'Donnez un nom au domaine.', 80);
  const db = ouvrirDb();
  if (!db.prepare('SELECT 1 FROM equipes WHERE id = ?').get(Number(equipeId))) throw new Error("Choisissez l'équipe qui reçoit ces demandes.");
  if (!net(panne) && !net(besoin)) throw new Error('Donnez au moins un exemple de panne ou de besoin : sans lui, le domaine ne serait proposé nulle part.');
  if (db.prepare('SELECT 1 FROM domaines WHERE libelle = ? AND id <> ?').get(l, id)) throw new Error(`Le domaine « ${l} » existe déjà.`);
  const champs = [l, Object.hasOwn(ICONES_DOMAINE, icone) ? icone : 'outil', Number(equipeId), net(panne, 200) || null, net(besoin, 200) || null,
    net(mots, 1000) || null, ['poste', 'autre'].includes(appareil) ? appareil : '', logiciel ? 1 : 0, actif ? 1 : 0];
  let domaineId = id;
  if (id) {
    const r = db
      .prepare('UPDATE domaines SET libelle = ?, icone = ?, equipe_id = ?, panne = ?, besoin = ?, mots = ?, appareil = ?, logiciel = ?, actif = ? WHERE id = ?')
      .run(...champs, id);
    if (!r.changes) throw new Error('Domaine introuvable.');
  } else {
    domaineId = Number(db
      .prepare(
        `INSERT INTO domaines (libelle, icone, equipe_id, panne, besoin, mots, appareil, logiciel, actif, ordre)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, (SELECT COALESCE(MAX(ordre), 0) + 1 FROM domaines))`,
      )
      .run(...champs).lastInsertRowid);
  }
  tracer(acteur, 'domaine:enregistrer', { entite: 'domaine', entiteId: domaineId, details: { libelle: l, actif: Boolean(actif) } });
  return domaineId;
}

const INFO = 'Informatique';
const TECH = 'Services techniques';
const BIOMED = 'Biomédical';
const TRANSMET = "Décrivez simplement, l'équipe transmettra";

const DOMAINES_COURANTS = [
  {
    libelle: 'Ordinateur', icone: 'ordinateur', equipe: INFO, appareil: 'poste',
    panne: "Ne s'allume pas, très lent, écran noir, souris ou clavier",
    mots: 'ordinateur, ordi, pc, portable, poste, ecran, clavier, souris, casque, webcam, usb, batterie, chargeur, windows, session, douchette, lecteur de carte, tablette',
  },
  {
    libelle: 'Logiciel ou mot de passe', icone: 'fenetre', equipe: INFO, appareil: 'poste', logiciel: true,
    panne: "Message d'erreur, connexion refusée, logiciel qui se ferme", besoin: 'Installer un logiciel sur mon poste',
    mots: 'logiciel, application, programme, mot de passe, mdp, identifiant, connexion, connecter, message, messagerie, mail, outlook, excel, word, fichier, dossier partage, lecteur reseau',
  },
  {
    libelle: 'Imprimante ou scanner', icone: 'imprimante', equipe: INFO, appareil: 'autre',
    panne: "N'imprime plus, bourrage papier, traces sur les feuilles", besoin: 'Ajouter une imprimante',
    mots: 'imprimante, imprime, imprimer, impression, bourrage, scanner, scan, photocopieur, copieur, photocopieuse, toner, cartouche, etiqueteuse, bracelet',
  },
  {
    libelle: 'Téléphone', icone: 'telephone', equipe: INFO, appareil: 'autre',
    panne: 'Pas de tonalité, appels impossibles, poste muet', besoin: 'Une nouvelle ligne, un renvoi',
    mots: 'telephone, tel, dect, tonalite, combine, ligne, appel, renvoi, bip, fax',
  },
  {
    libelle: 'Réseau ou Wi-Fi', icone: 'reseau', equipe: INFO, appareil: 'poste',
    panne: 'Pas de réseau, Wi-Fi coupé, internet inaccessible', besoin: 'Une prise réseau de plus',
    mots: 'reseau, wifi, wi-fi, internet, prise reseau, prise informatique, intranet, vpn',
  },
  {
    libelle: 'Électricité, éclairage', icone: 'eclair', equipe: TECH,
    panne: 'Ampoule grillée, prise sans courant, disjoncteur', besoin: 'Une prise, un éclairage de plus',
    mots: 'electricite, electrique, courant, ampoule, lumiere, neon, eclairage, lampe, prise, disjoncteur, interrupteur, volet, store',
  },
  {
    libelle: 'Eau, sanitaires', icone: 'goutte', equipe: TECH,
    panne: "Fuite, WC bouchés, plus d'eau chaude", besoin: 'Un lavabo, un distributeur à installer',
    mots: 'eau, eau chaude, fuite, robinet, lavabo, evier, wc, toilette, chasse d eau, douche, siphon, canalisation, plomberie, inonde, inondation, bouche, bouchee',
  },
  {
    libelle: 'Porte, serrure, meuble', icone: 'porte', equipe: TECH,
    panne: 'Porte qui ferme mal, serrure bloquée, étagère cassée', besoin: 'Une étagère, un double de clé, un meuble à poser',
    mots: 'porte, serrure, cle, clef, poignee, verrou, placard, tiroir, etagere, armoire, meuble, chaise, fauteuil, menuiserie, fenetre, vitre, badge, tableau blanc',
  },
  {
    libelle: 'Chauffage, climatisation', icone: 'chaleur', equipe: TECH,
    panne: 'Trop froid, trop chaud, ventilation bruyante',
    mots: 'chauffage, radiateur, clim, froid, chaud, temperature, ventilation, vmc, aeration',
  },
  {
    libelle: 'Bâtiment, ascenseur', icone: 'uf', equipe: TECH,
    panne: 'Ascenseur arrêté, plafond abîmé, sol dangereux', besoin: 'Peinture, signalétique, déménagement de bureau',
    mots: 'ascenseur, monte charge, plafond, mur, sol, carrelage, peinture, toit, infiltration, trou, signaletique, panneau, demenagement, demenager, travaux, parking',
  },
  {
    libelle: 'Appareil médical', icone: 'medical', equipe: BIOMED, appareil: 'autre',
    panne: 'Pousse-seringue, moniteur, lit médicalisé, tensiomètre', besoin: 'Un appareil en plus ou en prêt',
    mots: 'appareil medical, dispositif medical, biomedical, biomed, pousse seringue, pousse-seringue, seringue electrique, scope, moniteur, monitoring, perfusion, pompe a, respirateur, '
      + 'tensiometre, thermometre, glucometre, lecteur de glycemie, saturometre, oxymetre, ecg, electrocardiogramme, defibrillateur, echographe, lit medicalise, lit electrique, '
      + 'le lit, un lit, du lit, leve malade, leve-malade, aspirateur de mucosites, matelas a air, autoclave',
  },
  { libelle: 'Autre, ou je ne sais pas', icone: 'question', equipe: INFO, panne: TRANSMET, besoin: TRANSMET },
];

export function ajouterDomainesCourants(acteur) {
  return transaction(() => {
    const equipes = new Map(listerEquipes().map((e) => [e.libelle, e.id]));
    for (const libelle of [INFO, TECH, BIOMED]) {
      if (!equipes.has(libelle)) equipes.set(libelle, enregistrerEquipe(acteur, { libelle, voitPostes: libelle === INFO }));
    }
    const connus = new Set(listerDomaines().map((d) => d.libelle.toLowerCase()));
    const neufs = DOMAINES_COURANTS.filter((d) => !connus.has(d.libelle.toLowerCase()));
    for (const { equipe, ...d } of neufs) enregistrerDomaine(acteur, { ...d, equipeId: equipes.get(equipe) });
    return neufs.length;
  });
}
