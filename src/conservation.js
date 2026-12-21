// Durées de conservation (RGPD) : au-delà, l'identité des agents partis est effacée et leurs pièces supprimées.
// Le journal d'audit n'est pas touché : il est la preuve elle-même, voir docs/RGPD.md.

import fs from 'node:fs';

import { config } from './config.js';
import { ouvrirDb, transaction } from './db.js';
import { tracer } from './audit.js';
import { cheminPreuve } from './preuves.js';

const REGISTRE_ANNEES = 5;

const limite = (annees, maintenant = new Date()) => {
  const d = new Date(maintenant);
  d.setUTCFullYear(d.getUTCFullYear() - annees);
  return d.toISOString().slice(0, 10);
};

// Agents dont tous les accès sont clos et tout le matériel rendu depuis plus de `annees` ans.
export function agentsAPurger({ annees = config.conservationAnnees, maintenant = new Date() } = {}) {
  return ouvrirDb()
    .prepare(
      `WITH suivi AS (
         SELECT agent_id, statut IN ('demandee', 'validee', 'executee') AS ouvert, COALESCE(date_revocation, date_refus, date_demande) AS le FROM habilitations
         UNION ALL SELECT agent_id, au IS NULL, COALESCE(au, du) FROM attributions WHERE agent_id IS NOT NULL
         UNION ALL SELECT agent_id, statut = 'demandee', COALESCE(traite_le, date_demande) FROM demandes_materiel
         UNION ALL SELECT agent_id, statut IN ('ouverte', 'attente'), COALESCE(traite_le, cree_le) FROM interventions)
       SELECT ag.id, ag.matricule, MAX(s.le) AS clos_le
         FROM agents ag JOIN suivi s ON s.agent_id = ag.id
        WHERE ag.nom <> 'Anonymisé'
        GROUP BY ag.id
       HAVING SUM(s.ouvert) = 0 AND MAX(s.le) < ?`,
    )
    .all(limite(annees, maintenant));
}

export function purger(acteur, { annees = config.conservationAnnees, simuler = false, maintenant = new Date() } = {}) {
  const db = ouvrirDb();
  const agents = agentsAPurger({ annees, maintenant });
  const pieces = agents.length
    ? db.prepare(
      `SELECT p.* FROM preuves p JOIN habilitations h ON h.id = p.habilitation_id
        WHERE p.purgee_le IS NULL AND h.agent_id IN (${agents.map(() => '?').join(',')})`,
    ).all(...agents.map((a) => a.id))
    : [];
  const comptes = db.prepare('SELECT COUNT(*) n FROM comptes_annuaire WHERE vu_le < ?').get(limite(annees, maintenant)).n;
  // Une intervention close garde sa date, son lieu et son domaine ; ce qui touche à la personne s'efface, même si elle est toujours là.
  const interventions = db
    .prepare("SELECT id FROM interventions WHERE statut IN ('resolue', 'annulee') AND traite_le < ? AND description <> ''").all(limite(annees, maintenant)).map((i) => i.id);
  // Le registre d'un équipement se garde pendant toute sa vie, puis au moins cinq ans : après, seuls les noms s'effacent.
  const registre = db
    .prepare("SELECT o.id FROM operations o JOIN materiels m ON m.id = o.materiel_id WHERE m.etat = 'sorti' AND m.sorti_le < ? AND o.saisi_par <> ''").all(limite(Math.max(annees, REGISTRE_ANNEES), maintenant)).map((o) => o.id);
  const bilan = { annees, agents: agents.length, pieces: pieces.length, comptesAnnuaire: comptes, interventions: interventions.length, registre: registre.length };
  if (simuler || (!agents.length && !comptes && !interventions.length && !registre.length)) return { ...bilan, simule: simuler };

  transaction(() => {
    const anonymiser = db.prepare("UPDATE agents SET nom = 'Anonymisé', prenom = '', email = NULL, matricule = 'ANONYME-' || id, actif = 0 WHERE id = ?");
    for (const a of agents) anonymiser.run(a.id);
    db.prepare(`UPDATE habilitations SET commentaire = NULL, uf_libre = NULL WHERE agent_id IN (${agents.map(() => '?').join(',') || 'NULL'})`).run(...agents.map((a) => a.id));
    const effacer = db.prepare('UPDATE demandes_materiel SET commentaire = NULL, demandeur = NULL WHERE agent_id = ?');
    for (const a of agents) effacer.run(a.id);
    const alleger = db.prepare("UPDATE interventions SET description = '', telephone = NULL, sur_place = NULL, ip = NULL, poste_nom = NULL, reponse = NULL WHERE id = ?");
    const oublier = db.prepare('DELETE FROM intervention_notes WHERE intervention_id = ?');
    for (const id of interventions) {
      alleger.run(id);
      oublier.run(id);
    }
    const taire = db.prepare("UPDATE operations SET intervenant = 'Anonymisé', saisi_par = '' WHERE id = ?");
    for (const id of registre) taire.run(id);
    const marquer = db.prepare("UPDATE preuves SET purgee_le = datetime('now') WHERE id = ?");
    for (const p of pieces) marquer.run(p.id);
    db.prepare('DELETE FROM comptes_annuaire WHERE vu_le < ?').run(limite(annees, maintenant));
    db.prepare("DELETE FROM departs_detectes WHERE statut <> 'a_confirmer' AND traite_le < ?").run(limite(annees, maintenant));
    tracer(acteur, 'conservation:purger', { details: bilan });
  });
  // Les fichiers après la base : une purge interrompue laisse au pire un fichier orphelin, jamais une pièce manquante.
  for (const p of pieces) fs.rmSync(cheminPreuve(p), { force: true });
  return bilan;
}
