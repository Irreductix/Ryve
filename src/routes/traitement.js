// Boîte de traitement : la file à gauche, le dossier à droite. Accès, matériel, retours et interventions dans une même file.

import { config } from '../config.js';
import { exigerAuth, peut, referentGereApplication } from '../roles.js';
import {
  habilitationParId, habilitationsDeAgent, listerHabilitations, libelleUfs, compterHabilitations, PROFIL_A_PRECISER,
} from '../habilitations.js';
import { traitantsPossibles, nomsActeurs } from '../administration.js';
import { verifierIntegrite, EXTENSIONS_ACCEPTEES } from '../preuves.js';
import { materielActif, listerDemandesMateriel, demandeMaterielParId, objetDemande, materielsDeAgent, nomMateriel, nomDetenteur } from '../materiel.js';
import { retoursAttendus } from '../retours.js';
import { equipesDe } from '../equipes.js';
import { listerInterventions, interventionParId, titreIntervention } from '../interventions.js';
import {
  echap, ICONES, page, pageErreur, tag, item, bandeauAlerte, pluriel, depuis, quand, joursDepuis, dateFr,
} from '../ui.js';
import { nombre, perimetreRevue } from './outils.js';
import { formulaireProfil, blocAccord } from './habilitation.js';
import { decisionMateriel, detailsDemande, historiqueReplie } from './materiel.js';
import { dossierIntervention, puceGene } from './interventions.js';

const nomComplet = (x) => `${x.nom ?? ''} ${x.prenom ?? ''}`.trim();

// Chaque ligne de la file, quel que soit son objet, prend la même forme.
const ligneAcces = (h) => {
  const fermeture = Boolean(h.retrait_demande_le);
  return {
    cle: `acces-${h.id}`, lien: `/traiter/${h.id}`, qui: nomComplet(h), mat: h.matricule, objet: `${h.app_libelle}, ${h.role}`,
    le: fermeture ? h.retrait_demande_le.slice(0, 10) : h.date_demande, assigne: h.assigne_a, relances: h.relances,
    etat: `${fermeture ? '<span class="puce p-fermeture">fermeture demandée</span>' : h.accord_cadre === 'attente' ? '<span class="puce p-attente">accord du cadre attendu</span>' : tag(h.statut)}
      ${h.nb_preuves === 0 && h.statut === 'validee' ? '<span class="puce p-attente">sans pièce</span>' : ''}`,
  };
};
const ligneMateriel = (d) => ({
  cle: `materiel-${d.id}`, lien: `/traiter/materiel/${d.id}`, qui: nomComplet(d), mat: d.matricule, objet: objetDemande(d),
  le: d.date_demande, assigne: d.assigne_a, relances: 0,
  etat: `<span class="puce ${['perte', 'vol'].includes(d.raison) ? 'p-anomalie' : 'p-attente'}">${d.raison ? 'à remplacer ou réparer' : 'matériel demandé'}</span>`,
});
const ligneRetour = (t) => ({
  cle: `retour-${t.id}`, lien: `/traiter/retour/${t.id}`, qui: nomDetenteur(t), mat: t.matricule, objet: `${nomMateriel(t)}, ${t.inventaire}`,
  le: (t.retour_demande_le ?? t.date_fin).slice(0, 10), assigne: null, relances: 0,
  etat: `<span class="puce p-fermeture">${t.retour_demande_le ? 'à récupérer' : 'prêt terminé'}</span>`,
});

const ligneIntervention = (i) => ({
  cle: `intervention-${i.id}`, lien: `/traiter/intervention/${i.id}`, qui: titreIntervention(i), mat: '', objet: `${i.domaine}, ${i.lieu}`,
  le: i.cree_le.slice(0, 10), age: quand(i.cree_le), assigne: i.assigne_a, relances: 0, gene: i.gene,
  etat: `<span class="puce ${i.genre === 'panne' ? 'p-attente' : 'p-neutre'}">${i.genre === 'panne' ? 'panne' : 'besoin'}</span> ${puceGene(i)}`,
});

function dossierAcces(u, courant, nomDe) {
  const h = habilitationParId(courant.id) ?? courant;
  const benef = nomComplet(h);
  const retour = `/traiter/${h.id}`;
  const peutAgir = (droit) => peut(u.role, droit) && referentGereApplication(u, h.application_id);
  const bouton = (action, label, droit, classe = 'btn') => peutAgir(droit)
    ? `<form method="post" action="/habilitations/${h.id}/${action}"><input type="hidden" name="retour" value="/traiter">
         <button class="${classe}">${label}</button></form>` : '';
  const formMotif = (action, label, droit, placeholder) => (peutAgir(droit)
    ? `<form method="post" action="/habilitations/${h.id}/${action}" class="ligne-motif">
         <input type="hidden" name="retour" value="/traiter">
         <input type="text" name="motif" required maxlength="300" placeholder="${placeholder}" aria-label="${label}, motif obligatoire">
         <button class="btn">${label}</button></form>` : '');

  const fermeture = Boolean(h.retrait_demande_le);
  const gere = peutAgir('habilitation:valider');
  const aPreciser = h.role === PROFIL_A_PRECISER;
  const app = echap(h.app_libelle);
  let decision;
  if (fermeture) {
    decision = `<section class="decision" aria-labelledby="decider"><h2 id="decider">Fermeture demandée</h2>
      <p>Par ${echap(h.retrait_demande_par ?? '-')}, le ${echap(dateFr(h.retrait_demande_le))}. Motif : ${echap(h.retrait_motif ?? '')}</p>
      ${peutAgir('habilitation:revoquer')
        ? `<p>Fermez le compte dans ${app}, puis confirmez ici.</p><div class="gestes">${bouton('revoquer', "Fermer l'accès", 'habilitation:revoquer', 'btn btn-primary')}</div>
           <details><summary>Refuser la fermeture</summary>${formMotif('retrait/refuser', 'Refuser la fermeture', 'habilitation:revoquer', 'Motif du refus')}</details>`
        : `<p>Seul un référent de ${app} peut fermer cet accès.</p>`}</section>`;
  } else if (h.accord_cadre === 'attente' && h.statut === 'demandee') {
    decision = blocAccord(h, retour, { peutSaisir: gere, nomDe });
  } else if (aPreciser && gere) {
    decision = formulaireProfil(h, retour);
  } else {
    const validee = h.statut === 'validee';
    decision = `<section class="decision" aria-labelledby="decider">
      <h2 id="decider">${validee ? `Ouvrir l'accès dans ${app}` : 'Valider cette demande ?'}</h2>
      ${validee ? `<p>Créez le compte dans l'application avec le profil ${echap(h.role)}, puis confirmez ici.</p>` : `<p>Profil demandé : ${echap(h.role)}.</p>`}
      ${gere
        ? `<div class="gestes">${validee ? '' : bouton('valider', 'Valider', 'habilitation:valider', 'btn btn-primary')}
             ${bouton('executer', "Marquer l'accès ouvert", 'habilitation:executer', validee ? 'btn btn-primary' : 'btn')}</div>
           <details><summary>Refuser la demande</summary><div>${formMotif('refuser', 'Refuser', 'habilitation:valider', 'Motif communiqué au demandeur')}</div></details>`
        : `<p>Seul un référent de ${app} peut agir.</p>`}</section>
      ${gere ? formulaireProfil(h, retour) : ''}`;
  }

  // Qui tient la demande. Le référent se l'attribue, ou la passe à un pair.
  const traitants = gere ? traitantsPossibles(h.application_id) : [];
  const assignation = traitants.length
    ? `<form method="post" action="/habilitations/${h.id}/assigner" class="assignation">
         <input type="hidden" name="retour" value="${retour}">
         <label class="sr" for="assig">Prise en charge</label>
         <select id="assig" name="login">
           <option value="">Personne</option>
           ${traitants.map((t) => `<option value="${echap(t.login)}"${h.assigne_a === t.login ? ' selected' : ''}>${echap(t.login === u.login ? `${t.nom} (moi)` : t.nom)}</option>`).join('')}
         </select>
         <button class="btn btn-petit">${h.assigne_a ? 'Changer' : 'Prendre en charge'}</button></form>`
    : '';

  const autres = habilitationsDeAgent(h.agent_id).filter((x) => x.id !== h.id).slice(0, 8)
    .map((x) => `<div class="piece"><div><div class="f"><a href="/habilitations/${x.id}">${echap(x.app_libelle)}</a></div><div class="m">${echap(x.role)}</div></div>
      <div class="d">${tag(x.statut)}<span class="m">${echap(dateFr(x.date_realisation ?? x.date_demande))}</span></div></div>`).join('');

  const pieces = h.preuves.map((p) => `<div class="piece"><span class="ic">${ICONES.routage}</span>
      <div><div class="f">${echap(p.nom_origine)}</div><div class="m">Jointe le ${echap(dateFr(p.cree_le))} par ${echap(nomDe(p.ajoutee_par))}</div></div>
      <div class="d">${verifierIntegrite(p).intacte ? '<span class="tag t-executee" title="Le fichier est identique à celui qui a été joint">vérifiée</span>' : '<span class="tag t-revoquee">modifiée depuis le dépôt</span>'}
        <a class="btn btn-petit" href="/preuves/${p.id}">Télécharger<span class="sr"> ${echap(p.nom_origine)}</span></a></div></div>`).join('');

  return {
    titre: `${benef}, ${h.app_libelle}`,
    sous: `Demande n° ${h.id} déposée ${echap(depuis(h.date_demande))} par ${echap(h.demandeur ?? '-')} ${tag(h.statut)}`,
    actions: `<a class="btn btn-petit" href="/habilitations/${h.id}">Fiche complète</a>`,
    corps: `${assignation ? `<div class="prise">${assignation}</div>` : ''}
      ${decision}
      ${h.preuves.length === 0 ? bandeauAlerte("Aucune pièce n'est jointe. Une habilitation sans preuve écrite ne sera pas opposable à un auditeur.") : ''}
      <div class="bloc"><div class="bloc-tete"><h2>Pièces justificatives</h2><span class="c">${h.preuves.length}</span></div>
        ${pieces}
        ${peut(u.role, 'preuve:ajouter')
          ? `<form method="post" action="/habilitations/${h.id}/preuves" enctype="multipart/form-data" style="padding:16px 20px">
               <input type="hidden" name="retour" value="${retour}">
               <label for="piece-boite">Joindre le mail de demande, la validation du cadre ou une capture
                 <span class="opt">(${EXTENSIONS_ACCEPTEES.join(', ')}, ${Math.round(config.tailleMaxPreuve / 1048576)} Mo maximum)</span></label>
               <input id="piece-boite" type="file" name="preuve" required accept="${EXTENSIONS_ACCEPTEES.join(',')}">
               <div class="actions"><button class="btn" type="submit">${ICONES.televerser}Joindre</button></div></form>` : ''}</div>
      <div class="bloc"><div class="bloc-tete"><h2>La demande</h2></div>
        <div class="paires">
          ${item('Bénéficiaire', echap(benef))}
          ${item('Matricule', `<span class="mono">${echap(h.matricule)}</span>`)}
          ${item('Profil demandé', echap(h.role))}
          ${item('Unité fonctionnelle', echap(libelleUfs(h) || '-'))}
          ${item('Site', echap(h.site_nom ?? '-'))}
          ${item('Demandeur', `${echap(h.demandeur ?? '-')}${h.pour_autrui ? '' : ' (pour lui-même)'}`)}
          ${item('Demandée le', echap(dateFr(h.date_demande) || '-'))}
          ${item('Validée le', echap(dateFr(h.date_validation) || '-'))}
          ${h.date_fin ? item("Temporaire, jusqu'au", echap(dateFr(h.date_fin))) : ''}
        </div>
        ${h.commentaire ? `<div class="bloc-pied" style="white-space:pre-wrap">${echap(h.commentaire)}</div>` : ''}</div>
      ${autres ? `<div class="bloc"><div class="bloc-tete"><h2>Autres accès de l'agent</h2>
          <span class="d"><a href="/recherche?q=${encodeURIComponent(h.matricule)}">Tout voir</a></span></div>${autres}</div>` : ''}
      ${historiqueReplie('habilitation', h.id, nomDe)}`,
  };
}

function dossierMateriel(u, courant, nomDe) {
  const d = demandeMaterielParId(courant.id) ?? courant;
  const retour = `/traiter/materiel/${d.id}`;
  const amoi = d.assigne_a === u.login;
  const tenus = materielsDeAgent(d.matricule).filter((m) => m.id !== d.materiel_id);
  return {
    titre: `${nomComplet(d)}, ${objetDemande(d)}`,
    sous: `Demande de matériel n° ${d.id} déposée ${echap(depuis(d.date_demande))} par ${echap(nomDe(d.cree_par))}`,
    actions: '',
    corps: `<div class="prise">${d.assigne_a && !amoi ? `<span>Prise en charge par ${echap(nomDe(d.assigne_a))}</span>` : ''}
        <form method="post" action="/materiel/demandes/${d.id}/${amoi ? 'rendre' : 'prendre'}"><input type="hidden" name="retour" value="${retour}">
          <button class="btn btn-petit">${amoi ? 'Rendre à la file' : 'Je m\'en occupe'}</button></form></div>
      ${decisionMateriel(d, '/traiter')}
      ${detailsDemande(d, nomDe)}
      ${tenus.length ? `<div class="bloc"><div class="bloc-tete"><h2>Ce que l'agent détient déjà</h2></div>${tenus.map((m) => `<div class="piece">
          <div><div class="f"><a href="/materiel/${m.id}">${echap(nomMateriel(m))}</a></div><div class="m mono">${echap(m.inventaire)}</div></div>
          <div class="d"><span class="m">depuis le ${echap(dateFr(m.du))}</span></div></div>`).join('')}</div>` : ''}
      ${historiqueReplie('demande_materiel', d.id, nomDe)}`,
  };
}

function dossierRetour(t, nomDe) {
  const geste = (etat, libelle, classe, motif) => `<form method="post" action="/materiel/${t.materiel_id}/etat" class="ligne-motif">
      <input type="hidden" name="retour" value="/traiter"><input type="hidden" name="etat" value="${etat}">
      ${motif ? `<input name="motif" required maxlength="300" placeholder="${motif}" aria-label="${libelle}, motif">` : ''}
      <button class="${classe}">${libelle}</button></form>`;
  return {
    titre: `${nomDetenteur(t)}, ${nomMateriel(t)}`,
    sous: `<span class="mono">${echap(t.inventaire)}</span>, remis le ${echap(dateFr(t.du))}`,
    actions: `<a class="btn btn-petit" href="/materiel/${t.materiel_id}">Fiche du matériel</a>`,
    corps: `<section class="decision" aria-labelledby="decider"><h2 id="decider">Récupérer ce matériel</h2>
        <p>${t.retour_demande_le ? `Retour demandé le ${echap(dateFr(t.retour_demande_le))}. Motif : ${echap(t.retour_motif ?? '')}` : `Le prêt se terminait le ${echap(dateFr(t.date_fin))}.`}</p>
        <div class="gestes">${geste('stock', 'Rendu, remettre en stock', 'btn btn-primary')}${geste('reparation', 'Rendu, à réparer', 'btn')}</div>
        <details><summary>Il ne reviendra pas</summary>${geste('sorti', 'Sortir du parc', 'btn btn-danger', 'ex. perdu, non restitué')}</details></section>
      ${historiqueReplie('materiel', t.materiel_id, nomDe)}`,
  };
}

export function monter(app) {
  // Tout reste rendu côté serveur : chaque dossier de la file a sa propre adresse.
  app.get(['/traiter', '/traiter/:id', '/traiter/:genre/:id'], exigerAuth, (req, res, next) => {
    const u = req.session.utilisateur;
    const voitAcces = peut(u.role, 'habilitation:suivre');
    const voitMateriel = peut(u.role, 'materiel:gerer') && materielActif();
    const equipes = equipesDe(u);
    if (!voitAcces && !peut(u.role, 'materiel:gerer') && !equipes.length) {
      return res.status(403).send(pageErreur(req, 'Accès refusé', 'Votre rôle ne permet pas cette action.'));
    }
    const genre = String(req.params.genre ?? 'acces');
    if (!['acces', 'materiel', 'retour', 'intervention'].includes(genre)) return next();
    const vues = ['moi', 'libres', ...(voitMateriel && (voitAcces || equipes.length) ? ['materiel'] : []), ...(equipes.length ? ['attente'] : []), ...(equipes.length && (voitAcces || voitMateriel) ? ['interventions'] : [])];
    const vue = vues.includes(String(req.query.f)) ? String(req.query.f) : '';
    // Un référent restreint ne voit que la file de ses applications.
    const perimetre = perimetreRevue(u);
    const filtre = vue === 'moi' ? { assigneA: u.login } : {};
    const acces = voitAcces && !['materiel', 'interventions', 'attente'].includes(vue)
      ? listerHabilitations({ file: true, applicationIds: perimetre, ...filtre, nonAssignees: vue === 'libres', tri: 'demande', sens: 'asc' }) : [];
    const deMateriel = voitMateriel && !['interventions', 'attente'].includes(vue);
    const interventions = equipes.length && vue !== 'materiel'
      ? listerInterventions({ equipes, etats: vue === 'attente' ? ['attente'] : ['ouverte'], ...filtre, libres: vue === 'libres' }) : [];
    const demandes = deMateriel ? listerDemandesMateriel({ enAttente: true, ...filtre, libres: vue === 'libres' }) : [];
    const retours = deMateriel && vue !== 'moi' ? retoursAttendus() : [];
    const sources = new Map([
      ...acces.map((h) => [`acces-${h.id}`, h]), ...demandes.map((d) => [`materiel-${d.id}`, d]), ...retours.map((t) => [`retour-${t.id}`, t]),
      ...interventions.map((i) => [`intervention-${i.id}`, i]),
    ]);
    const file = [...acces.map(ligneAcces), ...demandes.map(ligneMateriel), ...retours.map(ligneRetour), ...interventions.map(ligneIntervention)]
      // Un danger ne fait pas la queue ; le reste va du plus ancien au plus récent.
      .sort((a, b) => (b.gene ?? 0) - (a.gene ?? 0) || (a.le < b.le ? -1 : a.le > b.le ? 1 : 0));
    const nbMoi = (voitAcces ? compterHabilitations({ file: true, applicationIds: perimetre, assigneA: u.login }) : 0)
      + (voitMateriel ? listerDemandesMateriel({ enAttente: true, assigneA: u.login }).length : 0)
      + (equipes.length ? listerInterventions({ equipes, etats: ['ouverte'], assigneA: u.login }).length : 0);

    const nomDe = nomsActeurs();
    const demande = nombre(req.params.id);
    // Une intervention en attente s'ouvre aussi d'ici, sans figurer dans la file.
    const horsFile = genre === 'intervention' && demande && !sources.has(`intervention-${demande}`) ? interventionParId(demande) : null;
    if (horsFile && horsFile.statut === 'attente' && equipes.includes(horsFile.equipe_id)) {
      sources.set(`intervention-${demande}`, horsFile);
      file.unshift(ligneIntervention(horsFile));
    }
    const sel = demande ? file.find((l) => l.cle === `${genre}-${demande}`) : file[0];
    if (demande && !sel) {
      // Dossier déjà traité ou hors file : sa fiche reste la bonne page.
      if (genre === 'acces' && voitAcces && habilitationParId(demande)) return res.redirect(`/habilitations/${demande}`);
      if (genre === 'materiel' && demandeMaterielParId(demande)) return res.redirect(`/materiel/demandes/${demande}`);
      if (genre === 'intervention' && horsFile) return res.redirect(`/interventions/${demande}`);
      return res.redirect('/traiter');
    }

    if (!sel) {
      return res.send(
        page(req, 'À traiter',
          `<div class="boite"><div class="boite-vide"><div>
             <h1 class="t">Rien à traiter</h1>
             <p>${vue === 'moi' ? "Aucune demande ne vous est assignée."
               : vue === 'libres' ? 'Toutes les demandes ont un traitant.'
               : "Aucune demande n'attend de réponse."}</p>
             <p>${vue ? '<a href="/traiter">Voir toute la file</a>' : voitAcces ? '<a href="/suivi">Voir le registre complet</a>' : equipes.length ? '<a href="/interventions">Voir toutes les interventions</a>' : '<a href="/materiel">Voir le matériel</a>'}</p>
           </div></div></div>`,
          '', { plein: true }),
      );
    }

    const entree = (l) => `<a class="file-item${l.cle === sel.cle ? ' sel' : ''}" href="${l.lien}"${l.cle === sel.cle ? ' aria-current="true"' : ''}>
        <div class="l1"><span class="qui">${echap(l.qui)}</span>${l.mat ? `<span class="mat">${echap(l.mat)}</span>` : ''}
          <span class="age">${echap(l.age ?? depuis(l.le))}</span></div>
        <div class="l2">${echap(l.objet)}</div>
        <div class="l3">${l.etat}
          ${joursDepuis(l.le) >= config.relanceJours ? `<span class="puce p-anomalie">en retard${l.relances ? `, relancé ${pluriel(l.relances, 'fois', '')}` : ''}</span>` : ''}
          ${l.assigne ? `<span class="a-qui">${echap(l.assigne === u.login ? 'à moi' : nomDe(l.assigne))}</span>` : ''}</div></a>`;
    const source = sources.get(sel.cle);
    const dossier = sel.cle.startsWith('intervention-') ? { actions: `<a class="btn btn-petit" href="/interventions/${source.id}">Page seule</a>`, ...dossierIntervention(u, source, nomDe, '/traiter') }
      : sel.cle.startsWith('materiel-') ? dossierMateriel(u, source, nomDe)
      : sel.cle.startsWith('retour-') ? dossierRetour(source, nomDe) : dossierAcces(u, source, nomDe);
    const onglet = (cle, libelle) => `<a href="/traiter${cle ? `?f=${cle}` : ''}"${vue === cle ? ' class="actif" aria-current="true"' : ''}>${libelle}</a>`;

    res.send(
      page(req, 'À traiter',
        `<div class="boite${demande ? ' ouvert' : ''}">
          <section class="file" aria-label="Demandes à traiter">
            <div class="file-tete"><h2>À traiter</h2><span class="c">${file.length}</span>
              <span class="tri">${equipes.length ? 'urgences, puis anciennes' : 'les plus anciennes d\'abord'}</span></div>
            <div class="file-filtres">${onglet('', 'Toutes')}${onglet('moi', `À moi${nbMoi ? ` (${nbMoi})` : ''}`)}${onglet('libres', 'Sans traitant')}${vues.includes('materiel') ? onglet('materiel', 'Matériel') : ''}${vues.includes('interventions') ? onglet('interventions', 'Pannes et travaux') : ''}${vues.includes('attente') ? onglet('attente', 'En attente') : ''}</div>
            <div class="file-corps">${file.map(entree).join('')}</div>
          </section>
          <section class="dossier" aria-label="Dossier de la demande">
            <a class="retour-file" href="/traiter">Retour à la file</a>
            <div class="page-tete"><div><h1>${echap(dossier.titre)}</h1><div class="sous">${dossier.sous}</div></div>
              ${dossier.actions ? `<div class="a">${dossier.actions}</div>` : ''}</div>
            ${dossier.corps}
          </section>
        </div>`,
        '', { plein: true }),
    );
  });
}
