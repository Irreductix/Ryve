// Indicateurs : délais des accès pour la DSI et l'auditeur, pannes et entretien pour les équipes techniques.

import { config } from '../config.js';
import { exigerAuth, exigerDroit, peut } from '../roles.js';
import { tracer } from '../audit.js';
import { fichierCsv } from '../csv.js';
import {
  depuisMois, synthese, delaisOuverture, delaisFermeture, enAttente, parApplication, volumesParMois,
} from '../indicateurs.js';
import {
  interventionsEnCours, bilanInterventions, pannesRepetees, interventionsParMois, entretienEnCours, tenueEntretiens, activiteEntretien, entretienParMois,
} from '../indicateurs-techniques.js';
import { equipesDe, listerEquipes, interventionsActives, voitPostes } from '../equipes.js';
import { equipesLues, equipementsActifs } from '../equipements.js';
import { GENES } from '../interventions.js';
import { echap, page, pageErreur, pluriel, dateFr } from '../ui.js';
import { nombre } from './outils.js';

const PERIODES = { 3: '3 derniers mois', 6: '6 derniers mois', 12: '12 derniers mois' };

const lirePeriode = (req) => (Object.hasOwn(PERIODES, String(req.query.periode)) ? Number(req.query.periode) : 6);

// Un délai se lit en jours, avec une décimale tant qu'elle a un sens.
export function jours(n) {
  if (n === null || n === undefined) return '-';
  if (n < 1) return "moins d'un jour";
  if (n < 10) return `${n.toFixed(1).replace('.', ',')} j`;
  return `${Math.round(n)} j`;
}

// Une panne se compte en heures : « moins d'un jour » n'apprendrait rien à l'équipe.
export function duree(n) {
  if (n === null || n === undefined) return '-';
  if (n * 1440 < 59.5) return `${Math.max(1, Math.round(n * 1440))} min`;
  return n < 1.5 ? `${Math.round(n * 24)} h` : jours(n);
}
const pourcent = (x) => (x === null ? '-' : `${Math.floor(x * 100)} %`);
const somme = (n) => `${Math.round(n).toLocaleString('fr-FR')} €`;
const heures = (minutes) => (minutes < 60 ? `${minutes} min` : `${Math.round(minutes / 60).toLocaleString('fr-FR')} h`);
const jauge = (x, basse = false) => `<span class="jauge${basse ? ' basse' : ''}" aria-hidden="true"><i style="width:${Math.round(100 * Math.min(1, x || 0))}%"></i></span>`;

const chiffre = (titre, valeur, detail, alerte = false) => `
  <div class="chiffre${alerte ? ' alerte' : ''}">
    <div class="t">${titre}</div><div class="v">${valeur}</div><div class="d">${detail}</div>
  </div>`;
// Une colonne : [titre, contenu, numérique].
const tableau = (legende, colonnes, lignes, vide = '') => (lignes.length
  ? `<table><caption>${legende}</caption><thead><tr>${colonnes.map(([t, , num]) => `<th scope="col"${num ? ' class="num"' : ''}>${t}</th>`).join('')}</tr></thead>
      <tbody>${lignes.map((l) => `<tr>${colonnes.map(([, f, num]) => `<td${num ? ' class="num"' : ''}>${f(l)}</td>`).join('')}</tr>`).join('')}</tbody></table>`
  : `<div class="vide">${vide}</div>`);
const bloc = (titre, corps, { pied = '', c = '' } = {}) => `<div class="bloc"><div class="bloc-tete"><h2>${titre}</h2>${c ? `<span class="c">${c}</span>` : ''}</div>${corps}
  ${pied ? `<div class="bloc-pied">${pied}</div>` : ''}</div>`;

const MOIS = ['janv.', 'févr.', 'mars', 'avr.', 'mai', 'juin', 'juil.', 'août', 'sept.', 'oct.', 'nov.', 'déc.'];
const libelleMois = (cle) => `${MOIS[Number(cle.slice(5, 7)) - 1]} ${cle.slice(0, 4)}`;

// Les trois familles pour qui contrôle ; l'équipe a la sienne dans sa propre rubrique.
/** @type {[string, string, () => boolean][]} */
const FAMILLES = [['/indicateurs', 'Accès', () => true], ['/indicateurs/pannes', 'Pannes et travaux', interventionsActives], ['/indicateurs/entretiens', 'Entretien', equipementsActifs]];
const familles = (req, ici) => {
  if (!peut(req.session.utilisateur.role, 'audit:lire')) return '';
  const visibles = FAMILLES.filter(([href, , actif]) => href === ici || actif());
  return visibles.length < 2 ? '' : `<div class="onglets">${visibles.map(([href, l]) => `<a href="${href}"${href === ici ? ' class="actif" aria-current="page"' : ''}>${l}</a>`).join('')}</div>`;
};
const choixPeriode = (req, chemin, periode, equipes = [], equipe = 0) => `<form method="get" action="${chemin}" class="filtres">
  <div><label for="periode">Période</label><select id="periode" name="periode">${Object.entries(PERIODES).map(([n, l]) => `<option value="${n}"${Number(n) === periode ? ' selected' : ''}>${l}</option>`).join('')}</select></div>
  ${equipes.length > 1 ? `<div><label for="equipe">Équipe</label><select id="equipe" name="equipe"><option value="">Toutes</option>${equipes.map((e) => `<option value="${e.id}"${e.id === equipe ? ' selected' : ''}>${echap(e.libelle)}</option>`).join('')}</select></div>` : ''}
  <button class="btn">Afficher</button></form>`;

// Chacun lit les chiffres de ses équipes ; l'administrateur et le contrôleur, ceux de toutes.
function perimetre(req, siennes) {
  const u = req.session.utilisateur;
  const ids = peut(u.role, 'audit:lire') ? listerEquipes().map((e) => e.id) : siennes(u);
  const equipes = listerEquipes().filter((e) => ids.includes(e.id));
  const equipe = equipes.some((e) => e.id === nombre(req.query.equipe)) ? nombre(req.query.equipe) : 0;
  return { equipes, equipe, ids: equipe ? [equipe] : ids };
}
const reserve = (siennes) => (req, res, next) => {
  res.locals.p = perimetre(req, siennes);
  if (!res.locals.p.ids.length) return res.status(403).send(pageErreur(req, 'Accès refusé', 'Ces chiffres sont ceux des équipes techniques.', '/'));
  next();
};
// Virgule décimale et point-virgule : ce qu'attend un tableur réglé en français.
const decimal = (n) => (n === null || n === undefined ? '' : n.toFixed(1).replace('.', ','));
function envoyerCsv(req, res, nom, periode, lignes) {
  tracer(req.session.utilisateur.login, 'indicateurs:exporter', { details: { quoi: nom, periode, depuis: depuisMois(periode) } });
  res.type('text/csv; charset=utf-8')
    .set('Content-Disposition', `attachment; filename="${nom}-${periode}-mois-${new Date().toISOString().slice(0, 10)}.csv"`)
    .send(fichierCsv(lignes));
}
const derniersMois = (n = 12, d = new Date()) => Array.from({ length: n }, (_, i) => new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth() - (n - 1 - i), 1)).toISOString().slice(0, 7));

function calculer(periode) {
  const depuis = depuisMois(periode);
  const ouverture = delaisOuverture({ depuis });
  const fermeture = delaisFermeture({ depuis });
  return {
    depuis,
    ouverture: { global: synthese(ouverture.map((d) => d.jours)), parApp: parApplication(ouverture) },
    fermeture: { global: synthese(fermeture.map((d) => d.jours)), parApp: parApplication(fermeture) },
  };
}

export function monter(app) {
  app.get('/indicateurs', exigerAuth, exigerDroit('audit:lire'), (req, res) => {
    const periode = lirePeriode(req);
    const r = calculer(periode);
    const attente = enAttente();
    const volumes = volumesParMois();

    const parApp = (r1, legende, vide) => tableau(legende, [
      ['Application', (a) => echap(a.libelle)], ['Accès', (a) => a.n, true], ['Médiane', (a) => jours(a.mediane), true],
      ['9 sur 10 en moins de', (a) => jours(a.p90), true], ['Le plus long', (a) => jours(a.max), true]], r1.parApp, vide);

    const seuil = config.relanceJours;
    const fermeturesEnRetard = (attente.fermetures.plusAncienne ?? 0) >= seuil;

    res.send(
      page(req, 'Indicateurs',
        `${familles(req, '/indicateurs')}${choixPeriode(req, '/indicateurs', periode)}

        <section aria-labelledby="t-maintenant">
          <h2 id="t-maintenant">En ce moment</h2>
          <div class="chiffres">
            ${chiffre('Demandes en attente', String(attente.ouvertures.n),
              attente.ouvertures.n ? `la plus ancienne depuis ${jours(attente.ouvertures.plusAncienne)}` : 'aucune')}
            ${chiffre('Accès à fermer, encore ouverts', String(attente.fermetures.n),
              attente.fermetures.n ? `signalé il y a ${jours(attente.fermetures.plusAncienne)}` : 'aucun',
              fermeturesEnRetard)}
            ${chiffre("Délai d'ouverture médian", jours(r.ouverture.global.mediane),
              `${pluriel(r.ouverture.global.n, 'accès ouvert')}, ${PERIODES[periode]}`)}
            ${chiffre('Délai de fermeture médian', jours(r.fermeture.global.mediane),
              `${pluriel(r.fermeture.global.n, 'fermeture')} après signalement`)}
          </div>
        </section>

        <div class="bloc">
          <div class="bloc-tete"><h2>Du dépôt de la demande à l'ouverture de l'accès</h2>
            <span class="c">${pluriel(r.ouverture.global.n, 'accès', '')}</span></div>
          ${parApp(r.ouverture, "Délai d'ouverture par application", 'Aucun accès ouvert sur la période.')}
        </div>

        <div class="bloc">
          <div class="bloc-tete"><h2>Du signalement d'un départ à la fermeture réelle</h2>
            <span class="c">${pluriel(r.fermeture.global.n, 'fermeture')}</span></div>
          ${parApp(r.fermeture, 'Délai de fermeture par application', 'Aucune fermeture après signalement sur la période.')}
          <div class="bloc-pied">Le délai qui intéresse un contrôle : tout ce temps, l'accès d'un agent parti
            restait ouvert. Il est lu dans le journal scellé, pas dans une colonne modifiable.</div>
        </div>

        <div class="bloc">
          <div class="bloc-tete"><h2>Volumes des douze derniers mois</h2></div>
          <table><caption>Volumes mensuels</caption>
            <thead><tr><th scope="col">Mois</th><th scope="col" class="num">Déposées</th>
              <th scope="col" class="num">Ouvertes</th><th scope="col" class="num">Refusées</th>
              <th scope="col" class="num">Fermées</th></tr></thead>
            <tbody>${volumes.map((v) => `<tr><td>${libelleMois(v.mois)}</td><td class="num">${v.deposees}</td>
              <td class="num">${v.ouvertes}</td><td class="num">${v.refusees}</td>
              <td class="num">${v.fermees}</td></tr>`).join('')}</tbody></table>
        </div>

        <p class="champ-aide">Médiane et « 9 sur 10 » plutôt que moyenne : une seule demande oubliée
          plusieurs mois suffit à fausser une moyenne, alors que ces deux chiffres disent ce qu'attend
          réellement un agent. Les comptes régularisés après un rapprochement ne comptent pas :
          ils n'ont jamais été demandés.</p>`,
        `<a class="btn" href="/indicateurs.csv?periode=${periode}">Exporter en CSV</a>`,
        { sous: `${PERIODES[periode]}, depuis le ${dateFr(r.depuis)}` }),
    );
  });

  app.get('/indicateurs.csv', exigerAuth, exigerDroit('audit:lire'), (req, res) => {
    const periode = lirePeriode(req);
    const r = calculer(periode);
    const ligne = (indicateur, a) => [indicateur, a.libelle, a.n, decimal(a.mediane), decimal(a.p90), decimal(a.max)];
    envoyerCsv(req, res, 'indicateurs', periode, [
      ['indicateur', 'application', 'acces', 'mediane_jours', 'neuf_sur_dix_jours', 'max_jours'],
      ...r.ouverture.parApp.map((a) => ligne('ouverture', a)),
      ...r.fermeture.parApp.map((a) => ligne('fermeture_apres_signalement', a)),
    ]);
  });

  // --- Pannes et travaux ---------------------------------------------------------------------------
  const PANNES = '/indicateurs/pannes';
  app.get(PANNES, exigerAuth, reserve(equipesDe), (req, res) => {
    const { equipes, equipe, ids } = res.locals.p;
    const periode = lirePeriode(req);
    const depuis = depuisMois(periode);
    const ici = interventionsEnCours(ids);
    const b = bilanInterventions({ depuis, equipes: ids });
    const r = pannesRepetees({ depuis, equipes: ids });
    const mois = interventionsParMois(derniersMois(), ids);
    const fort = Math.max(1, ...mois.map((m) => m.pannes));
    const u = req.session.utilisateur;
    const lues = equipesLues(u);
    const age = (x, sinon) => (x.n ? `la plus ancienne depuis ${duree(x.plusAncienne)}` : sinon);
    const lien = (a) => (a.genre === 'poste' ? (voitPostes(u) ? `/postes/${a.id}` : '') : lues.includes(a.equipe_id) ? `/equipements/${a.id}` : peut(u.role, 'materiel:lire') ? `/materiel/${a.id}` : '');
    const DELAIS = [
      ['Reçues', (l) => l.recues, true], ['Réglées', (l) => l.reglees, true], ['Prise en charge', (l) => duree(l.prise.mediane), true],
      ['Réglée en', (l) => duree(l.reglement.mediane), true], ['9 sur 10 en moins de', (l) => duree(l.reglement.p90), true], ['Rouvertes', (l) => l.rouvertes || '-', true]];
    res.send(page(req, 'Indicateurs des pannes et des travaux',
      `${familles(req, PANNES)}${choixPeriode(req, PANNES, periode, equipes, equipe)}
      <section aria-labelledby="t-maintenant"><h2 id="t-maintenant">En ce moment</h2><div class="chiffres">
        ${chiffre('Demandes en cours', ici.toutes.n, age(ici.toutes, 'aucune'))}
        ${chiffre("Sans personne dessus", ici.libres.n, age(ici.libres, 'tout est pris en charge'))}
        ${chiffre('Qui empêchent de travailler', ici.bloquantes.n, age(ici.bloquantes, 'aucune'), ici.bloquantes.n > 0)}
        ${chiffre('En attente', ici.attente.n, age(ici.attente, 'aucune'))}</div></section>
      <section aria-labelledby="t-periode"><h2 id="t-periode">${PERIODES[periode]}</h2><div class="chiffres">
        ${chiffre('Pannes réglées', b.pannes.reglees, `${b.pannes.recues} reçue${b.pannes.recues >= 2 ? 's' : ''}`)}
        ${chiffre('Prise en charge médiane', duree(b.pannes.prise.mediane), `9 sur 10 en moins de ${duree(b.pannes.prise.p90)}`)}
        ${chiffre('Délai médian de réparation', duree(b.pannes.reglement.mediane), `9 sur 10 en moins de ${duree(b.pannes.reglement.p90)}`)}
        ${chiffre('Besoins nouveaux satisfaits', b.besoins.reglees, b.besoins.reglees ? `délai médian ${duree(b.besoins.reglement.mediane)}` : `${b.besoins.recues} reçu${b.besoins.recues >= 2 ? 's' : ''}`)}</div></section>
      ${bloc('Selon la gravité', tableau('Délais des pannes selon la gravité', [['Dit par l’agent', (l) => GENES[l.gene]], ...DELAIS], b.parGene))}
      ${bloc('Selon le domaine', tableau('Délais des pannes par domaine', [['Domaine', (l) => echap(l.libelle)], ...DELAIS], b.parDomaine, 'Aucune panne sur la période.'))}
      ${bloc('Ce qui retombe en panne', tableau('Appareils et postes tombés en panne plusieurs fois', [
        ['Appareil', (a) => (lien(a) ? `<a href="${lien(a)}">${echap(a.nom)}</a>` : echap(a.nom))], ['Modèle', (a) => echap(a.detail)], ['Pannes', (a) => a.n, true]],
      r.appareils, 'Aucun appareil en panne plus d’une fois sur la période.'), { pied: 'Deux pannes ou plus : réparation incomplète, ou appareil à remplacer. Seules comptent les demandes où l’appareil est désigné.' })}
      ${r.lieux.length ? bloc('Les endroits qui reviennent', tableau('Lieux avec trois pannes ou plus', [['Lieu', (l) => echap(l.nom)], ['Pannes', (l) => l.n, true]], r.lieux)) : ''}
      ${bloc('Volumes des douze derniers mois', tableau('Volumes mensuels', [
        ['Mois', (m) => libelleMois(m.mois)], ['Pannes', (m) => m.pannes + jauge(m.pannes / fort), true], ['Besoins', (m) => m.besoins, true], ['Réglées', (m) => m.reglees, true]], mois))}
      <p class="champ-aide">Les délais courent de l'envoi de la demande, nuits et week-ends compris : c'est ce que l'agent a attendu. Une panne rouverte compte
        jusqu'à son dernier règlement. Les demandes classées sans suite ne comptent pas.</p>`,
      `<a class="btn" href="${PANNES}.csv?periode=${periode}${equipe ? `&amp;equipe=${equipe}` : ''}">Exporter en CSV</a>`,
      { sous: `${PERIODES[periode]}, depuis le ${dateFr(depuis)}` }));
  });
  app.get(`${PANNES}.csv`, exigerAuth, reserve(equipesDe), (req, res) => {
    const periode = lirePeriode(req);
    const b = bilanInterventions({ depuis: depuisMois(periode), equipes: res.locals.p.ids });
    const ligne = (genre, nom, l) => [genre, nom, l.recues, l.reglees, l.rouvertes, ...[l.prise.mediane, l.prise.p90, l.reglement.mediane, l.reglement.p90, l.reglement.max].map((x) => decimal(x === null ? null : x * 24))];
    envoyerCsv(req, res, 'indicateurs-pannes', periode, [
      ['regroupement', 'nom', 'recues', 'reglees', 'rouvertes', 'prise_en_charge_mediane_heures', 'prise_en_charge_neuf_sur_dix_heures', 'reglement_mediane_heures', 'reglement_neuf_sur_dix_heures', 'reglement_max_heures'],
      ligne('total', 'pannes', b.pannes), ligne('total', 'besoins', b.besoins),
      ...b.parGene.map((l) => ligne('gravite', GENES[l.gene], l)), ...b.parDomaine.map((l) => ligne('domaine', l.libelle, l)),
    ]);
  });

  // --- Entretien -------------------------------------------------------------------------------------
  const ENTRETIENS = '/indicateurs/entretiens';
  app.get(ENTRETIENS, exigerAuth, reserve(equipesLues), (req, res) => {
    const { equipes, equipe, ids } = res.locals.p;
    const periode = lirePeriode(req);
    const depuis = depuisMois(periode);
    const ici = entretienEnCours(ids);
    const t = tenueEntretiens({ depuis, equipes: ids });
    const a = activiteEntretien({ depuis, equipes: ids });
    const taux = (x) => (x.attendus ? `${x.aTemps} sur ${x.attendus}` : 'aucun attendu');
    res.send(page(req, 'Indicateurs de l’entretien',
      `${familles(req, ENTRETIENS)}${choixPeriode(req, ENTRETIENS, periode, equipes, equipe)}
      <section aria-labelledby="t-maintenant"><h2 id="t-maintenant">En ce moment</h2><div class="chiffres">
        ${chiffre('Entretiens en retard', ici.retard.n, ici.retard.n ? `dont ${ici.retard.reglementaires} obligatoire${ici.retard.reglementaires >= 2 ? 's' : ''}, le plus ancien de ${jours(ici.retard.jours)}` : 'aucun', ici.retard.reglementaires > 0)}
        ${chiffre('À faire sous 30 jours', ici.aVenir, 'à prévoir avec les services')}
        ${chiffre("Appareils à l'arrêt", ici.parc.arret, `sur ${ici.parc.n} entretenu${ici.parc.n >= 2 ? 's' : ''}`)}
        ${chiffre('Contrats en cours', ici.contrats.n, `${somme(ici.contrats.montant)} par an`)}</div></section>
      <section aria-labelledby="t-periode"><h2 id="t-periode">${PERIODES[periode]}</h2><div class="chiffres">
        ${chiffre("Faits à la date prévue", pourcent(t.global.taux), taux(t.global))}
        ${chiffre('Obligatoires à la date prévue', pourcent(t.reglementaire.taux), taux(t.reglementaire), t.reglementaire.taux !== null && t.reglementaire.taux < 1)}
        ${chiffre('Entretiens et réparations', a.global.entretiens + a.global.reparations, `dont ${pluriel(a.global.reparations, 'réparation')}, ${heures(a.global.minutes)} saisies`)}
        ${chiffre('Dépensé hors contrats', somme(a.global.cout), 'interventions et pièces sorties')}</div></section>
      ${bloc('Les entretiens attendus', tableau('Entretiens attendus sur la période', [
        ['Entretien', (p) => `${echap(p.libelle)}<div class="champ-aide" style="margin:0">${echap(p.type)}${p.reglementaire ? ', obligatoire' : ''}</div>`],
        ['Attendus', (p) => p.attendus, true], ['À temps', (p) => p.aTemps, true], ['Après la date', (p) => p.tard, true], ['Toujours dus', (p) => p.dus, true],
        ['Taux', (p) => pourcent(p.taux) + jauge(p.taux, p.reglementaire && p.taux < 1), true]], t.parPlan, 'Aucun entretien attendu sur la période.'),
      { pied: 'Un entretien en retard reste compté tant qu’il n’est pas fait, même s’il était attendu avant la période.' })}
      ${bloc('Ce que coûte chaque type d’équipement', tableau('Activité et coût par type', [
        ['Type', (x) => echap(x.libelle)], ['Au parc', (x) => x.parc, true], ['Entretiens', (x) => x.entretiens, true], ['Réparations', (x) => x.reparations, true],
        ['Non conformes', (x) => x.nonConformes || '-', true], ['Temps', (x) => (x.minutes ? heures(x.minutes) : '-'), true], ['Interventions', (x) => somme(x.interventions), true], ['Pièces', (x) => somme(x.pieces), true]],
      a.parType, 'Rien au registre sur la période.'), { pied: 'Le montant annuel des contrats n’est pas réparti par type. Le temps et le coût valent ce qui a été saisi.' })}
      ${bloc('Volumes des douze derniers mois', tableau('Volumes mensuels', [
        ['Mois', (m) => libelleMois(m.mois)], ['Entretiens', (m) => m.entretiens, true], ['Réparations', (m) => m.reparations, true], ['Coût des interventions', (m) => somme(m.cout), true]], entretienParMois(derniersMois(), ids)))}`,
      `<a class="btn" href="${ENTRETIENS}.csv?periode=${periode}${equipe ? `&amp;equipe=${equipe}` : ''}">Exporter en CSV</a>`,
      { sous: `${PERIODES[periode]}, depuis le ${dateFr(depuis)}` }));
  });
  app.get(`${ENTRETIENS}.csv`, exigerAuth, reserve(equipesLues), (req, res) => {
    const periode = lirePeriode(req);
    const criteres = { depuis: depuisMois(periode), equipes: res.locals.p.ids };
    const t = tenueEntretiens(criteres);
    envoyerCsv(req, res, 'indicateurs-entretien', periode, [
      ['tableau', 'nom', 'type', 'obligatoire', 'attendus', 'a_temps', 'apres_la_date', 'toujours_dus', 'au_parc', 'entretiens', 'reparations', 'non_conformes', 'minutes', 'cout_interventions', 'cout_pieces'],
      ...t.parPlan.map((p) => ['entretien attendu', p.libelle, p.type, p.reglementaire ? 'oui' : 'non', p.attendus, p.aTemps, p.tard, p.dus, '', '', '', '', '', '', '']),
      ...activiteEntretien(criteres).parType.map((x) => ['activite', '', x.libelle, '', '', '', '', '', x.parc, x.entretiens, x.reparations, x.nonConformes, x.minutes, x.interventions.toFixed(2).replace('.', ','), x.pieces.toFixed(2).replace('.', ',')]),
    ]);
  });
}
