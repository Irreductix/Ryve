// Matériel à récupérer : signalé par un départ, ou prêt arrivé à échéance.

import { ouvrirDb } from './db.js';
import { tracer } from './audit.js';

const aujourdhui = () => new Date().toISOString().slice(0, 10);

const SELECTION = `
  SELECT t.*, m.inventaire, m.modele, m.numero_serie, ty.libelle AS type_libelle,
         ag.matricule, ag.nom, ag.prenom, u.code AS uf_code, u.libelle AS uf_libelle
    FROM attributions t
    JOIN materiels m ON m.id = t.materiel_id
    JOIN types_materiel ty ON ty.id = m.type_id
    LEFT JOIN agents ag ON ag.id = t.agent_id
    LEFT JOIN ufs u ON u.id = t.uf_id`;

export function demanderRetours(acteur, agentId, { motif = '' } = {}) {
  const db = ouvrirDb();
  const detenus = db.prepare('SELECT id, materiel_id FROM attributions WHERE agent_id = ? AND au IS NULL AND retour_demande_le IS NULL').all(Number(agentId));
  const demander = db.prepare('UPDATE attributions SET retour_demande_le = ?, retour_motif = ? WHERE id = ?');
  for (const a of detenus) {
    demander.run(aujourdhui(), String(motif).slice(0, 300), a.id);
    tracer(acteur, 'materiel:retour-demander', { entite: 'materiel', entiteId: a.materiel_id, details: { motif } });
  }
  return detenus.length;
}

export function retoursAttendus({ jour = aujourdhui() } = {}) {
  return ouvrirDb()
    .prepare(
      `${SELECTION} WHERE t.au IS NULL AND (t.retour_demande_le IS NOT NULL OR t.date_fin < ?)
        ORDER BY COALESCE(t.retour_demande_le, t.date_fin), t.id`,
    )
    .all(jour);
}

export function retourParId(attributionId) {
  return retoursAttendus().find((r) => r.id === Number(attributionId)) ?? null;
}
