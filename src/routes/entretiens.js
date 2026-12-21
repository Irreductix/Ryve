// Entretiens : ce qui est à faire, coché d'un coup avec un seul compte rendu, et ce qui revient tout seul.

import { exigerAuth } from '../roles.js';
import { equipesDe } from '../equipes.js';
import { equipesLues, typesEntretenus } from '../equipements.js';
import {
  UNITES, periode, listerPlans, planParId, creerPlan, modifierPlan, listerEcheances, compterEcheances, faireEntretiens, ajouterPeriode,
} from '../preventif.js';
import { aujourdhui } from '../registre.js';
import { fichierCsv } from '../csv.js';
import { tracer } from '../audit.js';
import { echap, ICONES, page, pageErreur, bandeauOk, dateFr, pluriel } from '../ui.js';
import { nombre } from './outils.js';
import { lecture, ecriture, puceEcheance, puceCriticite, choix, champsCompteRendu, champsEnPlus, recevoirPiece, pieceDe } from './equipements.js';

const VUES = { retard: 'En retard', mois: 'Dans le mois', trimestre: 'Dans les trois mois', tout: 'Tout' };
const LIMITE = 300;

export function monter(app, { verifierCsrf }) {
  const qui = (req) => req.session.utilisateur.login;
  const lire = [exigerAuth, lecture];
  const ecrire = [exigerAuth, ecriture];

  const bornes = (vue) => {
    const jour = aujourdhui();
    return { retard: { avant: jour }, mois: { avant: ajouterPeriode(jour, 31, 'jour') }, trimestre: { avant: ajouterPeriode(jour, 92, 'jour') } }[vue] ?? {};
  };
  const criteres = (req) => ({
    equipes: equipesLues(req.session.utilisateur), typeId: nombre(req.query.type), planId: nombre(req.query.plan), q: String(req.query.q ?? '').slice(0, 100),
  });
  const vueDe = (req, c) => (Object.hasOwn(VUES, String(req.query.vue)) ? String(req.query.vue) : compterEcheances({ ...c, ...bornes('retard') }) ? 'retard' : 'mois');

  app.get('/entretiens', lire, (req, res) => {
    const u = req.session.utilisateur;
    const c = criteres(req);
    const vue = vueDe(req, c);
    const miennes = equipesDe(u);
    const lignes = listerEcheances({ ...c, ...bornes(vue), limite: LIMITE });
    const total = compterEcheances({ ...c, ...bornes(vue) });
    const agit = lignes.some((e) => miennes.includes(e.equipe_id));
    const types = typesEntretenus(c.equipes);
    const adresse = (v, chemin = '/entretiens') => `${chemin}?${echap(new URLSearchParams(Object.entries({ vue: v, type: c.typeId || '', plan: c.planId || '', q: c.q }).filter(([, x]) => x).map(([k, x]) => [k, String(x)])).toString())}`;
    const consignes = new Map(lignes.filter((e) => e.consignes).map((e) => [e.plan_id, e]));
    const table = `<div class="bloc"><table class="pile"><caption>Entretiens à faire</caption><thead><tr>${agit ? '<th scope="col"><span class="sr">Fait</span></th>' : ''}<th scope="col">Équipement</th><th scope="col">Où</th><th scope="col">Entretien</th><th scope="col">Prévu le</th></tr></thead>
        <tbody>${lignes.map((e) => `<tr>${agit ? `<td class="coche-ligne">${miennes.includes(e.equipe_id) ? `<input type="checkbox" class="case" name="fait" value="${e.plan_id}-${e.id}" aria-label="${echap(`${e.plan}, ${e.inventaire}`)}">` : ''}</td>` : ''}
          <td><a class="nom" href="/equipements/${e.id}">${echap([e.type_libelle, e.marque, e.modele].filter(Boolean).join(' '))}</a><span class="sous mono">${echap(e.inventaire)}</span></td>
          <td>${e.lieu ? echap(e.lieu) : '<span class="rien">Lieu inconnu</span>'}${e.service ? `<span class="sous">${echap(e.service)}</span>` : ''}</td>
          <td>${echap(e.plan)}<span class="sous">${periode(e)}${e.dernier ? `, dernier le ${echap(dateFr(e.dernier))}` : ''}</span></td>
          <td data-l="Prévu le">${puceEcheance(e.prochaine)} ${e.reglementaire ? '<span class="puce p-neutre">réglementaire</span>' : ''} ${puceCriticite(e.criticite)} ${e.etat === 'reparation' ? '<span class="puce p-attente">à l\'arrêt</span>' : ''}</td></tr>`).join('')}</tbody></table>
        <div class="bloc-pied">${pluriel(total, 'entretien')}${total > LIMITE ? `, les ${LIMITE} premiers sont affichés : précisez le type` : ''} <a href="${adresse(vue, '/entretiens/export.csv')}">Exporter la tournée</a></div></div>`;
    res.send(page(req, 'Entretiens',
      `${nombre(req.query.faits) ? bandeauOk(`${pluriel(nombre(req.query.faits), 'entretien')} au registre. Les prochaines dates sont calculées.`) : ''}
      <div class="chiffres">${Object.entries(VUES).map(([cle, l]) => { const n = compterEcheances({ ...c, ...bornes(cle) }); return `<a class="chiffre${cle === 'retard' && n ? ' alerte' : ''}" href="${adresse(cle)}"${cle === vue ? ' aria-current="true"' : ''}><div class="t">${l}</div><div class="v">${n}</div></a>`; }).join('')}</div>
      <form method="get" action="/entretiens" class="filtres"><input type="hidden" name="vue" value="${vue}">${c.planId ? `<input type="hidden" name="plan" value="${c.planId}">` : ''}
        <div style="flex:1 1 260px"><label for="q">Rechercher</label><input id="q" name="q" type="search" value="${echap(c.q)}" placeholder="Numéro, lieu, service, entretien"></div>
        <div><label for="type">Type</label><select id="type" name="type"><option value="">Tous</option>${choix(types, c.typeId)}</select></div>
        <button class="btn" type="submit">${ICONES.loupe}Rechercher</button></form>
      ${!lignes.length ? `<div class="vide">${vue === 'retard' ? 'Rien en retard.' : 'Aucun entretien prévu sur cette période.'} ${listerPlans({ equipes: c.equipes }).length ? '' : miennes.length ? '<a href="/entretiens/prevus">Prévoir un premier entretien</a>' : ''}</div>`
        : !agit ? table : `<form method="post" action="/entretiens/faits" enctype="multipart/form-data"><input type="hidden" name="vue" value="${vue}">
        ${consignes.size ? [...consignes.values()].map((e) => `<details class="bloc"><summary class="bloc-tete"><h2>Marche à suivre : ${echap(e.plan)}</h2></summary><div style="padding:16px 20px;white-space:pre-wrap">${echap(e.consignes)}</div></details>`).join('') : ''}
        ${table}
        <section class="decision" aria-labelledby="rendre"><h2 id="rendre">Compte rendu <span id="combien"></span></h2>
          <p>Cochez les équipements faits : un seul compte rendu, une ligne au registre de chacun.</p>
          <label for="texte">Ce qui a été fait <span class="opt">(facultatif)</span></label><textarea id="texte" name="texte" maxlength="2000" placeholder="Vide : « entretien fait »"></textarea>
          <div class="champs">${champsCompteRendu(u.nom)}</div>
          <label class="coche"><input type="checkbox" name="arreter" value="1" checked> Si c'est non conforme, mettre ces équipements à l'arrêt</label>
          ${champsEnPlus('Le rapport, pour tous les équipements cochés')}
          <div class="actions"><button class="btn btn-primary" type="submit">Enregistrer</button></div></section></form>
        <script nonce="${req.nonce}">(function(){var n=document.getElementById('combien'),t=[].slice.call(document.querySelectorAll('.case'));
          function maj(){var c=t.filter(function(x){return x.checked;}).length;n.textContent=c?'pour '+c+' équipement'+(c>1?'s':''):'';}
          t.forEach(function(x){x.addEventListener('change',maj);});maj();})();</script>`}`,
      '<a class="btn btn-ghost" href="/entretiens/prevus">Entretiens périodiques</a>'));
  });

  app.get('/entretiens/export.csv', lire, (req, res) => {
    const c = criteres(req);
    const lignes = listerEcheances({ ...c, ...bornes(vueDe(req, c)), limite: 1000000 });
    tracer(qui(req), 'equipement:exporter', { details: { entretiens: lignes.length } });
    res.type('text/csv; charset=utf-8').attachment(`entretiens-${aujourdhui()}.csv`).send(fichierCsv([
      ['Prévu le', 'Inventaire', 'Type', 'Marque', 'Modèle', 'Lieu', 'Service', 'Entretien', 'Réglementaire', 'Dernier'],
      ...lignes.map((e) => [dateFr(e.prochaine), e.inventaire, e.type_libelle, e.marque, e.modele, e.lieu, e.service, e.plan, e.reglementaire ? 'oui' : 'non', dateFr(e.dernier)]),
    ]));
  });

  app.post('/entretiens/faits', ecrire, recevoirPiece(() => '/entretiens'), verifierCsrf, (req, res) => {
    const b = req.body;
    const vue = Object.hasOwn(VUES, String(b.vue)) ? b.vue : 'retard';
    try {
      const faits = faireEntretiens(qui(req), [].concat(b.fait ?? []).map(String), { ...b, arreter: b.arreter === '1', equipes: equipesDe(req.session.utilisateur), piece: pieceDe(req) });
      res.redirect(`/entretiens?vue=${vue}&faits=${faits.length}`);
    } catch (e) {
      res.status(400).send(pageErreur(req, 'Rien n\'a été enregistré', e.message, `/entretiens?vue=${vue}`));
    }
  });

  // --- Entretiens périodiques -------------------------------------------------------------------
  const champsPlan = (p = null) => `<div class="grille2">
      <div><label for="libelle">Nom</label><input id="libelle" name="libelle" required maxlength="120" value="${echap(p?.libelle ?? '')}" placeholder="ex. Contrôle de sécurité électrique"></div>
      <div><label for="nature">Nature</label><select id="nature" name="nature"><option value="entretien">Entretien</option><option value="controle"${p?.nature === 'controle' ? ' selected' : ''}>Contrôle, avec un résultat à donner</option></select></div>
      <div><label for="tousLes">Tous les</label><input id="tousLes" name="tousLes" type="number" required min="1" max="520" value="${p?.tous_les ?? 12}"></div>
      <div><label for="unite">Unité</label><select id="unite" name="unite">${Object.entries(UNITES).map(([c, l]) => `<option value="${c}"${c === (p?.unite ?? 'mois') ? ' selected' : ''}>${l}</option>`).join('')}</select></div></div>
    <label class="coche"><input type="checkbox" name="reglementaire" value="1"${p?.reglementaire ? ' checked' : ''}> C'est une obligation réglementaire</label>
    <label for="consignes">Marche à suivre <span class="opt">(facultatif)</span></label><textarea id="consignes" name="consignes" maxlength="4000" placeholder="Ce que le technicien doit vérifier, étape par étape">${echap(p?.consignes ?? '')}</textarea>`;

  app.get('/entretiens/prevus', lire, (req, res) => {
    const u = req.session.utilisateur;
    const plans = listerPlans({ equipes: equipesLues(u) });
    const miennes = equipesDe(u);
    const types = typesEntretenus(miennes);
    res.send(page(req, 'Entretiens périodiques',
      `<p class="aide">Un entretien se prévoit une fois, pour tout un type d'équipement. Ryve tient la date de chacun, et un nouvel appareil en hérite dès son arrivée.</p>
      ${plans.length ? `<div class="bloc"><table><caption>Entretiens périodiques</caption><thead><tr><th scope="col">Entretien</th><th scope="col">Pour</th><th scope="col">Tous les</th><th scope="col">Équipements</th><th scope="col"><span class="sr">Action</span></th></tr></thead>
        <tbody>${plans.map((p) => `<tr><td><b>${echap(p.libelle)}</b>${p.reglementaire ? '<span class="sous">réglementaire</span>' : ''}${p.actif ? '' : ' <span class="puce p-neutre">suspendu</span>'}</td><td>${echap(p.type_libelle)}<span class="sous">${echap(p.equipe)}</span></td><td>${p.tous_les} ${UNITES[p.unite]}</td>
          <td class="num"><a href="/entretiens?vue=tout&amp;plan=${p.id}">${p.nb}</a></td><td class="acts">${miennes.includes(p.equipe_id) ? `<a class="btn btn-petit" href="/entretiens/prevus/${p.id}">Modifier<span class="sr"> ${echap(p.libelle)}</span></a>` : ''}</td></tr>`).join('')}</tbody></table></div>`
        : '<div class="vide">Aucun entretien périodique pour l\'instant.</div>'}
      ${types.length ? `<form method="post" action="/entretiens/prevus" class="carte formulaire" style="margin-top:22px"><h2>Prévoir un entretien</h2>
        <label for="typeId">Pour quels équipements</label><select id="typeId" name="typeId" required>${types.map((t) => `<option value="${t.id}">${echap(t.libelle)} (${t.nb})</option>`).join('')}</select>
        ${champsPlan()}
        <div class="grille2"><div><label for="premiere">Première date <span class="opt">(vide : calculée sur la mise en service)</span></label><input id="premiere" name="premiere" type="date"></div>
          <div><label for="etalerMois">Étaler les dates sur <span class="opt">(nombre de mois, 0 : non)</span></label><input id="etalerMois" name="etalerMois" type="number" min="0" max="60" value="0"></div></div>
        <div class="actions"><button class="btn btn-primary" type="submit">Prévoir</button></div></form>` : miennes.length ? '<p class="aide"><a href="/equipements">Ajoutez d\'abord des équipements</a>.</p>' : ''}`));
  });
  const plan = (req) => {
    const p = planParId(nombre(req.params.id));
    return p && equipesDe(req.session.utilisateur).includes(p.equipe_id) ? p : null;
  };
  const geste = (chemin, retour, fn) => app.post(chemin, ecrire, (req, res) => {
    try {
      fn(req);
      res.redirect('/entretiens/prevus');
    } catch (e) {
      res.status(400).send(pageErreur(req, 'Entretien non enregistré', e.message, retour(req)));
    }
  });
  geste('/entretiens/prevus', () => '/entretiens/prevus', (req) => {
    const b = req.body;
    if (!typesEntretenus(equipesDe(req.session.utilisateur)).some((t) => t.id === nombre(b.typeId))) throw new Error("Choisissez un type d'équipement de votre équipe.");
    creerPlan(qui(req), { ...b, typeId: nombre(b.typeId), materielId: 0, inscrits: true, reglementaire: b.reglementaire === '1' });
  });
  app.get('/entretiens/prevus/:id', ecrire, (req, res) => {
    const p = plan(req);
    if (!p) return res.status(404).send(pageErreur(req, 'Introuvable', 'Entretien introuvable.', '/entretiens/prevus'));
    res.send(page(req, `Modifier : ${p.libelle}`, `<form method="post" action="/entretiens/prevus/${p.id}" class="carte formulaire"><p class="aide">Pour : <b>${echap(p.type_libelle)}</b>, ${pluriel(p.nb, 'équipement')}. Changer la fréquence recalcule les dates de ceux qui ont déjà été entretenus.</p>
        ${champsPlan(p)}<label class="coche"><input type="checkbox" name="actif" value="1"${p.actif ? ' checked' : ''}> En vigueur</label>
        <div class="actions"><button class="btn btn-primary" type="submit">Enregistrer</button><a class="btn btn-ghost" href="/entretiens/prevus">Retour</a></div></form>`));
  });
  geste('/entretiens/prevus/:id', (req) => `/entretiens/prevus/${nombre(req.params.id)}`, (req) => {
    const p = plan(req);
    if (!p) throw new Error('Entretien introuvable.');
    modifierPlan(qui(req), p.id, { ...req.body, reglementaire: req.body.reglementaire === '1', actif: req.body.actif === '1' });
  });
}
