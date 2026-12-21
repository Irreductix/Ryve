// Le point de la semaine, par équipe : entretiens, contrats et pièces. Un seul courriel, et aucun quand tout va bien.

import { config } from './config.js';
import { listerEquipes } from './equipes.js';
import { equipementsActifs } from './equipements.js';
import { getParametre, setParametre } from './parametres.js';
import { listerEcheances, compterEcheances, ajouterPeriode } from './preventif.js';
import { contratsADecider, etatContrat, listerPieces } from './contrats.js';
import { aujourdhui } from './registre.js';
import { notifier } from './mailer.js';

const dateFr = (iso) => String(iso ?? '').split('-').reverse().join('/');
const lundi = (jour) => {
  const n = new Date(`${jour}T00:00:00Z`).getUTCDay();
  return ajouterPeriode(jour, -((n + 6) % 7), 'jour');
};

export function pointEquipe(equipeId, jour = aujourdhui()) {
  const equipes = [equipeId];
  const mois = ajouterPeriode(jour, 31, 'jour');
  const retards = compterEcheances({ equipes, avant: jour });
  const venir = compterEcheances({ equipes, apres: jour, avant: mois });
  const contrats = contratsADecider(equipes);
  const pieces = listerPieces(equipes, { manquantes: true }).filter((p) => p.seuil > 0);
  const blocs = [
    retards && `En retard : ${retards}\n${listerEcheances({ equipes, avant: jour, limite: 15 }).map((e) => `- ${e.inventaire}, ${e.type_libelle} : ${e.plan}, prévu le ${dateFr(e.prochaine)}${e.reglementaire ? ' (réglementaire)' : ''}`).join('\n')}${retards > 15 ? '\n- et la suite dans Ryve' : ''}`,
    venir && `Dans le mois : ${venir}`,
    contrats.length && `Contrats à décider :\n${contrats.map((c) => `- ${c.libelle}, ${c.prestataire}, ${etatContrat(c, jour).cle === 'fini' ? 'terminé' : 'se termine'} le ${dateFr(c.fin)}`).join('\n')}`,
    pieces.length && `Pièces à commander :\n${pieces.map((p) => `- ${p.libelle} (${p.reference}) : il en reste ${p.quantite}`).join('\n')}`,
  ].filter(Boolean);
  return { retards, venir, contrats: contrats.length, pieces: pieces.length, texte: blocs.join('\n\n') };
}

export async function rappelerEquipes(jour = aujourdhui()) {
  if (!equipementsActifs()) return 0;
  const semaine = lundi(jour);
  if (getParametre('equipements:dernier_rappel') === semaine) return 0;
  let envoyes = 0;
  for (const e of listerEquipes().filter((x) => x.courriel)) {
    const p = pointEquipe(e.id, jour);
    if (!p.retards && !p.contrats && !p.pieces && !p.venir) continue;
    await notifier({ to: e.courriel, sujet: `Équipements, le point de la semaine${p.retards ? ` : ${p.retards} en retard` : ''}`, texte: `${p.texte}${config.urlPublique ? `\n\n${config.urlPublique}/entretiens` : ''}` });
    envoyes += 1;
  }
  setParametre('système', 'equipements:dernier_rappel', semaine);
  return envoyes;
}
