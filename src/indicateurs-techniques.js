// Indicateurs des équipes techniques : délais des pannes et des travaux, tenue et coût de l'entretien.

import { ouvrirDb } from './db.js';
import { versInstant, synthese } from './indicateurs.js';
import { compterEcheances, ajouterPeriode } from './preventif.js';
import { aujourdhui } from './registre.js';

const JOUR = 86400000;
const parmi = (colonne, ids) => (ids.length ? `${colonne} IN (${ids.map(() => '?').join(',')})` : '0');
const ecart = (de, a) => (versInstant(a) - versInstant(de)) / JOUR;

function regrouper(lignes, cle, libelle) {
  const groupes = new Map();
  for (const l of lignes) {
    if (!groupes.has(l[cle])) groupes.set(l[cle], { cle: l[cle], libelle: l[libelle], lignes: [] });
    groupes.get(l[cle]).lignes.push(l);
  }
  return [...groupes.values()];
}

// --- Pannes et travaux -----------------------------------------------------------------------------

export function interventionsEnCours(equipes, maintenant = new Date()) {
  const lignes = ouvrirDb()
    .prepare(
      `SELECT i.statut, i.genre, i.gene, i.assigne_a, i.cree_le FROM interventions i JOIN domaines d ON d.id = i.domaine_id
        WHERE i.statut IN ('ouverte','attente') AND ${parmi('d.equipe_id', equipes)}`,
    )
    .all(...equipes);
  const compte = (l) => ({ n: l.length, plusAncienne: l.length ? Math.max(...l.map((x) => (maintenant.getTime() - versInstant(x.cree_le)) / JOUR)) : null });
  return {
    toutes: compte(lignes),
    libres: compte(lignes.filter((l) => l.statut === 'ouverte' && !l.assigne_a)),
    bloquantes: compte(lignes.filter((l) => l.genre === 'panne' && l.gene > 0)),
    attente: compte(lignes.filter((l) => l.statut === 'attente')),
  };
}

const bilan = (lignes, depuis) => {
  const reglees = lignes.filter((l) => l.statut === 'resolue' && l.traite_le >= depuis);
  return {
    recues: lignes.filter((l) => l.cree_le >= depuis).length,
    reglees: reglees.length,
    rouvertes: reglees.filter((l) => l.rouvertures > 0).length,
    prise: synthese(lignes.filter((l) => l.pris_le && l.pris_le >= depuis).map((l) => ecart(l.cree_le, l.pris_le))),
    reglement: synthese(reglees.map((l) => ecart(l.cree_le, l.traite_le))),
  };
};

/** @param {{ depuis: string, equipes: number[] }} criteres */
export function bilanInterventions({ depuis, equipes }) {
  const lignes = ouvrirDb()
    .prepare(
      `SELECT i.genre, i.gene, i.statut, i.cree_le, i.pris_le, i.traite_le, i.rouvertures, d.id AS domaine_id, d.libelle AS domaine
         FROM interventions i JOIN domaines d ON d.id = i.domaine_id
        WHERE i.statut <> 'annulee' AND (i.cree_le >= ? OR i.traite_le >= ? OR i.pris_le >= ?) AND ${parmi('d.equipe_id', equipes)}`,
    )
    .all(depuis, depuis, depuis, ...equipes);
  const pannes = lignes.filter((l) => l.genre === 'panne');
  return {
    pannes: bilan(pannes, depuis),
    besoins: bilan(lignes.filter((l) => l.genre === 'besoin'), depuis),
    parGene: [2, 1, 0].map((gene) => ({ gene, ...bilan(pannes.filter((l) => l.gene === gene), depuis) })),
    parDomaine: regrouper(pannes, 'domaine_id', 'domaine').map((g) => ({ libelle: g.libelle, ...bilan(g.lignes, depuis) }))
      .sort((a, b) => b.recues - a.recues || a.libelle.localeCompare(b.libelle, 'fr')),
  };
}

// Ce qui retombe en panne : la réparation de trop, ou l'appareil à remplacer.
export function pannesRepetees({ depuis, equipes, limite = 10 }) {
  const chercher = (selection, jointure, groupe, minimum) => ouvrirDb()
    .prepare(
      `SELECT ${selection}, COUNT(*) AS n, MAX(i.cree_le) AS derniere FROM interventions i JOIN domaines d ON d.id = i.domaine_id ${jointure}
        WHERE i.genre = 'panne' AND i.statut <> 'annulee' AND i.cree_le >= ? AND ${parmi('d.equipe_id', equipes)}
        GROUP BY ${groupe} HAVING n >= ${minimum} ORDER BY n DESC, derniere DESC LIMIT ?`,
    )
    .all(depuis, ...equipes, limite);
  const materiels = chercher("'materiel' AS genre, m.id, m.inventaire AS nom, trim(ty.libelle || ' ' || m.marque || ' ' || COALESCE(m.modele, '')) AS detail, ty.equipe_id",
    'JOIN materiels m ON m.id = i.materiel_id JOIN types_materiel ty ON ty.id = m.type_id', 'm.id', 2);
  const postes = chercher("'poste' AS genre, p.id, p.nom, trim(COALESCE(p.fabricant, '') || ' ' || COALESCE(p.modele, '')) AS detail, NULL AS equipe_id",
    'JOIN postes p ON p.id = i.poste_id AND i.materiel_id IS NULL', 'p.id', 2);
  return {
    appareils: [...materiels, ...postes].sort((a, b) => b.n - a.n || (a.derniere < b.derniere ? 1 : -1)).slice(0, limite),
    lieux: chercher('l.id, l.nom', 'JOIN lieux l ON l.id = i.lieu_id', 'l.id', 3),
  };
}

export function interventionsParMois(mois, equipes) {
  const compter = (colonne, plus = '') => new Map(ouvrirDb()
    .prepare(
      `SELECT substr(i.${colonne}, 1, 7) AS m, COUNT(*) AS n FROM interventions i JOIN domaines d ON d.id = i.domaine_id
        WHERE i.${colonne} >= ? ${plus} AND ${parmi('d.equipe_id', equipes)} GROUP BY m`,
    )
    .all(`${mois[0]}-01`, ...equipes).map((r) => [r.m, r.n]));
  const pannes = compter('cree_le', "AND i.genre = 'panne'");
  const besoins = compter('cree_le', "AND i.genre = 'besoin'");
  const reglees = compter('traite_le', "AND i.statut = 'resolue'");
  return mois.map((m) => ({ mois: m, pannes: pannes.get(m) ?? 0, besoins: besoins.get(m) ?? 0, reglees: reglees.get(m) ?? 0 }));
}

// --- Entretien ---------------------------------------------------------------------------------------

export function entretienEnCours(equipes) {
  const jour = aujourdhui();
  const db = ouvrirDb();
  const retard = db
    .prepare(
      `SELECT COUNT(*) AS n, COALESCE(SUM(p.reglementaire), 0) AS reglementaires, MIN(x.prochaine) AS plus_ancienne
         FROM echeances x JOIN plans_entretien p ON p.id = x.plan_id AND p.actif = 1 JOIN materiels m ON m.id = x.materiel_id AND m.etat <> 'sorti'
         JOIN types_materiel ty ON ty.id = m.type_id WHERE x.prochaine < ? AND ${parmi('ty.equipe_id', equipes)}`,
    )
    .get(jour, ...equipes);
  const parc = db
    .prepare(
      `SELECT COUNT(*) AS n, COALESCE(SUM(m.etat = 'reparation'), 0) AS arret FROM materiels m JOIN types_materiel ty ON ty.id = m.type_id
        WHERE m.etat <> 'sorti' AND ${parmi('ty.equipe_id', equipes)}`,
    )
    .get(...equipes);
  const contrats = db
    .prepare(`SELECT COUNT(*) AS n, COALESCE(SUM(montant), 0) AS montant FROM contrats WHERE clos = 0 AND (fin IS NULL OR fin >= ?) AND ${parmi('equipe_id', equipes)}`)
    .get(jour, ...equipes);
  return {
    retard: { ...retard, jours: retard.plus_ancienne ? ecart(retard.plus_ancienne, jour) : null },
    aVenir: compterEcheances({ equipes, apres: jour, avant: ajouterPeriode(jour, 30, 'jour') }),
    parc, contrats,
  };
}

const part = (x) => (x.attendus ? x.aTemps / x.attendus : null);

/**
 * Entretiens tombés dans la période : faits à la date prévue, faits après, ou toujours dus. Un retard plus ancien compte
 * tant qu'il n'est pas rattrapé : sans cela, ne plus rien faire améliorerait le taux.
 * @param {{ depuis: string, equipes: number[] }} criteres
 */
export function tenueEntretiens({ depuis, equipes }) {
  const jour = aujourdhui();
  const db = ouvrirDb();
  const plans = new Map();
  const plan = (l) => {
    if (!plans.has(l.id)) plans.set(l.id, { libelle: l.libelle, type: l.type, reglementaire: Boolean(l.reglementaire), aTemps: 0, tard: 0, dus: 0 });
    return plans.get(l.id);
  };
  const COLONNES = 'p.id, p.libelle, p.reglementaire, ty.libelle AS type';
  for (const l of db
    .prepare(
      `SELECT ${COLONNES}, SUM(o.fait_le <= o.prevu_le) AS a_temps, COUNT(*) AS n FROM operations o JOIN plans_entretien p ON p.id = o.plan_id
         JOIN types_materiel ty ON ty.id = p.type_id WHERE o.prevu_le >= ? AND o.prevu_le <= ? AND ${parmi('ty.equipe_id', equipes)} GROUP BY p.id`,
    )
    .all(depuis, jour, ...equipes)) Object.assign(plan(l), { aTemps: l.a_temps, tard: l.n - l.a_temps });
  for (const l of db
    .prepare(
      `SELECT ${COLONNES}, COUNT(*) AS n FROM echeances x JOIN plans_entretien p ON p.id = x.plan_id AND p.actif = 1 JOIN materiels m ON m.id = x.materiel_id AND m.etat <> 'sorti'
         JOIN types_materiel ty ON ty.id = p.type_id WHERE x.prochaine < ? AND ${parmi('ty.equipe_id', equipes)} GROUP BY p.id`,
    )
    .all(jour, ...equipes)) plan(l).dus = l.n;
  const parPlan = [...plans.values()].map((p) => ({ ...p, attendus: p.aTemps + p.tard + p.dus })).map((p) => ({ ...p, taux: part(p) }))
    .sort((a, b) => (a.taux ?? 1) - (b.taux ?? 1) || b.attendus - a.attendus);
  const total = (l) => {
    const t = { attendus: 0, aTemps: 0, tard: 0, dus: 0 };
    for (const p of l) for (const c of Object.keys(t)) t[c] += p[c];
    return { ...t, taux: part(t) };
  };
  return { parPlan, global: total(parPlan), reglementaire: total(parPlan.filter((p) => p.reglementaire)) };
}

/** @param {{ depuis: string, equipes: number[] }} criteres */
export function activiteEntretien({ depuis, equipes }) {
  const db = ouvrirDb();
  const equipe = parmi('ty.equipe_id', equipes);
  const parType = new Map(db
    .prepare(`SELECT ty.id, ty.libelle, SUM(m.etat <> 'sorti') AS parc FROM types_materiel ty JOIN materiels m ON m.type_id = ty.id WHERE ${equipe} GROUP BY ty.id`)
    .all(...equipes).map((t) => [t.id, { libelle: t.libelle, parc: t.parc, entretiens: 0, reparations: 0, nonConformes: 0, minutes: 0, interventions: 0, pieces: 0 }]));
  for (const l of db
    .prepare(
      `SELECT m.type_id, SUM(o.nature IN ('entretien','controle')) AS entretiens, SUM(o.nature = 'reparation') AS reparations, SUM(o.resultat IS 'non_conforme') AS nonConformes,
              COALESCE(SUM(o.minutes), 0) AS minutes, COALESCE(SUM(o.cout), 0) AS interventions
         FROM operations o JOIN materiels m ON m.id = o.materiel_id JOIN types_materiel ty ON ty.id = m.type_id WHERE o.fait_le >= ? AND ${equipe} GROUP BY m.type_id`,
    )
    .all(depuis, ...equipes)) {
    const { type_id: id, ...chiffres } = l;
    Object.assign(parType.get(id), chiffres);
  }
  // Une pièce sortie sur une panne sans appareil désigné ne se range dans aucun type : elle compte au total seulement.
  let sansType = 0;
  for (const l of db
    .prepare(
      `SELECT m.type_id, SUM(-v.quantite * COALESCE(p.prix, 0)) AS valeur
         FROM piece_mouvements v JOIN pieces p ON p.id = v.piece_id LEFT JOIN interventions i ON i.id = v.intervention_id
         LEFT JOIN materiels m ON m.id = COALESCE(v.materiel_id, i.materiel_id)
        WHERE v.quantite < 0 AND (v.materiel_id IS NOT NULL OR v.intervention_id IS NOT NULL) AND v.cree_le >= ? AND ${parmi('p.equipe_id', equipes)} GROUP BY m.type_id`,
    )
    .all(depuis, ...equipes)) {
    if (parType.has(l.type_id)) parType.get(l.type_id).pieces += l.valeur;
    else sansType += l.valeur;
  }
  const lignes = [...parType.values()].map((t) => ({ ...t, cout: t.interventions + t.pieces }));
  const somme = (c) => lignes.reduce((n, t) => n + t[c], 0);
  return {
    parType: lignes.filter((t) => t.entretiens || t.reparations || t.cout).sort((a, b) => b.cout - a.cout || b.minutes - a.minutes || a.libelle.localeCompare(b.libelle, 'fr')),
    global: { entretiens: somme('entretiens'), reparations: somme('reparations'), nonConformes: somme('nonConformes'), minutes: somme('minutes'), cout: somme('cout') + sansType },
  };
}

export function entretienParMois(mois, equipes) {
  const lignes = new Map(ouvrirDb()
    .prepare(
      `SELECT substr(o.fait_le, 1, 7) AS m, SUM(o.nature IN ('entretien','controle')) AS entretiens, SUM(o.nature = 'reparation') AS reparations, COALESCE(SUM(o.cout), 0) AS cout
         FROM operations o JOIN materiels m ON m.id = o.materiel_id JOIN types_materiel ty ON ty.id = m.type_id WHERE o.fait_le >= ? AND ${parmi('ty.equipe_id', equipes)} GROUP BY m`,
    )
    .all(`${mois[0]}-01`, ...equipes).map((r) => [r.m, r]));
  return mois.map((m) => ({ mois: m, entretiens: lignes.get(m)?.entretiens ?? 0, reparations: lignes.get(m)?.reparations ?? 0, cout: lignes.get(m)?.cout ?? 0 }));
}
