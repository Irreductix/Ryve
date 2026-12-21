// Reprise d'un autre outil : parc, historique, contrats et pièces, depuis un tableur dont on ne connaît pas les titres d'avance.

import { ouvrirDb, transaction } from './db.js';
import { tracer } from './audit.js';
import { reconnaitreLieu, simplifier } from './lieux.js';
import { lireTableau } from './tableur.js';
import { getParametre } from './parametres.js';
import { typesEntretenus, equipementParId, enregistrerEquipement } from './equipements.js';
import { consigner, lireDate, aujourdhui } from './registre.js';
import { creerPlan, listerPlans, suivreEquipement, ajouterPeriode, periode } from './preventif.js';
import { listerContrats, contratParId, enregistrerContrat, pieceParId, enregistrerPiece, approvisionner } from './contrats.js';

const net = (v, max = 200) => String(v ?? '').trim().slice(0, max);
const requis = (v, message, max) => {
  const t = net(v, max);
  if (!t) throw new Error(message);
  return t;
};
const OUI = /^(oui|o|yes|y|1|x|vrai|true)$/;
const titreNet = (x) => simplifier(x).replace(/_/g, ' ').replace(/[^\w°/ -]/g, ' ').replace(/\s+/g, ' ').trim();
const INVENTAIRE = [/^(n(um(ero)?|°|o)?\.? ?(d ?)?)?(inventaire|inv)/, /^code (equipement|materiel|bien|inventaire)/, /^n° (equipement|materiel|bien)/, /^(numero|identifiant) (equipement|materiel|bien)/, /^(equipement|identifiant|matricule)$/];

// « 12 », « 6 mois », « annuelle », « tous les 2 ans », « 26 semaines ». Sans unité, celle du titre, sinon des mois.
/** @type {[RegExp, number, string][]} */
const MOTS_PERIODE = [[/hebdo/, 1, 'semaine'], [/bimestr/, 2, 'mois'], [/trimestr/, 3, 'mois'], [/quadrimestr/, 4, 'mois'], [/semestr/, 6, 'mois'], [/mensu/, 1, 'mois'], [/bisannu|biennal/, 24, 'mois'], [/quinquenn/, 60, 'mois'], [/trienn/, 36, 'mois'], [/annu|an$/, 12, 'mois'], [/quotid|journ/, 1, 'jour']];
export function lirePeriode(v, titre = '') {
  const t = simplifier(v);
  if (!t) return null;
  const n = Math.round(Number(t.match(/\d+/)?.[0] ?? 0));
  if (n) {
    const u = /\bans?\b|annee/.test(t) ? 'an' : /semaine/.test(t) ? 'semaine' : /jour/.test(t) ? 'jour' : /mois/.test(t) ? 'mois'
      : /\bans?\b|annee/.test(titre) ? 'an' : /semaine/.test(titre) ? 'semaine' : /jour/.test(titre) ? 'jour' : 'mois';
    // 24 mois et 2 ans sont le même entretien : un seul plan.
    const p = u === 'an' ? { tousLes: n * 12, unite: 'mois' } : u === 'jour' && n % 365 === 0 ? { tousLes: (n / 365) * 12, unite: 'mois' } : { tousLes: n, unite: u };
    if (p.tousLes <= (p.unite === 'mois' ? 240 : 520)) return p;
  } else {
    const mot = MOTS_PERIODE.find(([motif]) => motif.test(t));
    if (mot) return { tousLes: mot[1], unite: mot[2] };
  }
  throw new Error(`périodicité illisible : ${net(v, 40)} (par exemple « 12 mois »)`);
}
const entierSouple = (v) => (/^\d+([.,]0+)?$/.test(v.replace(/\s/g, '')) ? String(parseInt(v.replace(/\s/g, ''), 10)) : v);

/**
 * Chaque reprise : ce qu'elle attend, et ce qu'elle fait d'une ligne. `motifs` reconnaît la colonne à son titre ;
 * l'écran laisse corriger, donc un titre inconnu n'est jamais bloquant.
 * @type {Record<string, any>}
 */
export const REPRISES = {
  parc: {
    titre: 'Les équipements', trace: 'import:equipements', noms: ['équipement', 's'],
    aide: 'Une ligne par appareil. Avec la périodicité et le dernier entretien, les prochaines dates sont calculées.',
    champs: {
      inventaire: { libelle: "Numéro d'inventaire", requis: true, motifs: INVENTAIRE },
      type: { libelle: 'Type', motifs: [/^type/, /^famille/, /^designation/, /^categorie/, /^nature/, /^libelle/, /^cneh/] },
      marque: { libelle: 'Marque', motifs: [/^marque/, /^fabricant/, /^constructeur/] },
      modele: { libelle: 'Modèle', motifs: [/^modele/, /^reference/] },
      numeroSerie: { libelle: 'Numéro de série', motifs: [/^(n(um(ero)?|°|o)?\.? ?(de )?)?serie/, /^s\/?n$/] },
      lieu: { libelle: 'Lieu', motifs: [/^lieu/, /^local/, /^emplacement/, /^piece/, /^porte/] },
      uf: { libelle: 'Service ou UF', motifs: [/^(code )?uf/, /^service/, /^unite/, /^centre/] },
      miseEnService: { libelle: 'Mise en service', motifs: [/^(date (de )?)?mise en service/, /^date.*(service|acquisition|achat)/] },
      garantieFin: { libelle: 'Fin de garantie', motifs: [/garantie/] },
      fournisseur: { libelle: 'Fournisseur', motifs: [/^fournisseur/] },
      prix: { libelle: "Prix d'achat", motifs: [/^prix/, /^valeur/, /^cout/, /^montant/] },
      criticite: { libelle: 'Importance pour les soins', motifs: [/^criticite/, /^classe de criticite/] },
      obligation: { libelle: 'Soumis à une obligation (oui, non)', motifs: [/^obligation/, /^reglementaire/, /^soumis/] },
      etat: { libelle: 'État', motifs: [/^etat/, /^statut/, /^situation/] },
      contrat: { libelle: 'Contrat (numéro ou nom)', motifs: [/contrat/] },
      periode: { libelle: "Périodicité de l'entretien", motifs: [/^entretien tous/, /^periodicite/, /^frequence/] },
      dernier: { libelle: 'Dernier entretien', motifs: [/^derni/, /^date (du )?derni/] },
      prochain: { libelle: 'Prochain entretien', motifs: [/^prochain/, /^date (du |de )?(prochain|echeance)/, /^echeance/] },
      note: { libelle: 'Note', motifs: [/^note/, /^commentaire/, /^observation/, /^remarque/] },
    },
    modele: [
      ['Inventaire', 'Type', 'Marque', 'Modèle', 'Numéro de série', 'Lieu', 'UF', 'Mise en service', 'Fin de garantie', 'Fournisseur', "Prix d'achat", 'Criticité', 'Obligation', 'État', 'Contrat',
        'Périodicité', 'Dernier entretien', 'Prochain entretien'],
      ['BM-01001', 'Pousse-seringue', 'Exemple', 'PS 50', 'SN-0001', 'A012', '2401', '12/03/2021', '12/03/2023', 'Fournisseur Exemple', '1450,00', 'vitale', 'oui', 'en service', '', '12 mois', '04/02/2026', ''],
    ],
    preparer: reprendreParc,
  },
  historique: {
    titre: "L'historique", trace: 'import:historique', noms: ['ligne de registre', 's'],
    aide: "Une ligne par intervention passée : le registre de chaque appareil repart avec son passé. Après les équipements.",
    champs: {
      inventaire: { libelle: "Numéro d'inventaire", requis: true, motifs: INVENTAIRE },
      faitLe: { libelle: 'Date', requis: true, motifs: [/^date/, /^fait le/, /^realise/] },
      texte: { libelle: 'Compte rendu', requis: true, motifs: [/^compte rendu/, /^texte/, /^description/, /^libelle/, /^travaux/, /^commentaire/, /^observation/] },
      nature: { libelle: 'Nature', motifs: [/^nature/, /^type/, /^genre/] },
      intervenant: { libelle: 'Intervenant', motifs: [/^intervenant/, /^technicien/, /^prestataire/, /^societe/, /^realise par/, /^fait par/] },
      resultat: { libelle: 'Résultat', motifs: [/^resultat/, /^conformite/, /^conclusion/] },
      cout: { libelle: 'Coût', motifs: [/^cout/, /^prix/, /^montant/] },
    },
    modele: [
      ['Inventaire', 'Date', 'Nature', 'Intervenant', 'Compte rendu', 'Résultat', 'Coût'],
      ['BM-01001', '04/02/2026', 'entretien', 'Fournisseur Exemple', 'Batterie changée, débit vérifié.', 'conforme', '85,00'],
    ],
    preparer: reprendreHistorique,
  },
  contrats: {
    titre: 'Les contrats', trace: 'import:contrats', noms: ['contrat', 's'],
    aide: "Une ligne par contrat, ou une ligne par appareil couvert : les lignes d'un même contrat se rejoignent.",
    champs: {
      numero: { libelle: 'Numéro du contrat', motifs: [/^(n(um(ero)?|°|o)?\.? ?(du |de )?)contrat/, /^numero$/, /^n°$/, /^code contrat/, /^reference/, /^contrat$/] },
      libelle: { libelle: 'Objet', motifs: [/^objet/, /^libelle/, /^intitule/, /^designation/, /^nom/, /^description/] },
      prestataire: { libelle: 'Société', motifs: [/^societe/, /^prestataire/, /^fournisseur/, /^titulaire/, /^mainteneur/] },
      telephone: { libelle: 'Téléphone du dépannage', motifs: [/^tel/, /^depannage/, /^hotline/, /^astreinte/] },
      courriel: { libelle: 'Courriel', motifs: [/^courriel/, /mail/] },
      debut: { libelle: 'Début', motifs: [/debut/, /^du$/, /^date d effet/, /^effet/] },
      fin: { libelle: 'Fin', motifs: [/^(date (de )?)?fin/, /^au$/, /^echeance/, /^expiration/, /^date d (echeance|expiration)/] },
      preavis: { libelle: 'Préavis', motifs: [/preavis/, /denonciation/] },
      montant: { libelle: 'Montant par an', motifs: [/^montant/, /^prix/, /^cout/, /^valeur/] },
      couverture: { libelle: 'Ce qui est compris', motifs: [/^couverture/, /^compris/, /^niveau/, /^type/, /^commentaire/, /^observation/] },
      equipements: { libelle: "Équipements couverts (numéros d'inventaire)", motifs: [/equipement/, /inventaire/, /^materiel/, /^appareil/] },
      etat: { libelle: 'État (clos ou non)', motifs: [/^etat/, /^statut/, /^clos/] },
    },
    modele: [
      ['Numéro', 'Objet', 'Société', 'Téléphone', 'Courriel', 'Début', 'Fin', 'Préavis (jours)', 'Montant par an', 'Couverture', 'Équipements', 'État'],
      ['C-2026-01', 'Maintenance des pousse-seringues', 'Fournisseur Exemple', '01 00 00 00 00', 'sav@exemple.fr', '01/01/2026', '31/12/2028', '90', '1180,00', 'Pièces et main-d\'œuvre', 'BM-01001, BM-01002', 'en cours'],
    ],
    preparer: reprendreContrats,
  },
  pieces: {
    titre: 'Les pièces détachées', trace: 'import:pieces', noms: ['pièce', 's'],
    aide: "Une ligne par référence. Si la pièce existe déjà, la quantité du fichier vaut comptage : l'écart est gardé dans ses mouvements.",
    champs: {
      reference: { libelle: 'Référence', requis: true, motifs: [/^ref/, /^code/, /^article/, /^n° (article|piece)/, /^numero/] },
      libelle: { libelle: 'Nom', motifs: [/^nom/, /^libelle/, /^designation/, /^description/, /^piece/] },
      quantite: { libelle: 'Quantité en stock', motifs: [/^quantite/, /^qte/, /^stock( reel| actuel| physique)?$/, /^en stock/, /^combien/] },
      seuil: { libelle: "Seuil d'alerte", motifs: [/seuil/, /mini/, /alerte/] },
      emplacement: { libelle: 'Rangée', motifs: [/^emplacement/, /^rangee/, /^casier/, /^lieu/, /^magasin/, /^localisation/] },
      fournisseur: { libelle: 'Fournisseur', motifs: [/^fournisseur/, /^fabricant/, /^marque/] },
      prix: { libelle: 'Prix unitaire', motifs: [/^prix/, /^cout/, /^p\.? ?u/, /^valeur unitaire/, /^pump/] },
    },
    modele: [
      ['Référence', 'Nom', 'Quantité', 'Seuil', 'Emplacement', 'Fournisseur', 'Prix unitaire'],
      ['BAT-PS50', 'Batterie de pousse-seringue PS 50', '4', '2', 'Atelier, étagère 1', 'Fournisseur Exemple', '38,50'],
    ],
    preparer: reprendrePieces,
  },
};

// --- Reconnaître les colonnes ----------------------------------------------------------------------

const cleSouvenir = (quoi, equipeId) => `reprise:${quoi}:${Number(equipeId)}`;

function deviner(entete, champs, souvenir) {
  const index = {};
  const prises = new Set();
  const prendre = (cle, test) => {
    const i = entete.findIndex((n, k) => n && !prises.has(k) && test(n));
    if (i >= 0) { index[cle] = i; prises.add(i); }
    return i >= 0;
  };
  for (const cle of Object.keys(champs)) if (souvenir[cle]) prendre(cle, (n) => n === souvenir[cle]);
  // Un titre déjà appris, y compris « ne pas lire », l'emporte sur les motifs.
  for (const [cle, { motifs }] of Object.entries(champs)) if (index[cle] === undefined && souvenir[cle] !== '') motifs.some((m) => prendre(cle, (n) => m.test(n)));
  return index;
}

/**
 * Lit le fichier et propose une colonne par champ. La ligne de titres n'est pas toujours la première : on garde celle qui en reconnaît le plus.
 * @param {string} quoi @param {Buffer} tampon @param {{ equipeId?: number, colonnes?: Record<string, number> | null }} [options]
 */
export function lireReprise(quoi, tampon, { equipeId = 0, colonnes = null } = {}) {
  const def = REPRISES[quoi];
  if (!def) throw new Error('Reprise inconnue.');
  const lignes = lireTableau(tampon);
  let souvenir = {};
  try {
    souvenir = JSON.parse(getParametre(cleSouvenir(quoi, equipeId), '{}'));
  } catch { /* un souvenir abîmé ne vaut pas mieux qu'aucun */ }
  let titres = 0;
  let index = {};
  lignes.slice(0, 15).forEach((l, i) => {
    const essai = deviner(l.map(titreNet), def.champs, souvenir);
    if (Object.keys(essai).length > Object.keys(index).length) { index = essai; titres = i; }
  });
  // Aucun titre connu : la ligne la plus remplie du début fait l'en-tête, et l'écran demande le reste.
  if (!Object.keys(index).length) {
    const remplies = lignes.slice(0, 15).map((l) => l.filter((v) => String(v).trim()).length);
    titres = Math.max(0, remplies.indexOf(Math.max(...remplies)));
  }
  const entete = lignes[titres] ?? [];
  const donnees = lignes.slice(titres + 1);
  if (!donnees.length) throw new Error('Le fichier est vide, ou n’a pas de ligne de titres.');
  if (colonnes) index = Object.fromEntries(Object.entries(colonnes).filter(([c, i]) => Object.hasOwn(def.champs, c) && Number.isInteger(i) && i >= 0 && i < entete.length));
  return { def, entete, index, donnees, premiere: titres + 2 };
}

const ANNULER = Symbol('simulation');

/**
 * Une reprise en cours. Chaque ligne passe ou échoue seule ; `passer` et `finir` s'appellent dans une transaction.
 * @param {string} acteur @param {string} quoi @param {ReturnType<typeof lireReprise>} lecture
 * @param {{ equipeId: number, simuler?: boolean, colonnes?: Record<string, number> | null }} options
 */
function ouvrirReprise(acteur, quoi, { def, entete, index, donnees, premiere }, { equipeId, simuler = false, colonnes = null }) {
  for (const [cle, c] of Object.entries(def.champs)) if (c.requis && index[cle] === undefined) throw new Error(`Colonne « ${c.libelle} » introuvable : dites laquelle c'est.`);
  const prises = new Set(Object.values(index));
  const bilan = {
    creees: 0, modifiees: 0, erreurs: [], avis: [], details: {}, simuler,
    lues: Object.fromEntries(Object.entries(index).map(([c, i]) => [c, entete[i]])), ignorees: entete.filter((t, i) => String(t).trim() && !prises.has(i)),
  };
  const compter = (cle, n = 1) => { bilan.details[cle] = (bilan.details[cle] ?? 0) + n; };
  let atelier = null;
  let faites = 0;
  const une = (db, l, numero) => {
    const lire = (cle) => (index[cle] === undefined ? '' : net(l[index[cle]], 5000));
    const avis = bilan.avis.length;
    const details = { ...bilan.details };
    db.exec('SAVEPOINT ligne');
    try {
      atelier.ligne(lire, (message) => bilan.avis.push({ ligne: numero, message }));
    } catch (e) {
      db.exec('ROLLBACK TO ligne');
      atelier.oublier?.();
      bilan.avis.length = avis;
      bilan.details = details;
      bilan.erreurs.push({ ligne: numero, message: e.message });
    }
    db.exec('RELEASE ligne');
  };
  return {
    bilan,
    total: donnees.length,
    faites: () => faites,
    // Rend vrai tant qu'il reste des lignes.
    passer(jusqua = Infinity) {
      const db = ouvrirDb();
      atelier ??= def.preparer({ acteur, db, equipeId, bilan, compter, titre: (cle) => titreNet(entete[index[cle]] ?? '') });
      do {
        une(db, donnees[faites], premiere + faites);
        faites += 1;
      } while (faites < donnees.length && performance.now() < jusqua);
      return faites < donnees.length;
    },
    finir() {
      atelier.fin?.();
      if (simuler) return;
      if (colonnes) {
        ouvrirDb().prepare('INSERT INTO parametres (cle, valeur) VALUES (?, ?) ON CONFLICT(cle) DO UPDATE SET valeur = excluded.valeur')
          .run(cleSouvenir(quoi, equipeId), JSON.stringify(Object.fromEntries(Object.keys(def.champs).map((c) => [c, index[c] === undefined ? '' : titreNet(entete[index[c]])]))));
      }
      tracer(acteur, def.trace, { details: { creees: bilan.creees, modifiees: bilan.modifiees, erreurs: bilan.erreurs.length } });
    },
  };
}

/**
 * D'un seul tenant. En simulation, tout est défait à la fin : on voit le bilan avant d'écrire.
 * @param {string} acteur @param {string} quoi @param {Buffer} tampon
 * @param {{ equipeId: number, simuler?: boolean, colonnes?: Record<string, number> | null, lecture?: ReturnType<typeof lireReprise>,
 *   avancer?: (faites: number, total: number) => void }} options
 */
export function reprendre(acteur, quoi, tampon, { equipeId, simuler = false, colonnes = null, lecture = lireReprise(quoi, tampon, { equipeId, colonnes }), avancer = () => {} }) {
  const r = ouvrirReprise(acteur, quoi, lecture, { equipeId, simuler, colonnes });
  try {
    transaction(() => {
      while (r.passer(performance.now() + 200)) avancer(r.faites(), r.total);
      r.finir();
      if (simuler) throw ANNULER;
    });
  } catch (e) {
    if (e !== ANNULER) throw e;
  }
  return r.bilan;
}

/**
 * La même chose par petits lots : entre deux, le serveur répond aux autres. Interrompue, une reprise garde ce qui est écrit ;
 * renvoyer le fichier la termine sans rien doubler.
 * @param {string} acteur @param {string} quoi @param {ReturnType<typeof lireReprise>} lecture
 * @param {{ equipeId: number, colonnes?: Record<string, number> | null, avancer?: (faites: number, total: number) => void, lotMs?: number }} options
 */
export async function reprendreParLots(acteur, quoi, lecture, { equipeId, colonnes = null, avancer = () => {}, lotMs = 20 }) {
  const r = ouvrirReprise(acteur, quoi, lecture, { equipeId, colonnes });
  for (let reste = true; reste;) {
    transaction(() => {
      reste = r.passer(performance.now() + lotMs);
      if (!reste) r.finir();
    });
    avancer(r.faites(), r.total);
    await new Promise((suite) => { setImmediate(suite); });
  }
  return r.bilan;
}

// --- Le parc ---------------------------------------------------------------------------------------

function contratNomme(contrats, saisie) {
  const t = simplifier(saisie);
  const trouves = contrats.filter((c) => simplifier(c.numero ?? '') === t);
  const parNom = trouves.length ? trouves : contrats.filter((c) => simplifier(c.libelle) === t);
  return parNom.length === 1 ? parNom[0] : null;
}

function reprendreParc({ acteur, db, equipeId, bilan, compter, titre }) {
  const avant = typesEntretenus([equipeId]).length;
  const contrats = listerContrats([equipeId], { clos: false });
  const periodes = new Map();
  const titrePeriode = titre('periode');
  const ligne = (lire, avis) => {
    const inventaire = requis(lire('inventaire'), "numéro d'inventaire vide", 60);
    const connu = db.prepare('SELECT id FROM materiels WHERE inventaire = ?').get(inventaire);
    const actuel = connu ? equipementParId(connu.id) : null;
    if (connu && actuel?.equipe_id !== equipeId) throw new Error(`${inventaire} appartient déjà à une autre partie du parc`);
    if (!actuel && !lire('type')) throw new Error(`type manquant pour ${inventaire}`);
    const uf = lire('uf').match(/^\s*([\w-]+)/)?.[1] ?? '';
    const service = uf ? db.prepare('SELECT id FROM ufs WHERE code = ? OR libelle = ? COLLATE NOCASE').get(uf, lire('uf')) : null;
    const contrat = lire('contrat') ? contratNomme(contrats, lire('contrat')) : null;
    const garde = (cle, valeur) => lire(cle) || valeur || '';
    const crit = simplifier(lire('criticite'));
    const obligation = lire('obligation') ? OUI.test(simplifier(lire('obligation'))) : actuel?.obligation;
    const id = enregistrerEquipement(acteur, {
      id: actuel?.id ?? 0, equipeId, inventaire, type: garde('type', actuel?.type_libelle), marque: garde('marque', actuel?.marque), modele: garde('modele', actuel?.modele),
      numeroSerie: garde('numeroSerie', actuel?.numero_serie), lieu: garde('lieu', actuel?.lieu), ufId: service?.id ?? actuel?.uf_id, miseEnService: garde('miseEnService', actuel?.mise_en_service),
      garantieFin: garde('garantieFin', actuel?.garantie_fin), fournisseur: garde('fournisseur', actuel?.fournisseur), prix: garde('prix', actuel?.prix), contratId: contrat?.id ?? actuel?.contrat_id,
      criticite: crit ? (/^(vital|critique|haute|elevee|3)/.test(crit) ? 2 : /^(import|moyenne|2)/.test(crit) ? 1 : 0) : actuel?.criticite, note: garde('note', actuel?.note), obligation,
    });
    const etat = simplifier(lire('etat'));
    const cible = /reform|sorti|rebut|detruit|cede/.test(etat) ? 'sorti' : /arret|hors service|panne|repar/.test(etat) ? 'reparation' : etat ? 'stock' : actuel?.etat ?? 'stock';
    if (cible !== (actuel?.etat ?? 'stock')) {
      db.prepare('UPDATE materiels SET etat = ?, sorti_le = ?, motif_sortie = ? WHERE id = ?').run(cible, cible === 'sorti' ? aujourdhui() : null, cible === 'stock' ? null : `Repris ainsi du fichier : ${lire('etat')}`, id);
    }
    const p = lirePeriode(lire('periode'), titrePeriode);
    const dernier = lireDate(lire('dernier'), 'dernier entretien');
    const prochain = lireDate(lire('prochain'), 'prochain entretien');
    if (cible !== 'sorti' && p) {
      const { type_id: typeId } = db.prepare('SELECT type_id FROM materiels WHERE id = ?').get(id);
      const cle = `${typeId}/${p.tousLes}/${p.unite}`;
      if (!periodes.has(cle)) {
        const existant = listerPlans({ typeId }).find((x) => x.unite === p.unite && x.tous_les === p.tousLes);
        periodes.set(cle, existant?.id ?? creerPlan(acteur, { typeId, libelle: `Entretien préventif, ${periode({ tous_les: p.tousLes, unite: p.unite })}`, ...p, reglementaire: Boolean(obligation), inscrits: false }));
      }
      const planId = periodes.get(cle);
      if (dernier && !db.prepare('SELECT 1 FROM operations WHERE plan_id = ? AND materiel_id = ? AND fait_le = ?').get(planId, id, dernier)) {
        consigner(acteur, id, { nature: 'entretien', faitLe: dernier, intervenant: 'Repris du fichier', texte: 'Dernier entretien connu à la reprise.', planId, trace: false });
      }
      suivreEquipement(acteur, planId, id, { prochaine: prochain ?? (dernier ? ajouterPeriode(dernier, p.tousLes, p.unite) : '') });
      compter('echeances');
    } else if (cible !== 'sorti' && prochain && !p) avis(`${inventaire} : une date de prochain entretien sans périodicité, laissée de côté`);
    if (lire('contrat') && !contrat) avis(`${inventaire} : contrat « ${lire('contrat').slice(0, 60)} » inconnu. Importez les contrats, puis ce fichier de nouveau.`);
    if (lire('uf') && !service) compter('servicesInconnus');
    if (lire('lieu') && !reconnaitreLieu(lire('lieu')).lieu) compter('lieuxLibres');
    if (cible === 'sorti') compter('reformes');
    bilan[actuel ? 'modifiees' : 'creees'] += 1;
  };
  // Une ligne défaite emporte l'entretien qu'elle venait de créer : on ne garde pas son numéro.
  return { ligne, oublier: () => periodes.clear(), fin: () => { compter('types', typesEntretenus([equipeId]).length - avant); } };
}

// --- L'historique ------------------------------------------------------------------------------------

function reprendreHistorique({ acteur, db, equipeId, bilan, compter }) {
  const connue = db.prepare('SELECT 1 FROM operations WHERE materiel_id = ? AND fait_le = ? AND texte = ?');
  return {
    ligne: (lire) => {
      const m = db.prepare('SELECT m.id, ty.equipe_id FROM materiels m JOIN types_materiel ty ON ty.id = m.type_id WHERE m.inventaire = ?').get(requis(lire('inventaire'), "numéro d'inventaire vide", 60));
      if (!m || m.equipe_id !== equipeId) throw new Error(`équipement inconnu : ${lire('inventaire').slice(0, 60)}`);
      const faitLe = lireDate(requis(lire('faitLe'), 'date vide'), 'date');
      const texte = requis(lire('texte'), 'compte rendu vide', 2000);
      if (connue.get(m.id, faitLe, texte)) { compter('deja'); return; }
      const r = simplifier(lire('resultat'));
      const resultat = !r ? '' : /^non|^ko|^nok/.test(r) ? 'non_conforme' : /reserve/.test(r) ? 'reserve' : /^conforme|^ok|^oui|^bon/.test(r) ? 'conforme' : '';
      const n = simplifier(lire('nature'));
      const nature = /control|qualite|verif/.test(n) && resultat ? 'controle' : /prevent|entretien|maintenance prev|control|qualite|verif/.test(n) ? 'entretien' : /cura|repar|panne|depann|correct/.test(n) ? 'reparation' : 'autre';
      consigner(acteur, m.id, { nature, faitLe, intervenant: lire('intervenant') || 'Repris du fichier', texte, resultat, cout: lire('cout'), trace: false });
      bilan.creees += 1;
    },
  };
}

// --- Les contrats --------------------------------------------------------------------------------------

function reprendreContrats({ acteur, db, equipeId, bilan, compter }) {
  const vus = new Set();
  // Lus une fois, puis tenus à jour : un gros fichier répète le même contrat des centaines de fois.
  const connus = new Map(listerContrats([equipeId]).map((c) => [c.id, c]));
  const trouverAppareil = db.prepare('SELECT m.id FROM materiels m JOIN types_materiel ty ON ty.id = m.type_id WHERE m.inventaire = ? AND ty.equipe_id = ?');
  return {
    ligne: (lire, avis) => {
      const [numero, libelle, prestataire] = [lire('numero'), lire('libelle'), lire('prestataire')];
      if (!numero && !libelle) throw new Error('ni numéro ni objet : impossible de reconnaître ce contrat');
      const trouve = [...connus.values()].find((c) => (numero ? simplifier(c.numero ?? '') === simplifier(numero)
        : !c.numero && simplifier(c.libelle) === simplifier(libelle) && (!prestataire || simplifier(c.prestataire) === simplifier(prestataire))));
      const actuel = trouve ? contratParId(trouve.id) : null;
      const garde = (cle, valeur) => lire(cle) || valeur || '';
      const jours = lire('preavis') ? { an: 365, mois: 30, semaine: 7 }[simplifier(lire('preavis')).match(/\b(an|mois|semaine)s?\b/)?.[1] ?? ''] ?? 1 : 1;
      const etat = simplifier(lire('etat'));
      const id = enregistrerContrat(acteur, {
        id: actuel?.id ?? 0, equipeId, numero: garde('numero', actuel?.numero), libelle: garde('libelle', actuel?.libelle) || `Contrat ${numero}`, prestataire: garde('prestataire', actuel?.prestataire),
        telephone: garde('telephone', actuel?.telephone), courriel: garde('courriel', actuel?.courriel), debut: garde('debut', actuel?.debut), fin: garde('fin', actuel?.fin),
        preavisJours: lire('preavis') ? Number(lire('preavis').match(/\d+/)?.[0] ?? 0) * jours : actuel?.preavis_jours ?? 90,
        montant: garde('montant', actuel?.montant), couverture: garde('couverture', actuel?.couverture),
        clos: etat ? /^(clos|clotur|resili|termin|expir|annul|inactif|oui)/.test(etat) : Boolean(actuel?.clos),
      });
      const inconnus = [];
      for (const n of new Set(lire('equipements').split(/[\n,;|]+/).map((x) => x.trim()).filter(Boolean))) {
        const m = trouverAppareil.get(n, equipeId);
        if (m) compter('couverts', Number(db.prepare('UPDATE materiels SET contrat_id = ? WHERE id = ? AND contrat_id IS NOT ?').run(id, m.id, id).changes));
        else inconnus.push(n);
      }
      if (inconnus.length) avis(`${contratParId(id).libelle} : numéros inconnus de l'équipe, ${inconnus.slice(0, 8).join(', ')}${inconnus.length > 8 ? `, et ${inconnus.length - 8} autres` : ''}`);
      if (!vus.has(id)) bilan[actuel ? 'modifiees' : 'creees'] += 1;
      vus.add(id);
      connus.set(id, contratParId(id));
    },
  };
}

// --- Les pièces ------------------------------------------------------------------------------------------

function reprendrePieces({ acteur, db, equipeId, bilan, compter }) {
  return {
    ligne: (lire) => {
      const reference = requis(lire('reference'), 'référence vide', 80);
      const connue = db.prepare('SELECT id FROM pieces WHERE equipe_id = ? AND reference = ?').get(equipeId, reference);
      const actuelle = connue ? pieceParId(connue.id) : null;
      const garde = (cle, valeur) => lire(cle) || valeur || '';
      const quantite = entierSouple(lire('quantite'));
      const id = enregistrerPiece(acteur, {
        id: actuelle?.id ?? 0, equipeId, reference, libelle: garde('libelle', actuelle?.libelle) || reference, quantite, seuil: entierSouple(lire('seuil')) || String(actuelle?.seuil ?? 0),
        emplacement: garde('emplacement', actuelle?.emplacement), fournisseur: garde('fournisseur', actuelle?.fournisseur), prix: garde('prix', actuelle?.prix), actif: actuelle ? Boolean(actuelle.actif) : true,
      });
      if (actuelle && quantite && quantite !== String(actuelle.quantite)) {
        approvisionner(acteur, id, { geste: 'compter', quantite, motif: 'Repris du fichier' });
        compter('comptees');
      }
      bilan[actuelle ? 'modifiees' : 'creees'] += 1;
    },
  };
}

// --- Le fichier en attente ----------------------------------------------------------------------------------

// Gardé le temps de choisir les colonnes : on ne le téléverse qu'une fois. Un seul par personne et par sujet.
export function deposerFichier(login, { quoi, equipeId, nom, tampon }) {
  const db = ouvrirDb();
  return transaction(() => {
    db.prepare('DELETE FROM reprises WHERE login = ? AND quoi = ?').run(login, quoi);
    return Number(db.prepare('INSERT INTO reprises (login, quoi, equipe_id, nom, contenu) VALUES (?, ?, ?, ?, ?)').run(login, quoi, equipeId, net(nom), tampon).lastInsertRowid);
  });
}
export const fichierDepose = (login, id) => ouvrirDb().prepare('SELECT * FROM reprises WHERE id = ? AND login = ?').get(Number(id), login) ?? null;
export const marquerImport = (id) => ouvrirDb().prepare("UPDATE reprises SET commence_le = datetime('now') WHERE id = ?").run(Number(id));
export const retirerFichier = (id) => ouvrirDb().prepare('DELETE FROM reprises WHERE id = ?').run(Number(id));
export const oublierFichiers = () => Number(ouvrirDb().prepare("DELETE FROM reprises WHERE cree_le < datetime('now', '-1 day')").run().changes);
