// Tableau de bord : le travail qui attend, pas des compteurs décoratifs.

import { config } from '../config.js';
import { exigerAuth, peut, referentGereApplication } from '../roles.js';
import {
  listerApplications, statistiques, listerHabilitations, compterHabilitations, agentParMatricule, habilitationsDeAgent,
} from '../habilitations.js';
import { materielActif, materielsDeAgent, listerDemandesMateriel, nomMateriel } from '../materiel.js';
import { retoursAttendus } from '../retours.js';
import { perimetresReferents, nomsActeurs, etatMiseEnRoute } from '../administration.js';
import { journal, etatChaine } from '../audit.js';
import { enCours } from '../revues.js';
import { demandesEnRetard } from '../relances.js';
import { echap, ICONES, page, tag, bandeauErreur, barres, libelleAction, pluriel, dateFr, identite } from '../ui.js';
import { perimetreRevue } from './outils.js';
import { demandesDe, listeDemandes } from './demandes.js';
import { demandesAApprouver } from '../accords.js';
import { departsAConfirmer } from '../departs.js';
import { titulairesSupplees } from '../suppleances.js';
import { interventionsActives, equipesDe } from '../equipes.js';
import { compterInterventions } from '../interventions.js';
import { contratsADecider } from '../contrats.js';
import { portes } from './signaler.js';

// Les étapes de mise en service qui restent à faire.
export function blocMiseEnRoute() {
  const m = etatMiseEnRoute();
  if (m.faites === m.total) return '';
  return `<div class="bloc">
    <div class="bloc-tete"><h2>Mise en route</h2><span class="c">${m.faites} étapes sur ${m.total} faites</span></div>
    <ul class="etapes">${m.etapes.filter((e) => !e.fait).map((e) => `<li>
      <div><div class="t">${echap(e.titre)}</div><div class="d">${echap(e.detail)}</div></div>
      <a class="btn btn-petit" href="${e.lien}">Y aller<span class="sr"> : ${echap(e.titre)}</span></a></li>`).join('')}</ul></div>`;
}

// Accueil de l'agent : ce dont il a besoin, où en sont ses demandes, ce qu'il détient.
function accueilAgent(req, u) {
  const materiel = materielActif();
  const pannes = interventionsActives();
  const besoin = (href, icone, titre, desc) =>
    `<a class="besoin" href="${href}">${ICONES[icone]}<span class="t">${titre}</span><span class="d">${desc}</span></a>`;
  const miennes = demandesDe(u.login);
  const aApprouver = demandesAApprouver(u.login).length;
  const enAttente = peut(u.role, 'materiel:gerer') || equipesDe(u).length ? req.compteurs?.aTraiter ?? 0 : 0;
  const agent = u.matricule ? agentParMatricule(u.matricule) : null;
  const acces = agent ? habilitationsDeAgent(agent.id).filter((h) => h.statut === 'executee') : [];
  const mien = materiel ? materielsDeAgent(u.matricule) : [];
  const enRetard = req.compteurs?.entretiens ?? 0;
  const bandeaux = `${enRetard ? `<div class="bandeau b-warn">${ICONES.alerte}<div><div class="t">${pluriel(enRetard, 'entretien')} en retard</div></div><a class="btn btn-petit" href="/entretiens">Voir la liste</a></div>` : ''}
    ${enAttente ? `<div class="bandeau">${ICONES.boite}<div><div class="t">${pluriel(enAttente, 'dossier')}${equipesDe(u).length ? '' : ' de matériel'} à traiter</div></div><a class="btn btn-primary btn-petit" href="/traiter">Ouvrir la file</a></div>` : ''}
    ${aApprouver ? `<div class="bandeau b-warn">${ICONES.alerte}<div><div class="t">${pluriel(aApprouver, 'demande')} ${aApprouver >= 2 ? 'attendent' : 'attend'} votre accord</div>
       <div class="d">Vous êtes responsable d'une unité fonctionnelle concernée.</div></div><a class="r" href="/approbations">Donner mon accord</a></div>` : ''}`;
  return page(req, 'Accueil',
    `${pannes && peut(u.role, 'habilitation:creer')
      ? `${portes({ titre: 'Que vous faut-il ?', qui: identite(req) })}
        ${bandeaux}<p class="aide"><a href="/depart">Signaler le départ d'un collègue</a>${materiel ? ' ou <a href="/materiel/signaler">un appareil perdu ou volé</a>' : ''}</p>` : ''}
    ${!pannes && peut(u.role, 'habilitation:creer')
      ? `<section class="phare"><h2>De quoi avez-vous besoin ?</h2>
          <div class="besoins">
            ${besoin('/habilitations/nouvelle', 'cle', 'Un accès à un logiciel', 'Pour vous ou pour un collègue')}
            ${materiel ? besoin('/habilitations/nouvelle?cat=materiel', 'ordinateur', 'Du matériel', 'Ordinateur, écran, téléphone') : ''}
            ${materiel ? besoin('/materiel/signaler', 'outil', 'Un problème de matériel', 'En panne, cassé, perdu ou volé') : ''}
            ${besoin('/depart', 'sortie', 'Un collègue s\'en va', 'Fermer ses accès, rendre son matériel')}
          </div></section>` : ''}
    ${pannes && peut(u.role, 'habilitation:creer') ? '' : bandeaux}
    <section><div class="entete-liste"><h2 class="titre-bloc">Mes dernières demandes</h2>
      ${miennes.length > 4 ? `<a href="/mes-demandes">Voir les ${miennes.length} demandes</a>` : ''}</div>
      ${miennes.length ? listeDemandes(miennes.slice(0, 4)) : '<div class="vide">Aucune demande pour l\'instant.</div>'}
    </section>
    ${mien.length ? `<section><h2>Mon matériel</h2>
      <ul class="liste">${mien.map((m) => `<li><div class="corps"><div class="t">${echap(nomMateriel(m))}</div>
          <div class="m"><span class="mono">${echap(m.inventaire)}</span>, depuis le ${echap(dateFr(m.du))}${m.date_fin ? `, à rendre le ${echap(dateFr(m.date_fin))}` : ''}</div></div>
        <div class="fin">${m.retour_demande_le ? '<span class="puce p-attente">à rendre</span>' : ''}
          <a class="btn btn-petit" href="${pannes ? `/panne?materiel=${m.id}` : `/materiel/signaler?id=${m.id}`}">Signaler un problème<span class="sr"> sur ${echap(nomMateriel(m))}</span></a></div></li>`).join('')}</ul></section>` : ''}
    ${acces.length ? `<section><h2>Mes accès ouverts</h2>
      <ul class="liste">${acces.map((h) => `<li><div class="corps"><div class="t"><a href="/habilitations/${h.id}">${echap(h.app_libelle)}</a></div>
          <div class="m">${echap(h.role)}${h.date_realisation ? `, depuis le ${echap(dateFr(h.date_realisation))}` : ''}${h.date_fin ? `, jusqu'au ${echap(dateFr(h.date_fin))}` : ''}</div></div></li>`).join('')}</ul></section>` : ''}`,
    '', { h1: `Bonjour ${u.nom}` });
}

export function monter(app) {
  app.get('/', exigerAuth, (req, res) => {
    const u = req.session.utilisateur;
    delete req.session.scan;
    if (!peut(u.role, 'habilitation:suivre')) return res.send(accueilAgent(req, u));
    const s = statistiques();
    const chaine = etatChaine();
    const enRetard = demandesEnRetard().length;
    const aTraiter = listerHabilitations({ file: true, applicationIds: perimetreRevue(u), tri: 'demande', sens: 'asc', limite: 8 });

    const ligne = (h) => {
      const benef = `${h.nom} ${h.prenom}`.trim();
      const agir = (action, label, droit) =>
        peut(u.role, droit) && referentGereApplication(u, h.application_id)
          ? `<form method="post" action="/habilitations/${h.id}/${action}"><input type="hidden" name="retour" value="/">
               <button class="btn btn-petit">${label}</button></form> ` : '';
      const fermeture = Boolean(h.retrait_demande_le);
      const actions = fermeture
        ? agir('revoquer', "Fermer l'accès", 'habilitation:revoquer')
        : h.statut === 'demandee'
          ? agir('valider', 'Valider', 'habilitation:valider')
          : agir('executer', 'Marquer ouvert', 'habilitation:executer');
      return `<tr>
        <td><a class="nom" href="/habilitations/${h.id}">${echap(benef)}</a><span class="sous mono">${echap(h.matricule)}</span></td>
        <td>${echap(h.app_libelle)}<span class="sous">${echap(h.role)}</span></td>
        <td class="num">${echap(dateFr(fermeture ? h.retrait_demande_le : h.date_demande))}</td>
        <td>${fermeture ? '<span class="puce p-fermeture">fermeture demandée</span>' : tag(h.statut)}${h.nb_preuves === 0 && h.statut === 'validee' ? ' <span class="puce p-attente">sans pièce</span>' : ''}</td>
        <td class="acts">${actions || `<a class="btn btn-petit" href="/habilitations/${h.id}">Ouvrir</a>`}</td>
      </tr>`;
    };

    const dansUneSemaine = new Date(Date.now() + 7 * 86400000).toISOString().slice(0, 10);
    const campagne = enCours();
    const avecReferent = new Set([...perimetresReferents().values()].flat().map((a) => a.id));
    const sansReferent = listerApplications().filter((a) => !avecReferent.has(a.id)).length;

    // Ce qui cloche passe devant ce qui va bien : les points réglés ferment la liste.
    const points = [
      {
        n: s.sansPreuve,
        texte: (n) => `${pluriel(n, 'accès', '')} ${n >= 2 ? 'accordés' : 'accordé'} sans pièce justificative.`,
        lien: '/suivi?sans_preuve=1',
        libelle: 'Les voir et joindre les preuves',
      },
      {
        n: compterHabilitations({ finAvant: dansUneSemaine, applicationIds: perimetreRevue(u) }),
        texte: (n) => `${pluriel(n, 'accès', '')} ${n >= 2 ? 'temporaires arrivent' : 'temporaire arrive'} à échéance dans les 7 jours.`,
        lien: '/suivi?temp=1&tri=fin&sens=asc',
        libelle: 'Les voir',
      },
      {
        n: departsAConfirmer().length,
        texte: (n) => `${pluriel(n, 'départ')} ${n >= 2 ? 'détectés' : 'détecté'} par l'annuaire ou les RH : des accès restent ouverts.`,
        lien: '/departs',
        libelle: 'Les confirmer',
      },
      {
        n: materielActif() ? retoursAttendus().length : 0,
        texte: (n) => `${pluriel(n, 'matériel')} à récupérer : départ signalé ou prêt terminé.`,
        lien: '/traiter?f=materiel',
        libelle: 'Les récupérer',
        droit: 'materiel:gerer',
      },
      {
        n: materielActif() ? listerDemandesMateriel({ enAttente: true }).length : 0,
        texte: (n) => `${pluriel(n, 'demande')} de matériel ${n >= 2 ? 'attendent' : 'attend'} une réponse.`,
        lien: '/traiter?f=materiel',
        libelle: 'Y répondre',
        droit: 'materiel:gerer',
      },
      {
        n: compterInterventions({ etats: ['ouverte'], equipes: equipesDe(u) }),
        texte: (n) => `${pluriel(n, 'panne')} ou travaux à traiter.`,
        lien: '/traiter',
        libelle: 'Ouvrir la file',
      },
      {
        n: req.compteurs?.entretiens ?? 0,
        texte: (n) => `${pluriel(n, 'entretien')} d'équipement en retard.`,
        lien: '/entretiens',
        libelle: 'Voir la liste',
      },
      {
        n: contratsADecider(equipesDe(u)).length,
        texte: (n) => `${pluriel(n, 'contrat')} d'entretien à décider ou ${n >= 2 ? 'terminés' : 'terminé'}.`,
        lien: '/contrats',
        libelle: 'Les voir',
      },
      {
        n: req.compteurs?.approbations ?? 0,
        texte: (n) => `${pluriel(n, 'demande')} ${n >= 2 ? 'attendent' : 'attend'} votre accord de cadre.`,
        lien: '/approbations',
        libelle: 'Donner mon accord',
      },
      {
        n: enRetard,
        texte: (n) => `${pluriel(n, 'demande')} en attente depuis plus de ${pluriel(config.relanceJours, 'jour')}.`,
        lien: '/traiter',
        libelle: 'Les traiter',
      },
      {
        n: sansReferent,
        texte: (n) => `${pluriel(n, 'application')} sans référent désigné : ${n >= 2 ? 'leurs demandes ne sont routées' : 'ses demandes ne sont routées'} vers personne.`,
        lien: '/admin/utilisateurs',
        libelle: 'Désigner un référent',
        droit: 'admin:gerer',
      },
      ...(campagne
        ? [{
            n: req.compteurs?.revue ?? 0,
            texte: (n) => `${pluriel(n, 'accès', '')} ${n >= 2 ? 'restent' : 'reste'} à revoir dans la campagne « ${echap(campagne.libelle)} »${campagne.echeance ? `, à finir avant le ${echap(dateFr(campagne.echeance))}` : ''}.`,
            lien: `/revues/${campagne.id}`,
            libelle: 'Traiter ma part de la revue',
          }]
        : []),
    ]
      .filter((p) => (!p.droit || peut(u.role, p.droit)) && p.n > 0)
      .map((p) => `<li><span class="ic">${p.n}</span><div><p>${p.texte(p.n)}</p><a href="${p.lien}">${p.libelle}</a></div></li>`)
      .join('') || '<li><span class="ic ok">0</span><div><p>Rien à signaler : aucune alerte en cours.</p></div></li>';

    const ouverts = s.parStatut.executee ?? 0;
    const sous = `Registre ${config.etablissement ? `du ${echap(config.etablissement)} : ` : ': '}<b>${pluriel(s.habilitations, 'demande')}</b> ${s.habilitations >= 2 ? 'enregistrées' : 'enregistrée'}, dont <b>${pluriel(ouverts, 'accès', '')} ${ouverts >= 2 ? 'ouverts' : 'ouvert'}</b>, `
      + `pour <b>${pluriel(s.agents, 'agent')}</b>, avec <b>${pluriel(s.preuves, 'pièce')}</b> ${s.preuves >= 2 ? 'justificatives' : 'justificative'}.`;
    const nomDe = nomsActeurs();
    const voitAudit = peut(u.role, 'audit:lire');

    res.send(
      page(req, 'Tableau de bord',
        `${peut(u.role, 'admin:gerer') ? blocMiseEnRoute() : ''}
        ${titulairesSupplees(u.login).map((t) => `<div class="bandeau b-ok">${ICONES.users}<span>Vous remplacez ${echap(nomDe(t.titulaire))} jusqu'au ${echap(dateFr(t.au))} : ses demandes sont dans « À traiter ».</span></div>`).join('')}
        ${!voitAudit ? '' : chaine.valide
          ? `<div class="bandeau b-ok">${ICONES.bouclier}<div><div class="t">Journal d'audit vérifié</div>
               <div class="d">Aucune modification après coup sur les ${pluriel(chaine.entrees, 'opération')} ${chaine.entrees >= 2 ? 'enregistrées' : 'enregistrée'}.</div></div>
               <a class="r" href="/coffre">Vérifier les pièces</a></div>`
          : bandeauErreur(`Le journal d'audit a été modifié après coup (entrée n° ${chaine.rupture}). Consultez le journal.`)}

        <div class="colonnes">
          <div>
            <div class="bloc">
              <div class="bloc-tete"><h2>À traiter</h2><span class="c">${aTraiter.length}</span>
                <span class="d"><a href="/traiter">Tout voir</a></span></div>
              ${aTraiter.length
                ? `<table><caption>Demandes en attente de validation ou d'exécution</caption>
                    <thead><tr><th scope="col">Bénéficiaire</th>
                      <th scope="col">Accès demandé</th><th scope="col">Demandée</th>
                      <th scope="col">Statut</th><th scope="col">Actions</th></tr></thead>
                    <tbody>${aTraiter.map(ligne).join('')}</tbody></table>`
                : '<div class="vide">Aucune demande en attente. Le registre est à jour.</div>'}
              <div class="bloc-pied"><a href="/suivi">Voir les ${pluriel(s.habilitations, 'habilitation')} du registre</a></div>
            </div>

            <div class="bloc">
              <div class="bloc-tete"><h2>Accès actifs par application</h2>
                <span class="c">${pluriel(s.parApplication.length, 'application')}</span></div>
              <div style="padding:16px">${barres(s.parApplication.slice(0, 10).map((r) => ({ label: r.libelle, n: r.n })))}</div>
            </div>
          </div>

          <div>
            <div class="bloc">
              <div class="bloc-tete"><h2>Points de vigilance</h2></div>
              <ul class="vigilance">${points}</ul>
            </div>

            <div class="bloc">
              <div class="bloc-tete"><h2>Activité récente</h2></div>
              <ul class="ecritures">${journal({ limite: 6 }).map((j) =>
                `<li><span class="h">${echap(dateFr(j.horodatage))} ${echap(j.horodatage.slice(11, 16))}</span>
                   <span class="a"><b>${echap(nomDe(j.acteur))}</b> ${libelleAction(j.action)}</span></li>`).join('')}</ul>
              ${voitAudit ? "<div class=\"bloc-pied\"><a href=\"/audit\">Tout le journal d'audit</a></div>" : ''}
            </div>
          </div>
        </div>`,
        peut(u.role, 'export:audit') ? '<a class="btn btn-ghost" href="/export">Exporter le dossier de preuves</a>' : '',
        { sous }),
    );
  });
}
