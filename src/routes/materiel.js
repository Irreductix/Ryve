// Matériel : le parc, la fiche de chaque objet, le signalement par l'agent et le traitement des demandes.

import { exigerAuth, exigerDroit, peut } from '../roles.js';
import { agentParMatricule, listerUfs, listerSites } from '../habilitations.js';
import { emailUtilisateur, nomsActeurs } from '../administration.js';
import { getParametre } from '../parametres.js';
import { transaction } from '../db.js';
import { historique, tracer } from '../audit.js';
import { notifier } from '../mailer.js';
import { fichierCsv } from '../csv.js';
import {
  ETATS, RAISONS, LIB_DEMANDE, listerTypes, materielActif, listerMateriels, compterMateriels, materielParId, materielsDeAgent,
  creerMateriel, attribuer, changerEtat, nomMateriel, nomDetenteur, creerDemandeMateriel, demandeMaterielParId,
  honorerDemande, refuserDemandeMateriel, reglerDemande, prendreDemande, etapeMateriel, objetDemande,
} from '../materiel.js';
import { retoursAttendus } from '../retours.js';
import { interventionsActives } from '../equipes.js';
import { suivreRemplacement } from '../interventions.js';
import { echap, ICONES, page, pageErreur, item, bandeauOk, libelleAction, dateFr, pluriel, identite } from '../ui.js';
import { nombre, cheminSur, champsAgent, scriptAgent } from './outils.js';

const PAR_PAGE = 50;

export const tagEtat = (etat) => `<span class="tag e-${echap(etat)}">${echap(ETATS[etat] ?? etat)}</span>`;

const options = (liste, courant = 0) =>
  liste.map((x) => `<option value="${x.id}"${x.id === courant ? ' selected' : ''}>${echap(x.libelle)}</option>`).join('');

export function prevenirGestionnaires(d) {
  const urgence = d.raison === 'vol' ? 'VOL : ' : d.raison === 'perte' ? 'PERTE : ' : '';
  return notifier({
    to: getParametre('materiel:courriel'),
    sujet: `${urgence}${d.raison ? 'Matériel à remplacer ou à réparer' : 'Nouvelle demande de matériel'} : ${d.type_libelle}`,
    texte: `Demande n°${d.id} : ${objetDemande(d)}${d.inventaire ? ` (${d.inventaire})` : ''}, pour ${d.nom} ${d.prenom} (matricule ${d.matricule}).`
      + `${d.commentaire ? `\n\n${d.commentaire}` : ''}`,
  });
}

const prevenirDemandeur = (d) =>
  notifier({
    to: [...new Set([d.email, emailUtilisateur(d.cree_par)].filter(Boolean))],
    sujet: `${LIB_DEMANDE[d.statut]} : ${d.type_libelle}`,
    texte: `Votre demande n°${d.id}, ${objetDemande(d)}, pour ${d.nom} ${d.prenom}. ${etapeMateriel(d)}.`,
  });

// Ce qui attend un geste : la demande à servir. Partagé entre la file et la page de la demande.
export function decisionMateriel(d, retour) {
  const enStock = listerMateriels({ etat: 'stock', typeId: d.type_id, limite: 200 });
  const cache = `<input type="hidden" name="retour" value="${echap(retour)}">`;
  return `<section class="decision" aria-labelledby="decider">
    <h2 id="decider">${d.raison ? 'Remplacer ce matériel' : 'Remettre le matériel'}</h2>
    <p>${enStock.length ? `${pluriel(enStock.length, 'matériel')} de ce type en stock.` : 'Aucun matériel de ce type en stock.'}
      ${d.materiel_id ? `${echap(d.inventaire)} sera repris en même temps.` : ''}</p>
    <form method="post" action="/materiel/demandes/${d.id}/remettre">${cache}
      <div class="champs"><div>
        <label for="inventaire">Numéro d'inventaire remis</label>
        <input id="inventaire" name="inventaire" required maxlength="60" autocomplete="off" list="en-stock" placeholder="Tapez ou scannez l'étiquette">
        <datalist id="en-stock">${enStock.map((m) => `<option value="${echap(m.inventaire)}">${echap(nomMateriel(m))}</option>`).join('')}</datalist></div></div>
      <details><summary>Il n'est pas encore au parc</summary>
        <div class="champs">
          <div><label for="modele">Modèle</label><input id="modele" name="modele" maxlength="200" placeholder="ex. Latitude 5450"></div>
          <div><label for="numero_serie">Numéro de série <span class="opt">(facultatif)</span></label><input id="numero_serie" name="numero_serie" maxlength="100"></div>
        </div></details>
      <div class="actions"><button class="btn btn-primary" type="submit">Remettre à ${echap(`${d.prenom} ${d.nom}`.trim())}</button></div>
    </form>
    ${d.raison ? `<details><summary>Réglé sans remplacement</summary>
      <form method="post" action="/materiel/demandes/${d.id}/regler" class="ligne-motif">${cache}
        <input name="motif" required maxlength="300" placeholder="ex. réparé sur place, retrouvé" aria-label="Comment le problème a été réglé">
        <button class="btn">Marquer comme réglé</button></form></details>` : ''}
    <details><summary>Refuser</summary>
      <form method="post" action="/materiel/demandes/${d.id}/refuser" class="ligne-motif">${cache}
        <input name="motif" required maxlength="300" placeholder="Motif communiqué au demandeur" aria-label="Motif du refus">
        <button class="btn">Refuser la demande</button></form></details>
  </section>`;
}

export function detailsDemande(d, nomDe) {
  return `<div class="bloc"><div class="bloc-tete"><h2>La demande</h2></div>
    <div class="paires">
      ${item('Pour', echap(`${d.nom} ${d.prenom}`.trim()))}
      ${item('Matricule', `<span class="mono">${echap(d.matricule)}</span>`)}
      ${item('Matériel', echap(d.type_libelle))}
      ${d.raison ? item("Ce qui s'est passé", echap(RAISONS[d.raison])) : ''}
      ${d.inventaire ? item('Matériel concerné', `${echap(d.modele)} <span class="mat">${echap(d.inventaire)}</span>`) : ''}
      ${item('Demandée par', echap(nomDe(d.cree_par)))}
      ${item('Le', echap(dateFr(d.date_demande)))}
      ${d.uf_code ? item('Service', echap(`${d.uf_code} ${d.uf_libelle}`)) : ''}
      ${d.site_nom ? item('Site', echap(d.site_nom)) : ''}
      ${d.date_fin ? item("Prêt jusqu'au", echap(dateFr(d.date_fin))) : ''}
      ${d.traite_par ? item('Traitée par', echap(nomDe(d.traite_par))) : ''}
    </div>
    ${d.commentaire ? `<div class="bloc-pied" style="white-space:pre-wrap">${echap(d.commentaire)}</div>` : ''}</div>`;
}

export function historiqueReplie(entite, id, nomDe) {
  const ecritures = historique(entite, id);
  return `<details class="bloc"><summary class="bloc-tete"><h2>Historique</h2><span class="c">${ecritures.length}</span></summary>
    <ul class="fil">${ecritures.map((j) => `<li><span class="e"><b>${echap(nomDe(j.acteur))}</b> ${libelleAction(j.action)}
      <span class="q">${echap(dateFr(j.horodatage))} à ${echap(j.horodatage.slice(11, 16))}</span></span></li>`).join('') || '<li>Aucune opération.</li>'}</ul></details>`;
}

export function monter(app) {
  const lire = exigerDroit('materiel:lire');
  const gerer = exigerDroit('materiel:gerer');
  const qui = (req) => req.session.utilisateur.login;

  // --- Le parc --------------------------------------------------------------------
  app.get('/materiel', exigerAuth, lire, (req, res) => {
    const etat = String(req.query.etat ?? '');
    const typeId = nombre(req.query.type);
    const q = String(req.query.q ?? '').slice(0, 100);
    const p = nombre(req.query.page) || 1;
    const total = compterMateriels({ etat, typeId, q });
    const parc = listerMateriels({ etat, typeId, q, limite: PAR_PAGE, offset: (p - 1) * PAR_PAGE });
    const adresse = (autres) => {
      const s = new URLSearchParams(Object.entries({ etat, type: typeId || '', q, ...autres }).filter(([, v]) => v).map(([k, v]) => [k, String(v)]));
      return `/materiel${s.size ? `?${echap(s.toString())}` : ''}`;
    };
    const tuile = (cle, libelle, n, alerte = false) =>
      `<a class="chiffre${alerte && n ? ' alerte' : ''}" href="${adresse({ etat: cle === etat ? '' : cle })}"${cle === etat ? ' aria-current="true"' : ''}>
        <div class="t">${libelle}</div><div class="v">${n}</div></a>`;
    const gerant = peut(req.session.utilisateur.role, 'materiel:gerer');
    const types = listerTypes();
    if (!types.length) {
      return res.send(page(req, 'Matériel', `<div class="vide">Aucun type de matériel n'est déclaré.
        ${peut(req.session.utilisateur.role, 'admin:gerer') ? '<a href="/admin/materiel">Déclarer les types de matériel</a>' : "L'administrateur doit d'abord les déclarer."}</div>`));
    }
    res.send(
      page(req, 'Matériel',
        `<div class="chiffres">
          ${tuile('attribue', 'Attribués', compterMateriels({ etat: 'attribue' }))}
          ${tuile('stock', 'En stock', compterMateriels({ etat: 'stock' }))}
          ${tuile('reparation', 'En réparation', compterMateriels({ etat: 'reparation' }))}
          ${tuile('recuperer', 'À récupérer', retoursAttendus().length, true)}
        </div>
        <form method="get" action="/materiel" class="filtres">
          ${etat ? `<input type="hidden" name="etat" value="${echap(etat)}">` : ''}
          <div style="flex:1 1 260px"><label for="q">Rechercher</label>
            <input id="q" name="q" type="search" value="${echap(q)}" placeholder="Numéro, modèle, agent ou service"></div>
          <div><label for="type">Type</label><select id="type" name="type"><option value="">Tous</option>${options(types, typeId)}</select></div>
          <button class="btn" type="submit">${ICONES.loupe}Rechercher</button>
          ${etat || typeId || q ? '<a class="btn btn-ghost" href="/materiel">Tout afficher</a>' : ''}
        </form>
        ${parc.length
          ? `<div class="bloc"><table><caption>Matériel du parc</caption><thead><tr><th scope="col">Matériel</th><th scope="col">Détenu par</th><th scope="col">Depuis</th><th scope="col">État</th></tr></thead>
              <tbody>${parc.map((m) => `<tr>
                <td><a class="nom" href="/materiel/${m.id}">${echap(nomMateriel(m))}</a><span class="sous mono">${echap(m.inventaire)}</span></td>
                <td>${m.attribution_id ? echap(nomDetenteur(m)) : '<span class="rien">Personne</span>'}</td>
                <td class="num">${echap(dateFr(m.du))}</td>
                <td>${tagEtat(m.etat)}${m.retour_demande_le || (m.date_fin && m.date_fin < new Date().toISOString().slice(0, 10)) ? ' <span class="puce p-anomalie">à récupérer</span>' : ''}</td></tr>`).join('')}</tbody></table>
              <div class="bloc-pied">${pluriel(total, 'matériel')}${total > PAR_PAGE ? `, page ${p} sur ${Math.ceil(total / PAR_PAGE)}` : ''}
                ${p > 1 ? ` <a href="${adresse({ page: p - 1 })}">Page précédente</a>` : ''}
                ${p * PAR_PAGE < total ? ` <a href="${adresse({ page: p + 1 })}">Page suivante</a>` : ''}
                ${etat === 'sorti' ? '' : ` <a href="${adresse({ page: '' }).replace('/materiel', '/etiquettes/materiel')}">Imprimer les étiquettes</a>`}</div></div>`
          : '<div class="vide">Aucun matériel ne correspond.</div>'}`,
        `<a class="btn btn-ghost" href="/materiel/export.csv">Exporter</a>${gerant ? `<a class="btn btn-primary" href="/materiel/nouveau">${ICONES.plus}Ajouter un matériel</a>` : ''}`),
    );
  });

  app.get('/materiel/export.csv', exigerAuth, lire, (req, res) => {
    const parc = listerMateriels({ limite: 100000 });
    tracer(qui(req), 'materiel:exporter', { details: { lignes: parc.length } });
    res.type('text/csv; charset=utf-8').attachment(`materiel-${new Date().toISOString().slice(0, 10)}.csv`).send(fichierCsv([
      ["Numéro d'inventaire", 'Type', 'Modèle', 'Numéro de série', 'Site', 'État', 'Matricule', 'Détenteur', 'Depuis le', "Prêt jusqu'au", 'Motif de sortie'],
      ...parc.map((m) => [m.inventaire, m.type_libelle, m.modele, m.numero_serie, m.site_nom, ETATS[m.etat], m.matricule, nomDetenteur(m), dateFr(m.du), dateFr(m.date_fin), m.motif_sortie]),
    ]));
  });

  app.get('/materiel/nouveau', exigerAuth, gerer, (req, res) => {
    const types = listerTypes({ actifs: true });
    const sites = listerSites().map((s) => ({ id: s.id, libelle: s.nom }));
    const ajoute = materielParId(nombre(req.query.ajoute));
    res.send(
      page(req, 'Ajouter un matériel',
        `${ajoute ? bandeauOk(`${nomMateriel(ajoute)}, ${ajoute.inventaire}, est au parc.`) : ''}
        ${types.length ? '' : '<div class="vide">Déclarez d\'abord un type de matériel dans l\'administration.</div>'}
        <form method="post" action="/materiel" class="carte formulaire"${types.length ? '' : ' hidden'}>
          <div class="grille2">
            <div><label for="inventaire">Numéro d'inventaire</label><input id="inventaire" name="inventaire" required maxlength="60" autocomplete="off" autofocus placeholder="Tapez ou scannez l'étiquette"></div>
            <div><label for="typeId">Type</label><select id="typeId" name="typeId" required>${options(types, ajoute?.type_id)}</select></div>
            <div><label for="modele">Modèle</label><input id="modele" name="modele" maxlength="200" value="${echap(ajoute?.modele ?? '')}" placeholder="ex. Latitude 5450"></div>
            <div><label for="numero_serie">Numéro de série <span class="opt">(facultatif)</span></label><input id="numero_serie" name="numero_serie" maxlength="100" autocomplete="off"></div>
            ${sites.length ? `<div><label for="siteId">Site</label><select id="siteId" name="siteId"><option value="">Non précisé</option>${options(sites, ajoute?.site_id)}</select></div>` : ''}
          </div>
          <details class="facultatif"><summary>Il est déjà entre les mains de quelqu'un</summary><div>${champsAgent({ requis: false })}</div></details>
          <div class="actions"><button class="btn btn-primary" type="submit">Ajouter au parc</button>
            <a class="btn btn-ghost" href="/materiel">Retour au matériel</a></div>
        </form>${scriptAgent(req)}`),
    );
  });

  app.post('/materiel', exigerAuth, gerer, (req, res) => {
    const b = req.body;
    let id;
    try {
      id = transaction(() => {
        const n = creerMateriel(qui(req), { inventaire: b.inventaire, typeId: nombre(b.typeId), modele: b.modele, numeroSerie: b.numero_serie, siteId: nombre(b.siteId) });
        if (String(b.matricule ?? '').trim()) attribuer(qui(req), n, { agent: { matricule: b.matricule, nom: b.nom, prenom: b.prenom } });
        return n;
      });
    } catch (e) {
      return res.status(400).send(pageErreur(req, 'Matériel non ajouté', e.message, '/materiel/nouveau'));
    }
    res.redirect(`/materiel/nouveau?ajoute=${id}`);
  });

  // --- Signaler un problème : ouvert à tout agent -----------------------------------
  app.get('/materiel/signaler', exigerAuth, exigerDroit('habilitation:creer'), (req, res) => {
    const u = req.session.utilisateur;
    if (!materielActif()) return res.redirect('/');
    const miens = materielsDeAgent(u.matricule);
    const vise = nombre(req.query.id);
    const autre = !miens.length;
    const pannes = interventionsActives();
    const raisons = Object.entries(RAISONS).filter(([cle]) => !pannes || cle === 'perte' || cle === 'vol');
    res.send(
      page(req, pannes ? 'Un appareil perdu ou volé' : 'Un problème avec votre matériel',
        `<form method="post" action="/materiel/signaler" class="carte formulaire">
          <fieldset class="etape-form"><legend>Quel matériel ?</legend>
            ${miens.length ? `<div class="radios">${miens.map((m, i) => `<label class="radio"><input type="radio" name="materiel" value="${m.id}" required${m.id === vise || (!vise && miens.length === 1 && i === 0) ? ' checked' : ''}>
                <span>${echap(nomMateriel(m))} <span class="mat">${echap(m.inventaire)}</span></span></label>`).join('')}
              <label class="radio"><input type="radio" name="materiel" value="autre"> Un autre, absent de la liste</label></div>`
              : '<input type="hidden" name="materiel" value="autre">'}
            <div id="bloc-type"><label for="typeId">Type de matériel</label>
              <select id="typeId" name="typeId"${autre ? ' required' : ''}><option value="">Choisir</option>${options(listerTypes({ actifs: true }))}</select></div>
          </fieldset>
          <fieldset class="etape-form"><legend>Que s'est-il passé ?</legend>
            <div class="radios">${raisons.map(([cle, l]) => `<label class="radio"><input type="radio" name="raison" value="${cle}" required> ${echap(l)}</label>`).join('')}</div>
            <div class="bandeau b-warn" id="alerte-perte" style="margin:16px 0 0" hidden>${ICONES.alerte}<span>Un appareil perdu ou volé peut donner accès à des données de patients.
              Prévenez aussi votre cadre tout de suite, sans attendre la réponse à cette demande.</span></div>
            <label for="commentaire">Précisions <span class="opt">(facultatif)</span></label>
            <textarea id="commentaire" name="commentaire" maxlength="2000" placeholder="${pannes ? 'Où et quand vous l\'avez vu pour la dernière fois' : 'Le message affiché, le numéro sur l\'étiquette, l\'endroit où se trouve l\'appareil…'}"></textarea>
          </fieldset>
          ${identite(req)}
          <div class="actions"><button class="btn btn-primary" type="submit">Envoyer</button><a class="btn btn-ghost" href="/">Annuler</a></div>
        </form>
        <script nonce="${req.nonce}">(function(){
          var bloc=document.getElementById('bloc-type'),type=document.getElementById('typeId'),alerte=document.getElementById('alerte-perte');
          function maj(){
            var m=document.querySelector('input[name=materiel]:checked')||document.querySelector('input[name=materiel][type=hidden]'),
                r=document.querySelector('input[name=raison]:checked'),autre=!!m&&m.value==='autre';
            bloc.hidden=!autre;type.required=autre;alerte.hidden=!r||(r.value!=='perte'&&r.value!=='vol');}
          document.querySelectorAll('input[type=radio]').forEach(function(x){x.addEventListener('change',maj);});maj();})();</script>`),
    );
  });

  app.post('/materiel/signaler', exigerAuth, exigerDroit('habilitation:creer'), (req, res) => {
    const u = req.session.utilisateur;
    let d;
    try {
      d = creerDemandeMateriel(u.login, {
        agent: { matricule: u.matricule, nom: u.nom, prenom: '', email: u.email },
        materielId: nombre(req.body.materiel) || null,
        typeId: nombre(req.body.typeId),
        raison: String(req.body.raison ?? '') || 'inconnue',
        commentaire: req.body.commentaire,
        demandeur: u.nom,
      });
    } catch (e) {
      return res.status(400).send(pageErreur(req, 'Signalement impossible', e.message, '/materiel/signaler'));
    }
    prevenirGestionnaires(d);
    res.redirect('/mes-demandes?depose=1');
  });

  // --- Une demande de matériel --------------------------------------------------------
  app.get('/materiel/demandes/:id', exigerAuth, (req, res) => {
    const u = req.session.utilisateur;
    const d = demandeMaterielParId(nombre(req.params.id));
    if (!d) return res.status(404).send(pageErreur(req, 'Introuvable', 'Demande introuvable.', '/mes-demandes'));
    if (!peut(u.role, 'materiel:lire') && d.cree_par !== u.login && (!u.matricule || d.matricule !== u.matricule)) {
      return res.status(403).send(pageErreur(req, 'Accès refusé', 'Cette demande ne vous concerne pas.', '/mes-demandes'));
    }
    const nomDe = nomsActeurs();
    res.send(
      page(req, `Demande de matériel n° ${d.id}`,
        `<p><span class="tag t-${echap(d.statut)}" style="white-space:normal">${echap(etapeMateriel(d, { nomDe }))}</span></p>
        ${detailsDemande(d, nomDe)}
        ${peut(u.role, 'materiel:lire') ? historiqueReplie('demande_materiel', d.id, nomDe) : ''}`,
        d.statut === 'demandee' && peut(u.role, 'materiel:gerer') ? `<a class="btn btn-primary" href="/traiter/materiel/${d.id}">Traiter</a>` : '',
        { h1: objetDemande(d) }),
    );
  });

  const GESTES = {
    remettre: (acteur, id, b) => honorerDemande(acteur, id, { inventaire: b.inventaire, modele: b.modele, numeroSerie: b.numero_serie }),
    regler: (acteur, id, b) => reglerDemande(acteur, id, { motif: b.motif }),
    refuser: (acteur, id, b) => refuserDemandeMateriel(acteur, id, { motif: b.motif }),
    prendre: (acteur, id) => { prendreDemande(acteur, id); },
    rendre: (acteur, id) => { prendreDemande(acteur, id, { lacher: true }); },
  };
  app.post('/materiel/demandes/:id/:geste', exigerAuth, gerer, (req, res, next) => {
    const geste = Object.hasOwn(GESTES, String(req.params.geste)) ? GESTES[String(req.params.geste)] : null;
    if (!geste) return next();
    const id = nombre(req.params.id);
    const retour = cheminSur(req.body.retour, '/traiter');
    try {
      const d = geste(qui(req), id, req.body);
      if (d) {
        prevenirDemandeur(d);
        suivreRemplacement(qui(req), d, d.statut === 'remise' ? `Appareil remplacé par ${d.remis_inventaire}.` : d.reponse);
      }
    } catch (e) {
      return res.status(400).send(pageErreur(req, 'Action impossible', e.message, demandeMaterielParId(id)?.statut === 'demandee' ? `/traiter/materiel/${id}` : '/traiter'));
    }
    res.redirect(retour);
  });

  // --- La fiche d'un matériel -----------------------------------------------------------
  app.get('/materiel/:id', exigerAuth, lire, (req, res) => {
    const m = materielParId(nombre(req.params.id));
    if (!m) return res.status(404).send(pageErreur(req, 'Introuvable', 'Matériel introuvable.', '/materiel'));
    if (!m.attribuable) return res.redirect(`/equipements/${m.id}`);
    const gerant = peut(req.session.utilisateur.role, 'materiel:gerer');
    const nomDe = nomsActeurs();
    const retard = m.date_fin && m.date_fin < new Date().toISOString().slice(0, 10);
    const geste = (etat, libelle, { classe = 'btn', motif = '', requis = false } = {}) =>
      `<form method="post" action="/materiel/${m.id}/etat" class="ligne-motif"><input type="hidden" name="etat" value="${etat}">
        ${motif ? `<input name="motif" maxlength="300"${requis ? ' required' : ''} placeholder="${motif}" aria-label="${libelle} : ${requis ? 'motif' : 'motif, facultatif'}">` : ''}
        <button class="${classe}">${libelle}</button></form>`;
    const sortir = `<details><summary>Sortir du parc</summary>${geste('sorti', 'Sortir du parc', { classe: 'btn btn-danger', motif: 'ex. don, destruction, perte', requis: true })}</details>`;

    const bloc = m.attribution_id
      ? `<div class="detenteur"><div>
            <div class="libelle">Détenu par</div>
            <div class="grand">${echap(nomDetenteur(m))}</div>
            <div class="dates">Depuis le ${echap(dateFr(m.du))}${m.date_fin ? `, prêt jusqu'au ${echap(dateFr(m.date_fin))}` : ''}</div>
          </div></div>
          ${m.retour_demande_le || retard ? `<div class="bandeau b-warn">${ICONES.alerte}<div><div class="t">À récupérer</div>
            <div class="d">${echap(m.attributions[0]?.retour_motif || 'La date de fin du prêt est passée.')}</div></div></div>` : ''}
          ${gerant ? `<section class="decision" aria-labelledby="reprendre"><h2 id="reprendre">Reprendre ce matériel</h2>
            <p>L'attribution se ferme à la date du jour.</p>
            ${geste('stock', 'Remettre en stock', { classe: 'btn btn-primary', motif: 'Motif, facultatif' })}
            <details><summary>L'envoyer en réparation</summary>${geste('reparation', 'Envoyer en réparation', { motif: 'La panne constatée' })}</details>
            ${sortir}</section>` : ''}`
      : m.etat === 'stock' && gerant
        ? `<form method="post" action="/materiel/${m.id}/attribuer" class="decision" aria-labelledby="remettre"><h2 id="remettre">Remettre ce matériel</h2>
            ${champsAgent({ requis: false })}
            <div class="champs">
              ${listerUfs().length ? `<div><label for="ufId">Ou à un service <span class="opt">(matériel partagé)</span></label><select id="ufId" name="ufId"><option value="">Non</option>${options(listerUfs().map((x) => ({ id: x.id, libelle: `${x.code} ${x.libelle}` })))}</select></div>` : ''}
              <div><label for="date_fin">Prêt jusqu'au <span class="opt">(facultatif)</span></label><input id="date_fin" name="date_fin" type="date"></div>
              <div><label for="motif">Motif <span class="opt">(facultatif)</span></label><input id="motif" name="motif" maxlength="300" placeholder="ex. prise de poste"></div>
            </div><button class="btn btn-primary" type="submit">Remettre</button></form>
            <div class="decision calme"><div class="gestes">${geste('reparation', 'Envoyer en réparation')}</div>${sortir}</div>
            ${scriptAgent(req)}`
        : m.etat === 'reparation' && gerant
          ? `<section class="decision" aria-labelledby="repare"><h2 id="repare">En réparation</h2>${geste('stock', 'Réparé, remettre en stock', { classe: 'btn btn-primary' })}${sortir}</section>`
          : m.etat === 'sorti' ? `<div class="bandeau"><span>Sorti du parc : ${echap(m.motif_sortie)}</span></div>` : '';

    const frise = m.attributions.map((t) => `<li${t.au ? '' : ' class="courant"'}>
        <div class="t">${echap(nomDetenteur(t))}</div>
        <div class="m">${t.au ? `Du ${echap(dateFr(t.du))} au ${echap(dateFr(t.au))}` : `Depuis le ${echap(dateFr(t.du))}`}, remis par ${echap(nomDe(t.remis_par))}</div>
        ${t.remplace_id ? `<div class="m">${echap(t.motif)} (<a href="/materiel/${t.remplace_id}">voir ${echap(t.remplace_inventaire)}</a>)</div>` : t.motif ? `<div class="m">${echap(t.motif)}</div>` : ''}
        ${t.motif_retour ? `<div class="m">Rendu : ${echap(t.motif_retour)}</div>` : ''}</li>`).join('');

    res.send(
      page(req, `${nomMateriel(m)} ${m.inventaire}`,
        `${bloc}
        ${m.remplacePar ? `<div class="bandeau"><span>Remplacé le ${echap(dateFr(m.remplacePar.du))} par <a href="/materiel/${m.remplacePar.id}">${echap(m.remplacePar.inventaire)}</a>.</span></div>` : ''}
        <div class="bloc"><div class="bloc-tete"><h2>Entre quelles mains il est passé</h2></div>
          ${frise ? `<ol class="frise">${frise}</ol>` : '<div class="vide">Ce matériel n\'a encore été remis à personne.</div>'}</div>
        ${historiqueReplie('materiel', m.id, nomDe)}`,
        m.etat === 'sorti' ? '' : `<a class="btn btn-ghost" href="/etiquettes/materiel?numero=${encodeURIComponent(m.inventaire)}">Étiquette</a>`,
        {
          h1: nomMateriel(m),
          sous: `<span class="mono">${echap(m.inventaire)}</span>${m.numero_serie ? `, série <span class="mono">${echap(m.numero_serie)}</span>` : ''}${m.site_nom ? `, ${echap(m.site_nom)}` : ''} ${tagEtat(m.etat)}${m.equipe_id ? ` <a href="/equipements/${m.id}">Entretien et registre</a>` : ''}`,
        }),
    );
  });

  app.post('/materiel/:id/:geste', exigerAuth, gerer, (req, res, next) => {
    const id = nombre(req.params.id);
    const b = req.body;
    try {
      if (req.params.geste === 'attribuer') {
        const agent = String(b.matricule ?? '').trim() ? { matricule: b.matricule, nom: b.nom, prenom: b.prenom } : null;
        if (agent && !agentParMatricule(agent.matricule) && !String(agent.nom ?? '').trim()) throw new Error('Agent inconnu : choisissez-le dans la liste, ou indiquez son nom.');
        attribuer(qui(req), id, { agent, ufId: nombre(b.ufId), motif: b.motif, dateFin: b.date_fin });
      } else if (req.params.geste === 'etat') {
        changerEtat(qui(req), id, { etat: String(b.etat ?? ''), motif: b.motif });
      } else return next();
    } catch (e) {
      return res.status(400).send(pageErreur(req, 'Action impossible', e.message, `/materiel/${id}`));
    }
    res.redirect(cheminSur(b.retour, `/materiel/${id}`));
  });
}
