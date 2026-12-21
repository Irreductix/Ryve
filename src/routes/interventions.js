// Interventions : la liste de l'équipe, la page d'une demande, et tous les gestes qui la font avancer.

import { exigerAuth, peut } from '../roles.js';
import { emailUtilisateur, nomsActeurs } from '../administration.js';
import { equipesDe, listerDomaines, listerEquipes, voitPostes } from '../equipes.js';
import {
  GENRES, GENES, LIB_ETAT, interventionParId, listerInterventions, compterInterventions, notesDe, estDuDemandeur, titreIntervention, etapeIntervention,
  confier, reclasser, mettreEnAttente, reprendre, noter, regler, classerSansSuite, rouvrir, peutRouvrir, demanderRemplacement, rattacherMateriel,
} from '../interventions.js';
import { posteParId, posteParNom, SOURCES, materielDuPoste } from '../postes.js';
import { materielParId } from '../materiel.js';
import { tracer } from '../audit.js';
import { notifier } from '../mailer.js';
import { fichierCsv } from '../csv.js';
import { config } from '../config.js';
import { echap, ICONES, page, pageErreur, item, bandeauOk, quand, dateFr, pluriel } from '../ui.js';
import { nombre, cheminSur } from './outils.js';
import { equipementParId, equipementsActifs, parEtiquette, entretient, nomEquipement } from '../equipements.js';
import { listerPieces, piecesUtilisees, sortirPiece } from '../contrats.js';
import { historiqueReplie } from './materiel.js';
import { tagService, puceCriticite, quiAppeler } from './equipements.js';
import { resumePoste } from './postes.js';
import { prevenirEquipe } from './signaler.js';

const PAR_PAGE = 50;
const nomComplet = (i) => `${i.prenom} ${i.nom}`.trim();

export const puceGene = (i) => (i.gene === 2 ? '<span class="puce p-danger">danger</span>' : i.gene === 1 ? '<span class="puce p-anomalie">travail bloqué</span>' : '');
export const tagEtat = (i, nomDe) => `<span class="tag t-${echap(i.statut)}">${echap(etapeIntervention(i, { nomDe }))}</span>`;

const lienTel = (t) => {
  const n = String(t).replace(/[^\d+]/g, '');
  return n.length >= 3 ? `<a href="tel:${n}">${echap(t)}</a>` : echap(t);
};

// L'endroit d'abord : c'est ce qu'on cherche quand le demandeur est parti.
function blocAller(u, i) {
  const poste = voitPostes(u) && i.domaine_appareil ? i.appareil ?? (i.domaine_appareil === 'poste' ? i.poste_nom : null) : null;
  const adresse = poste && !i.appareil ? i.ip : null;
  return `<section class="aller" aria-label="Où aller">
    <div class="ou-aller"><div class="libelle">Où aller</div><div class="grand">${echap(i.lieu ?? 'Lieu non précisé')}</div>${i.repere ? `<div class="dit">${echap(i.repere)}</div>` : ''}</div>
    <div><div class="libelle">Demandé par</div><div class="grand">${echap(nomComplet(i))}</div><div class="dit">${i.telephone ? lienTel(i.telephone) : 'Pas de numéro donné'}</div></div>
    ${i.sur_place ? `<div><div class="libelle">Sur place, demander</div><div class="grand">${echap(i.sur_place)}</div></div>` : ''}
    ${poste ? `<div><div class="libelle">Appareil</div><div class="grand mono">${echap(poste)}</div>${adresse ? `<div class="dit mono">${echap(adresse)}</div>` : ''}</div>` : ''}
  </section>`;
}

function blocAppareil(u, i) {
  if (!voitPostes(u) || !i.domaine_appareil) return '';
  const p = i.poste_id ? posteParId(i.poste_id) : null;
  // Signalé depuis un autre poste : à dire, sans le confondre avec l'appareil en panne.
  const depuisAilleurs = i.poste_nom && i.poste_nom !== p?.nom;
  const parc = i.materiel_id ?? (p ? materielDuPoste(p) : null);
  const m = parc ? materielParId(parc) : null;
  const origine = i.ip || i.poste_nom
    ? `${i.poste_nom ? `<code class="copier">${echap(i.poste_nom)}</code>` : 'Poste sans nom connu'}${i.ip ? `, <code class="copier">${echap(i.ip)}</code>` : ''}`
    : '';
  return `<div class="bloc"><div class="bloc-tete"><h2>L'appareil</h2>
      <span class="d">${p ? `<a href="/postes/${p.id}">Fiche du poste</a>` : ''}${m ? `<a href="/materiel/${m.id}">Fiche du parc</a>` : ''}</span></div>
    ${p ? resumePoste(p, i.ip && !depuisAilleurs ? i.ip : '') : `<div class="paires">
        ${item('Appareil en cause', i.appareil ? `<span class="mono">${echap(i.appareil)}</span>` : i.poste_nom && i.domaine_appareil === 'poste' ? `<code class="copier">${echap(i.poste_nom)}</code>` : 'Non précisé')}
        ${m ? item('Modèle', echap(`${m.type_libelle} ${m.modele}`.trim())) : ''}
        ${i.ip && !depuisAilleurs ? item('Adresse IP', `<code class="copier">${echap(i.ip)}</code>`) : ''}</div>`}
    ${origine ? `<div class="bloc-pied">${depuisAilleurs && (i.appareil || p) ? `Signalé depuis ${origine}` : `Signalé depuis ce poste : ${origine}`}${i.poste_source ? `, d'après ${SOURCES[i.poste_source]}` : ''}.
      ${i.poste_nom && !p && !posteParNom(i.poste_nom) && i.domaine_appareil === 'poste' ? ' Ce poste n\'a jamais envoyé son inventaire.' : ''}</div>` : ''}</div>`;
}

// Ce que l'équipe sait déjà de l'appareil, et qui appeler avant de le démonter.
function blocEquipement(u, i, ouverte) {
  const m = i.materiel_id ? equipementParId(i.materiel_id) : null;
  if (m && entretient(u, m.equipe_id)) {
    const appel = quiAppeler(m);
    return `<div class="bloc"><div class="bloc-tete"><h2>${echap(nomEquipement(m))}</h2><span class="c">${echap(m.inventaire)}</span><span class="d">${tagService(m)} ${puceCriticite(m.criticite)} <a href="/equipements/${m.id}">Sa fiche et son registre</a></span></div>
      <div class="paires">${item('Qui appeler', `${echap(appel.titre)}${appel.detail ? `<span class="sous">${echap(appel.detail)}</span>` : ''}`)}${item('Prochain entretien', echap(dateFr(m.prochaine) || 'Rien de prévu'))}
        ${m.lieu && m.lieu !== i.lieu ? item('Sa place habituelle', echap(m.lieu)) : ''}${m.numero_serie ? item('Numéro de série', `<span class="mono">${echap(m.numero_serie)}</span>`) : ''}</div>
      ${ouverte ? '<div class="bloc-pied">Une fois la panne réglée, votre réponse s\'écrit aussi au registre de cet équipement.</div>' : ''}</div>`;
  }
  // Un groupe électrogène ou un ascenseur n'est pas désigné par l'agent : le technicien le rattache.
  if (i.materiel_id || !ouverte || !equipementsActifs()) return '';
  return `<details class="bloc"><summary class="bloc-tete"><h2>Rattacher à un équipement</h2></summary>
    <form method="post" action="/interventions/${i.id}/materiel" class="ligne-motif" style="padding:16px 20px"><input type="hidden" name="retour" value="/interventions/${i.id}">
      <input name="inventaire" required maxlength="100" placeholder="Son numéro d'inventaire ou de série" aria-label="Numéro de l'équipement"><button class="btn">Rattacher</button></form></details>`;
}

function blocPieces(u, i, ouverte) {
  const prises = piecesUtilisees({ interventionId: i.id });
  const stock = ouverte ? listerPieces([i.equipe_id]).filter((p) => p.quantite > 0) : [];
  if (!prises.length && !stock.length) return '';
  return `<details class="bloc"${prises.length ? ' open' : ''}><summary class="bloc-tete"><h2>Pièces utilisées</h2><span class="c">${prises.length}</span></summary>
    ${prises.map((p) => `<div class="piece"><div><div class="f"><a href="/pieces/${p.piece_id}">${echap(p.libelle)}</a></div><div class="m mono">${echap(p.reference)}</div></div><div class="d">${-p.quantite}</div></div>`).join('')}
    ${stock.length ? `<form method="post" action="/interventions/${i.id}/piece" class="ligne-motif" style="padding:16px 20px"><input type="hidden" name="retour" value="/interventions/${i.id}">
      <select name="piece" required aria-label="Pièce"><option value="">Choisir une pièce</option>${stock.map((p) => `<option value="${p.id}">${echap(p.libelle)}, ${p.quantite} en stock${p.emplacement ? ` (${echap(p.emplacement)})` : ''}</option>`).join('')}</select>
      <input name="quantite" type="number" min="1" value="1" required style="width:90px" aria-label="Quantité"><button class="btn">Sortir du stock</button></form>` : ''}</details>`;
}

const blocMessages = (i, nomDe, { internes, action, libelle, aide = '' }) => {
  const notes = notesDe(i.id, { internes });
  const ouverte = ['ouverte', 'attente'].includes(i.statut);
  if (!notes.length && !ouverte) return '';
  return `<div class="bloc"><div class="bloc-tete"><h2>Échanges</h2><span class="c">${notes.length}</span></div>
    ${notes.length ? `<ul class="messages">${notes.map((n) => `<li${n.interne ? ' class="interne"' : ''}><div class="q"><b>${echap(nomDe(n.auteur))}</b>, ${echap(quand(n.cree_le))}${n.interne ? ', note interne' : ''}</div>
        <div class="x">${echap(n.texte)}</div></li>`).join('')}</ul>` : ''}
    ${ouverte ? `<form method="post" action="${action}" style="padding:16px 20px">
        <label for="texte">${libelle}</label><textarea id="texte" name="texte" required maxlength="2000"></textarea>
        ${internes ? '<label class="coche"><input type="checkbox" name="interne" value="1"> Note interne, invisible pour l\'agent</label>' : ''}
        ${aide}<div class="actions"><button class="btn" type="submit">Envoyer</button></div></form>` : ''}</div>`;
};

function voisines(u, i, nomDe) {
  const equipes = equipesDe(u);
  const bloc = (titre, criteres) => {
    const l = listerInterventions({ ...criteres, equipes, sauf: i.id, recentes: true, limite: 5 });
    return l.length ? `<div class="bloc"><div class="bloc-tete"><h2>${titre}</h2></div>${l.map((x) => `<div class="piece">
        <div><div class="f"><a href="/interventions/${x.id}">${echap(titreIntervention(x))}</a></div><div class="m">${echap(x.domaine)}, ${echap(quand(x.cree_le))}</div></div>
        <div class="d">${tagEtat(x, nomDe)}</div></div>`).join('')}</div>` : '';
  };
  return `${i.lieu_id ? bloc('Au même endroit', { lieuId: i.lieu_id }) : ''}${i.poste_id ? bloc('Déjà arrivé sur ce poste', { posteId: i.poste_id }) : ''}`;
}

// Le dossier, partagé entre la file « À traiter » et la page de la demande.
export function dossierIntervention(u, i, nomDe, retour) {
  const base = `/interventions/${i.id}`;
  const cache = `<input type="hidden" name="retour" value="${echap(retour)}">`;
  const suite = `<input type="hidden" name="retour" value="${retour === '/traiter' ? `/traiter/intervention/${i.id}` : echap(retour)}">`;
  const ouverte = ['ouverte', 'attente'].includes(i.statut);
  const amoi = i.assigne_a?.toLowerCase() === u.login.toLowerCase();
  const membres = listerEquipes().find((e) => e.id === i.equipe_id)?.membres ?? [];
  const motif = (geste, libelle, exemple, { classe = 'btn', champs = cache } = {}) => `<form method="post" action="${base}/${geste}" class="ligne-motif">${champs}
      <input name="motif" required maxlength="1000" placeholder="${exemple}" aria-label="${libelle} : ce que l'agent lira"><button class="${classe}">${libelle}</button></form>`;
  const domaines = listerDomaines({ actifs: true }).filter((d) => !d.renvoi);

  const decision = !ouverte ? '' : `<section class="decision" aria-labelledby="decider">
      ${amoi || i.statut === 'attente'
        ? `<h2 id="decider">${i.statut === 'attente' ? 'En attente' : 'C\'est réglé ?'}</h2>
           <p>${i.remplacement_id ? `Un remplacement est en préparation (<a href="/materiel/demandes/${i.remplacement_id}">demande de matériel n° ${i.remplacement_id}</a>) : cette panne se fermera avec lui.` : 'Dites en une phrase ce qui a été fait : l\'agent est prévenu aussitôt.'}</p>
           ${motif('regler', 'C\'est réglé', 'ex. câble rebranché, joint remplacé', { classe: 'btn btn-primary' })}`
        : `<h2 id="decider">${i.assigne_a ? `${echap(nomDe(i.assigne_a))} s'en occupe` : 'Qui s\'en occupe ?'}</h2>
           <p>${i.assigne_a ? 'Vous pouvez prendre le relais.' : 'L\'agent saura que quelqu\'un arrive.'}</p>
           <form method="post" action="${base}/confier">${suite}<input type="hidden" name="login" value="${echap(u.login)}"><button class="btn btn-primary">Je m'en occupe</button></form>
           <details><summary>Déjà réglé</summary>${motif('regler', 'C\'est réglé', 'ex. réglé par téléphone')}</details>`}
      ${i.statut === 'attente' ? `<details><summary>Reprendre maintenant</summary><form method="post" action="${base}/reprendre">${suite}<button class="btn">Remettre à traiter</button></form></details>`
        : `<details><summary>Mettre en attente</summary>${motif('attendre', 'Mettre en attente', 'ex. pièce commandée, il nous faut votre numéro de poste', { champs: suite })}</details>`}
      <details><summary>Mal classée, ou pour une autre équipe</summary>
        <form method="post" action="${base}/reclasser" class="ligne-motif">${cache}
          <select name="genre" aria-label="Panne ou besoin" style="width:auto">${Object.entries(GENRES).map(([c, l]) => `<option value="${c}"${c === i.genre ? ' selected' : ''}>${l}</option>`).join('')}</select>
          <select name="domaineId" aria-label="Domaine" style="width:auto">${domaines.map((d) => `<option value="${d.id}"${d.id === i.domaine_id ? ' selected' : ''}>${echap(d.libelle)} (${echap(d.equipe)})</option>`).join('')}</select>
          <button class="btn">Reclasser</button></form></details>
      ${membres.length ? `<details><summary>Confier à un collègue</summary>
        <form method="post" action="${base}/confier" class="assignation">${suite}<label class="sr" for="confier-a">Collègue</label>
          <select id="confier-a" name="login"><option value="">Personne, rendre à la file</option>${membres.map((l) => `<option value="${echap(l)}"${l === i.assigne_a?.toLowerCase() ? ' selected' : ''}>${echap(nomDe(l))}</option>`).join('')}</select>
          <button class="btn">Confier</button></form></details>` : ''}
      ${i.domaine_appareil && peut(u.role, 'materiel:gerer') && !i.remplacement_id ? `<details><summary>Remplacer l'appareil</summary>
        ${i.materiel_id ? `<form method="post" action="${base}/remplacer">${suite}<button class="btn">Demander le remplacement de ${echap(i.inventaire)}</button></form>`
          : `<form method="post" action="${base}/materiel" class="ligne-motif">${suite}<input name="inventaire" required maxlength="60" placeholder="Son numéro d'inventaire" aria-label="Numéro d'inventaire de l'appareil"><button class="btn">Rattacher au parc</button></form>`}</details>` : ''}
      <details><summary>Classer sans suite</summary>${motif('sans-suite', 'Classer sans suite', 'ex. doublon de la demande n° 12')}</details>
    </section>`;

  return {
    titre: titreIntervention(i),
    sous: `${GENRES[i.genre]} n° ${i.id}, ${echap(i.domaine)}, ${echap(quand(i.cree_le))} ${tagEtat(i, nomDe)} ${puceGene(i)}`,
    corps: `${blocAller(u, i)}
      ${!ouverte ? `<div class="bandeau ${i.statut === 'resolue' ? 'b-ok' : ''}"><div><div class="t">${LIB_ETAT[i.statut]}, par ${echap(nomDe(i.traite_par))}</div><div class="d">${echap(i.reponse)}</div></div></div>` : ''}
      ${decision}
      <blockquote class="citation">${echap(i.description)}</blockquote>
      ${i.application ? `<p>Logiciel concerné : <b>${echap(i.application)}</b></p>` : ''}
      ${blocEquipement(u, i, ouverte)}
      ${blocAppareil(u, i)}
      ${blocPieces(u, i, ouverte)}
      ${blocMessages(i, nomDe, { internes: true, action: `${base}/noter`, libelle: 'Écrire à l\'agent', aide: suite })}
      ${voisines(u, i, nomDe)}
      ${historiqueReplie('intervention', i.id, nomDe)}`,
  };
}

const prevenirDemandeur = (i, texte) => notifier({
  to: [...new Set([i.email, emailUtilisateur(i.cree_par)].filter(Boolean))],
  sujet: `Demande n° ${i.id}, ${etapeIntervention(i)} : ${titreIntervention(i)}`,
  texte: `${texte}${config.urlPublique ? `\n\n${config.urlPublique}/interventions/${i.id}` : ''}`,
});

export function monter(app) {
  const ESPACE = { ouvertes: ['ouverte'], attente: ['attente'], closes: ['resolue', 'annulee'] };
  const criteres = (req) => ({
    etats: ESPACE[String(req.query.etat ?? 'ouvertes')] ?? null, q: String(req.query.q ?? '').slice(0, 100),
    domaineId: nombre(req.query.domaine), genre: String(req.query.genre ?? ''), equipes: equipesDe(req.session.utilisateur),
  });
  const technicien = (req, res, next) => (equipesDe(req.session.utilisateur).length ? next()
    : res.status(403).send(pageErreur(req, 'Accès refusé', "Vous ne faites partie d'aucune équipe technique.")));

  app.get('/interventions', exigerAuth, technicien, (req, res) => {
    const c = criteres(req);
    const etat = String(req.query.etat ?? 'ouvertes');
    const p = nombre(req.query.page) || 1;
    const total = compterInterventions(c);
    const closes = etat === 'closes' || etat === 'toutes';
    const lignes = listerInterventions({ ...c, recentes: closes, limite: PAR_PAGE, offset: (p - 1) * PAR_PAGE });
    const nomDe = nomsActeurs();
    const adresse = (autres, chemin = '/interventions') => {
      const s = new URLSearchParams(Object.entries({ etat, q: c.q, domaine: c.domaineId || '', genre: c.genre, ...autres }).filter(([, v]) => v).map(([k, v]) => [k, String(v)]));
      return `${chemin}?${echap(s.toString())}`;
    };
    const { equipes } = c;
    const tuile = (cle, libelle, n, alerte = false) => `<a class="chiffre${alerte && n ? ' alerte' : ''}" href="/interventions?etat=${cle}"${cle === etat ? ' aria-current="true"' : ''}><div class="t">${libelle}</div><div class="v">${n}</div></a>`;
    const dangers = compterInterventions({ etats: ['ouverte'], equipes }) ? listerInterventions({ etats: ['ouverte'], equipes }).filter((i) => i.gene === 2).length : 0;
    res.send(page(req, 'Interventions',
      `<div class="chiffres">
        ${tuile('ouvertes', 'À traiter', compterInterventions({ etats: ['ouverte'], equipes }))}
        ${tuile('attente', 'En attente', compterInterventions({ etats: ['attente'], equipes }))}
        ${tuile('closes', 'Closes', compterInterventions({ etats: ESPACE.closes, equipes }))}
      </div>
      ${dangers ? `<div class="bandeau b-err">${ICONES.alerte}<div class="t">${pluriel(dangers, 'demande')} ${dangers >= 2 ? 'signalent' : 'signale'} un danger ou des soins bloqués</div></div>` : ''}
      <form method="get" action="/interventions" class="filtres"><input type="hidden" name="etat" value="${echap(etat)}">
        <div style="flex:1 1 260px"><label for="q">Rechercher</label><input id="q" name="q" type="search" value="${echap(c.q)}" placeholder="Numéro, agent, lieu, poste, adresse IP, mot du texte"></div>
        <div><label for="domaine">Domaine</label><select id="domaine" name="domaine"><option value="">Tous</option>${listerDomaines().filter((d) => equipes.includes(d.equipe_id)).map((d) => `<option value="${d.id}"${d.id === c.domaineId ? ' selected' : ''}>${echap(d.libelle)}</option>`).join('')}</select></div>
        <div><label for="genre">Genre</label><select id="genre" name="genre"><option value="">Pannes et besoins</option>${Object.entries(GENRES).map(([k, l]) => `<option value="${k}"${k === c.genre ? ' selected' : ''}>${l}</option>`).join('')}</select></div>
        <button class="btn" type="submit">${ICONES.loupe}Rechercher</button></form>
      ${lignes.length ? `<div class="bloc"><table class="pile"><caption>Interventions</caption><thead><tr><th scope="col">Demande</th><th scope="col">Où</th><th scope="col">Demandée par</th><th scope="col">Depuis</th><th scope="col">État</th></tr></thead>
        <tbody>${lignes.map((i) => `<tr><td><a href="/interventions/${i.id}"><b>${echap(titreIntervention(i))}</b></a><span class="sous">${echap(GENRES[i.genre])} n° ${i.id}, ${echap(i.domaine)}</span></td>
          <td>${echap(i.lieu)}</td><td>${echap(nomComplet(i))}</td><td class="num">${echap(quand(i.cree_le))}</td><td>${puceGene(i)} ${tagEtat(i, nomDe)}</td></tr>`).join('')}</tbody></table>
        <div class="bloc-pied">${pluriel(total, 'demande')}${total > PAR_PAGE ? `, page ${p} sur ${Math.ceil(total / PAR_PAGE)}` : ''}
          ${p > 1 ? ` <a href="${adresse({ page: p - 1 })}">Page précédente</a>` : ''}${p * PAR_PAGE < total ? ` <a href="${adresse({ page: p + 1 })}">Page suivante</a>` : ''}</div></div>`
        : '<div class="vide">Aucune demande ici.</div>'}`,
      `<a class="btn btn-ghost" href="${adresse({}, '/interventions/export.csv')}">Exporter</a>`));
  });

  app.get('/interventions/export.csv', exigerAuth, technicien, (req, res) => {
    const lignes = listerInterventions({ ...criteres(req), recentes: true, limite: 100000 });
    const postes = voitPostes(req.session.utilisateur);
    tracer(req.session.utilisateur.login, 'intervention:exporter', { details: { lignes: lignes.length } });
    res.type('text/csv; charset=utf-8').attachment(`interventions-${new Date().toISOString().slice(0, 10)}.csv`).send(fichierCsv([
      ['Numéro', 'Genre', 'Domaine', 'Équipe', 'Description', 'Lieu', 'Gêne', 'Demandée par', 'État', 'Traitée par', 'Réponse', 'Créée le (UTC)', 'Close le (UTC)', ...(postes ? ['Poste', 'Adresse IP', 'Appareil'] : [])],
      ...lignes.map((i) => [i.id, GENRES[i.genre], i.domaine, i.equipe, i.description, i.lieu, i.genre === 'panne' ? GENES[i.gene] : '', nomComplet(i), LIB_ETAT[i.statut],
        i.traite_par ?? i.assigne_a, i.reponse, i.cree_le, i.traite_le, ...(postes ? [i.poste_nom, i.ip, i.appareil ?? i.inventaire] : [])]),
    ]));
  });

  app.get('/interventions/:id', exigerAuth, (req, res) => {
    const u = req.session.utilisateur;
    const i = interventionParId(nombre(req.params.id));
    const traite = Boolean(i) && equipesDe(u).includes(i.equipe_id);
    // La même réponse, qu'elle n'existe pas ou qu'elle soit à quelqu'un d'autre.
    if (!i || (!traite && !estDuDemandeur(u, i))) return res.status(404).send(pageErreur(req, 'Introuvable', 'Demande introuvable.', '/mes-demandes'));
    const nomDe = nomsActeurs();
    if (traite && !(req.query.envoyee && estDuDemandeur(u, i))) {
      const d = dossierIntervention(u, i, nomDe, `/interventions/${i.id}`);
      return res.send(page(req, `${GENRES[i.genre]} n° ${i.id}`, d.corps, '', { h1: d.titre, sous: d.sous }));
    }
    const ouverte = ['ouverte', 'attente'].includes(i.statut);
    const pas = { ouverte: i.assigne_a ? 2 : 1, attente: 2, resolue: 3 }[i.statut] ?? 0;
    res.send(page(req, `Demande n° ${i.id}`,
      `${req.query.envoyee ? bandeauOk(`C'est envoyé à l'équipe ${i.equipe}. Vous serez prévenu dès que quelqu'un s'en occupe.`) : ''}
      ${i.gene === 2 && ouverte ? `<div class="bandeau b-err">${ICONES.alerte}<div><div class="t">N'attendez pas la réponse</div><div class="d">${i.equipe_telephone ? `Appelez aussi l'équipe au ${lienTel(i.equipe_telephone)}.` : 'Prévenez aussi votre cadre et l\'astreinte.'}</div></div></div>` : ''}
      <div class="bloc"><div class="bloc-tete"><h2>Où ça en est</h2><span class="d">${tagEtat(i, nomDe)}</span></div>
        ${pas ? `<div style="padding:4px 20px 16px"><div class="avancee" aria-hidden="true">${[1, 2, 3].map((n) => `<i${n <= pas ? ' class="fait"' : ''}></i>`).join('')}</div></div>` : ''}
        <div class="paires">
          ${item('Demande', `${GENRES[i.genre]}, ${echap(i.domaine)}`)}${item('Équipe', echap(i.equipe))}${item('Envoyée', echap(quand(i.cree_le)))}
          ${item('Où', echap(i.lieu))}${i.telephone ? item('Votre numéro', echap(i.telephone)) : ''}${i.domaine_appareil && (i.appareil || i.poste_nom) ? item('Appareil', `<span class="mono">${echap(i.appareil ?? i.poste_nom)}</span>`) : ''}
        </div>
        ${i.reponse && !ouverte ? `<div class="bloc-pied"><b>Réponse de ${echap(nomDe(i.traite_par))} :</b> ${echap(i.reponse)}</div>` : ''}</div>
      <blockquote class="citation">${echap(i.description)}</blockquote>
      ${peutRouvrir(i) ? `<form method="post" action="/interventions/${i.id}/rouvrir" class="carte"><label for="motif">Ce n'est pas réglé ?</label>
          <div class="ligne-motif"><input id="motif" name="motif" required maxlength="1000" placeholder="Dites ce qui ne va toujours pas"><button class="btn">Relancer la même demande</button></div></form>` : ''}
      ${blocMessages(i, nomDe, { internes: false, action: `/interventions/${i.id}/repondre`, libelle: 'Ajouter une précision' })}
      ${ouverte ? `<form method="post" action="/interventions/${i.id}/fini"><button class="btn">C'est rentré dans l'ordre, annuler ma demande</button></form>` : ''}`,
      '', { h1: titreIntervention(i) }));
  });

  // --- Gestes du demandeur -------------------------------------------------------------------
  const GESTES_AGENT = {
    repondre: (login, id, b) => noter(login, id, { texte: b.texte, demandeur: true }),
    rouvrir: (login, id, b) => rouvrir(login, id, { motif: b.motif }),
    fini: (login, id) => regler(login, id, { demandeur: true }),
  };
  // --- Gestes de l'équipe : le geste, puis ce que l'agent reçoit par courriel -------------------
  const GESTES_EQUIPE = {
    confier: [(login, id, b) => confier(login, id, b.login), (i, nomDe) => (i.assigne_a ? `${nomDe(i.assigne_a)} s'occupe de votre demande.` : '')],
    attendre: [(login, id, b) => mettreEnAttente(login, id, { motif: b.motif }), (i, nomDe, b) => `Votre demande est en attente : ${b.motif}`],
    reprendre: [(login, id) => reprendre(login, id)],
    noter: [(login, id, b) => noter(login, id, { texte: b.texte, interne: b.interne === '1' }), (i, nomDe, b, login) => (b.interne === '1' ? '' : `${nomDe(login)} vous écrit :\n\n${b.texte}`)],
    regler: [(login, id, b) => regler(login, id, { motif: b.motif }), (i) => `C'est réglé : ${i.reponse}\n\nCe n'est pas le cas ? Ouvrez votre demande et dites-le : elle repart aussitôt.`],
    'sans-suite': [(login, id, b) => classerSansSuite(login, id, { motif: b.motif }), (i) => `Votre demande est classée sans suite : ${i.reponse}`],
    reclasser: [(login, id, b) => reclasser(login, id, { genre: b.genre, domaineId: nombre(b.domaineId) })],
    remplacer: [(login, id) => { demanderRemplacement(login, id); return interventionParId(id); }, () => 'Un appareil de remplacement est en préparation.'],
    materiel: [(login, id, b) => rattacherMateriel(login, id, b.inventaire)],
    piece: [(login, id, b) => { const x = interventionParId(id); sortirPiece(login, nombre(b.piece), { quantite: b.quantite, equipes: [x.equipe_id], interventionId: id, materielId: x.materiel_id }); return x; }],
  };

  app.post('/interventions/:id/:geste', exigerAuth, (req, res, next) => {
    const u = req.session.utilisateur;
    const geste = String(req.params.geste);
    const i = interventionParId(nombre(req.params.id));
    if (!Object.hasOwn(GESTES_AGENT, geste) && !Object.hasOwn(GESTES_EQUIPE, geste)) return next();
    const traite = Boolean(i) && equipesDe(u).includes(i.equipe_id);
    if (!i || (!traite && !estDuDemandeur(u, i))) return res.status(404).send(pageErreur(req, 'Introuvable', 'Demande introuvable.', '/mes-demandes'));
    const fiche = `/interventions/${i.id}`;
    const nomDe = nomsActeurs();
    try {
      if (Object.hasOwn(GESTES_AGENT, geste)) {
        if (!estDuDemandeur(u, i)) throw new Error('Seul le demandeur peut faire cela.');
        const apres = GESTES_AGENT[geste](u.login, i.id, req.body);
        if (geste !== 'fini') {
          notifier({ to: emailUtilisateur(i.assigne_a) ?? i.equipe_courriel, sujet: `${geste === 'rouvrir' ? 'Pas réglée' : 'Réponse'}, demande n° ${i.id} : ${titreIntervention(apres)}`, texte: String(req.body.texte ?? req.body.motif) });
        }
        return res.redirect(fiche);
      }
      if (!traite) return res.status(403).send(pageErreur(req, 'Accès refusé', "Cette demande arrive chez une autre équipe.", fiche));
      if (geste === 'remplacer' && !peut(u.role, 'materiel:gerer')) throw new Error('Seul un gestionnaire du matériel peut faire cela.');
      // Chacun rattache ce qu'il entretient ; le gestionnaire du matériel, ce qu'il confie.
      if (geste === 'materiel' && !peut(u.role, 'materiel:gerer')) {
        const vise = parEtiquette(req.body.inventaire);
        if (vise && !entretient(u, equipementParId(vise.id)?.equipe_id)) throw new Error('Cet appareil est tenu par une autre équipe.');
      }
      const [agir, courriel] = GESTES_EQUIPE[geste];
      const apres = agir(u.login, i.id, req.body);
      const texte = courriel?.(apres, nomDe, req.body, u.login);
      if (texte && apres.cree_par.toLowerCase() !== u.login.toLowerCase()) prevenirDemandeur(apres, texte);
      if (apres.equipe_id !== i.equipe_id) prevenirEquipe(apres);
      // Reclassée chez une autre équipe : elle n'est plus à nous, la file est la bonne page.
      const chezNous = equipesDe(u).includes(apres.equipe_id);
      res.redirect(chezNous ? cheminSur(req.body.retour, fiche) : '/traiter');
    } catch (e) {
      res.status(400).send(pageErreur(req, 'Action impossible', e.message, traite && ['ouverte', 'attente'].includes(i.statut) ? `/traiter/intervention/${i.id}` : fiche));
    }
  });
}
