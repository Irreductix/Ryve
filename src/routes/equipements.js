// Équipements : le parc d'une équipe, la fiche de chaque appareil et son registre.

import fs from 'node:fs';

import { exigerAuth, peut } from '../roles.js';
import { listerUfs } from '../habilitations.js';
import { nomsActeurs } from '../administration.js';
import { listerEquipes, equipesDe } from '../equipes.js';
import {
  CRITICITES, equipesLues, entretient, typesEntretenus, listerEquipements, compterEquipements, equipementParId, nomEquipement, enregistrerEquipement, deplacer, parEtiquette,
} from '../equipements.js';
import { NATURES, RESULTATS, SERVICE, consigner, operationsDe, changerService, joindre, documentParId, aujourdhui } from '../registre.js';
import { listerEcheances, compterEcheances, listerPlans, suivreEquipement, periode, faireEntretiens } from '../preventif.js';
import { listerContrats, etatContrat, piecesUtilisees } from '../contrats.js';
import { listerInterventions, titreIntervention } from '../interventions.js';
import { cheminPreuve, verifierIntegrite, EXTENSIONS_ACCEPTEES } from '../preuves.js';
import { compterLieux } from '../lieux.js';
import { transaction } from '../db.js';
import { tracer } from '../audit.js';
import { fichierCsv } from '../csv.js';
import { config } from '../config.js';
import { echap, ICONES, page, pageErreur, item, bandeauOk, dateFr, pluriel } from '../ui.js';
import { nombre, upload } from './outils.js';
import { historiqueReplie } from './materiel.js';

const PAR_PAGE = 50;

export const tagService = (m) => `<span class="tag ${m.etat === 'reparation' ? 'e-reparation' : m.etat === 'sorti' ? 'e-sorti' : 'e-stock'}">${SERVICE[m.etat]}</span>`;
export const puceCriticite = (n) => (n === 2 ? '<span class="puce p-danger">vitale</span>' : n === 1 ? '<span class="puce p-neutre">importante</span>' : '');
export const puceEcheance = (date) => (!date ? '' : date < aujourdhui() ? `<span class="puce p-anomalie">en retard depuis le ${echap(dateFr(date))}</span>` : `<span class="num">${echap(dateFr(date))}</span>`);
export const euros = (n) => `${Number(n).toLocaleString('fr-FR', { minimumFractionDigits: 2, maximumFractionDigits: 2 })} €`;
export const choix = (liste, courant = 0) => liste.map((x) => `<option value="${x.id}"${x.id === courant ? ' selected' : ''}>${echap(x.libelle)}</option>`).join('');

// Les équipes où l'on peut écrire. Une seule : elle n'est pas demandée.
export const mesEquipes = (u) => { const ids = equipesDe(u); return listerEquipes().filter((e) => ids.includes(e.id)); };
export const champEquipe = (equipes, courante = 0) => (equipes.length === 1
  ? `<input type="hidden" name="equipeId" value="${equipes[0].id}">`
  : `<div><label for="equipeId">Équipe</label><select id="equipeId" name="equipeId" required>${choix(equipes, courante)}</select></div>`);
export const equipeChoisie = (u, v) => {
  const id = nombre(v);
  if (!entretient(u, id)) throw new Error('Choisissez une de vos équipes.');
  return id;
};
// Le parc se lit, l'équipe l'écrit ; les autres n'en savent rien.
export const lecture = (req, res, next) => (equipesLues(req.session.utilisateur).length ? next()
  : res.status(403).send(pageErreur(req, 'Accès refusé', "Vous ne faites partie d'aucune équipe technique.")));
export const ecriture = (req, res, next) => (equipesDe(req.session.utilisateur).length ? next()
  : res.status(403).send(pageErreur(req, 'Accès refusé', "Seule l'équipe qui entretient peut faire cela.")));

// Qui appeler avant de démonter quoi que ce soit : la garantie, puis le contrat.
export function quiAppeler(m) {
  const jour = aujourdhui();
  if (m.garantie_fin && m.garantie_fin >= jour) return { titre: `Sous garantie jusqu'au ${dateFr(m.garantie_fin)}`, detail: m.fournisseur ? `Fournisseur : ${m.fournisseur}` : 'Fournisseur non précisé', actif: true };
  if (m.contrat_id && (!m.contrat_fin || m.contrat_fin >= jour)) {
    return { titre: `Sous contrat : ${m.prestataire}`, detail: [m.contrat_telephone, m.contrat_numero && `contrat ${m.contrat_numero}`, m.contrat_couverture].filter(Boolean).join(', '), actif: true };
  }
  return { titre: 'Ni garantie ni contrat en cours', detail: m.contrat_id ? `Le contrat ${m.prestataire} est terminé depuis le ${dateFr(m.contrat_fin)}.` : 'La réparation est à votre charge.', actif: false };
}

export const champsCompteRendu = (nom, { nature = '', resultat = true } = {}) => `
  ${nature === 'choisir' ? `<div><label for="nature">Nature</label><select id="nature" name="nature">${['reparation', 'entretien', 'controle', 'autre'].map((c) => `<option value="${c}">${NATURES[c]}</option>`).join('')}</select></div>` : ''}
  <div><label for="faitLe">Fait le</label><input id="faitLe" name="faitLe" type="date" required max="${aujourdhui()}" value="${aujourdhui()}"></div>
  <div><label for="intervenant">Par <span class="opt">(personne ou société)</span></label><input id="intervenant" name="intervenant" required maxlength="200" value="${echap(nom)}"></div>
  ${resultat ? `<div><label for="resultat">Résultat</label><select id="resultat" name="resultat"><option value="">Sans objet</option>${Object.entries(RESULTATS).map(([c, l]) => `<option value="${c}">${l}</option>`).join('')}</select></div>` : ''}`;
// Le reste est utile une fois sur dix : replié, pour que le geste courant tienne en trois champs.
export const champsEnPlus = (rapport = 'Rapport ou procès-verbal') => `<details><summary>Ajouter un rapport, un temps ou un coût</summary><div>
  ${champPiece(rapport)}<div class="champs"><div><label for="minutes">Temps passé <span class="opt">(minutes, facultatif)</span></label><input id="minutes" name="minutes" type="number" min="0" max="100000" inputmode="numeric"></div>
  <div><label for="cout">Coût <span class="opt">(euros, facultatif)</span></label><input id="cout" name="cout" maxlength="20" inputmode="decimal"></div></div></div></details>`;
const champPiece = (libelle) => `<label for="piece">${libelle} <span class="opt">(${EXTENSIONS_ACCEPTEES.join(', ')}, facultatif)</span></label>
  <input id="piece" type="file" name="piece" accept="${EXTENSIONS_ACCEPTEES.join(',')}">`;
export const recevoirPiece = (retour) => (req, res, next) => upload.single('piece')(req, res, (err) => (err
  ? res.status(400).send(pageErreur(req, 'Pièce refusée', err.code === 'LIMIT_FILE_SIZE' ? `Fichier trop volumineux (maximum ${Math.round(config.tailleMaxPreuve / 1048576)} Mo).` : err.message, retour(req))) : next()));
export const pieceDe = (req) => (req.file ? { tampon: req.file.buffer, nom: Buffer.from(req.file.originalname, 'latin1').toString('utf8') } : null);

const ligneRegistre = (o, nomDe) => `<tr><td class="num">${echap(dateFr(o.fait_le))}</td>
    <td>${NATURES[o.nature]}${o.plan ? `<span class="sous">${echap(o.plan)}</span>` : ''}</td>
    <td>${echap(o.texte)}${o.documents.map((d) => `<span class="sous"><a href="/equipements/documents/${d.id}">${echap(d.nom_origine)}</a></span>`).join('')}</td>
    <td>${echap(o.intervenant)}${o.saisi_par && nomDe(o.saisi_par) !== o.intervenant ? `<span class="sous">saisi par ${echap(nomDe(o.saisi_par))}</span>` : ''}</td>
    <td>${o.resultat ? `<span class="puce ${{ conforme: 'p-fait', reserve: 'p-attente', non_conforme: 'p-danger' }[o.resultat]}">${RESULTATS[o.resultat].toLowerCase()}</span>` : ''}</td></tr>`;
const tableRegistre = (operations, nomDe) => `<table><caption>Registre de l'équipement</caption><thead><tr><th scope="col">Fait le</th><th scope="col">Nature</th><th scope="col">Ce qui a été fait</th><th scope="col">Par</th><th scope="col">Résultat</th></tr></thead>
  <tbody>${operations.map((o) => ligneRegistre(o, nomDe)).join('')}</tbody></table>`;

function formulaire(u, m = null, { retour = '/equipements' } = {}) {
  const equipes = mesEquipes(u);
  const v = (x) => echap(x ?? '');
  const contrats = listerContrats(m ? [m.equipe_id] : equipes.map((e) => e.id), { clos: false });
  return `<form method="post" action="${m ? `/equipements/${m.id}/modifier` : '/equipements'}" class="carte formulaire">
    <fieldset class="etape-form"><legend>L'appareil</legend><div class="grille2">
      <div><label for="inventaire">Numéro d'inventaire</label><input id="inventaire" name="inventaire" required maxlength="60" autocomplete="off" value="${v(m?.inventaire)}" placeholder="Celui de l'étiquette"></div>
      <div><label for="type">Type</label><input id="type" name="type" required maxlength="80" autocomplete="off" list="types" value="${v(m?.type_libelle)}" placeholder="ex. Pousse-seringue">
        <datalist id="types">${typesEntretenus(m ? [m.equipe_id] : equipes.map((e) => e.id)).map((t) => `<option value="${echap(t.libelle)}"></option>`).join('')}</datalist></div>
      ${m ? '' : champEquipe(equipes)}
      <div><label for="marque">Marque</label><input id="marque" name="marque" maxlength="80" value="${v(m?.marque)}"></div>
      <div><label for="modele">Modèle</label><input id="modele" name="modele" maxlength="200" value="${v(m?.modele)}"></div>
      <div><label for="numeroSerie">Numéro de série <span class="opt">(facultatif)</span></label><input id="numeroSerie" name="numeroSerie" maxlength="100" value="${v(m?.numero_serie)}"></div>
      <div><label for="criticite">Importance pour les soins</label><select id="criticite" name="criticite">${CRITICITES.map((l, i) => `<option value="${i}"${i === (m?.criticite ?? 0) ? ' selected' : ''}>${l}</option>`).join('')}</select></div></div>
      <label class="coche"><input type="checkbox" name="obligation" value="1"${m?.obligation ? ' checked' : ''}> Soumis à une obligation de maintenance ou de contrôle</label></fieldset>
    <fieldset class="etape-form"><legend>Où il se trouve</legend><div class="grille2">
      <div><label for="lieu">Lieu</label><input id="lieu" name="lieu" maxlength="300" autocomplete="off" list="lieux" value="${v(m?.lieu)}" placeholder="${compterLieux() ? 'Un numéro de porte suffit' : 'Bâtiment, étage, porte'}"><datalist id="lieux"></datalist></div>
      <div><label for="ufId">Service <span class="opt">(facultatif)</span></label><select id="ufId" name="ufId"><option value="">Non précisé</option>${choix(listerUfs().map((x) => ({ id: x.id, libelle: `${x.code} ${x.libelle}` })), m?.uf_id)}</select></div></div></fieldset>
    <fieldset class="etape-form"><legend>Achat et contrat <span class="opt">(facultatif)</span></legend><div class="grille2">
      <div><label for="miseEnService">Mise en service</label><input id="miseEnService" name="miseEnService" type="date" value="${v(m?.mise_en_service)}"></div>
      <div><label for="garantieFin">Fin de garantie</label><input id="garantieFin" name="garantieFin" type="date" value="${v(m?.garantie_fin)}"></div>
      <div><label for="fournisseur">Fournisseur</label><input id="fournisseur" name="fournisseur" maxlength="120" value="${v(m?.fournisseur)}"></div>
      <div><label for="prix">Prix d'achat (euros)</label><input id="prix" name="prix" maxlength="20" inputmode="decimal" value="${v(m?.prix)}"></div>
      ${contrats.length ? `<div><label for="contratId">Contrat d'entretien</label><select id="contratId" name="contratId"><option value="">Aucun</option>${choix(contrats.map((c) => ({ id: c.id, libelle: `${c.libelle}, ${c.prestataire}` })), m?.contrat_id)}</select></div>` : ''}</div>
      <label for="note">Note</label><textarea id="note" name="note" maxlength="2000" placeholder="Ce qu'il faut savoir avant d'y toucher">${v(m?.note)}</textarea></fieldset>
    <div class="actions"><button class="btn btn-primary" type="submit">${m ? 'Enregistrer' : 'Ajouter'}</button><a class="btn btn-ghost" href="${retour}">Annuler</a></div></form>`;
}
export const scriptLieux = (req) => `<script nonce="${req.nonce}">(function(){var l=document.getElementById('lieu'),d=document.getElementById('lieux'),t;if(!l||!d)return;
  l.addEventListener('input',function(){clearTimeout(t);if(l.value.length<2)return;t=setTimeout(function(){fetch('/api/lieux?q='+encodeURIComponent(l.value)).then(function(r){return r.json();}).then(function(x){
    d.innerHTML='';x.lieux.forEach(function(n){var o=document.createElement('option');o.value=n;d.appendChild(o);});}).catch(function(){});},180);});})();</script>`;

export function monter(app, { verifierCsrf }) {
  const qui = (req) => req.session.utilisateur.login;
  const lire = [exigerAuth, lecture];
  const ecrire = [exigerAuth, ecriture];
  const accessible = (req) => {
    const m = equipementParId(nombre(req.params.id));
    return m && equipesLues(req.session.utilisateur).includes(m.equipe_id) ? m : null;
  };
  const absent = (req, res) => res.status(404).send(pageErreur(req, 'Introuvable', 'Équipement introuvable.', '/equipements'));

  const criteres = (req) => ({
    equipes: equipesLues(req.session.utilisateur), vue: ['arret', 'oublies', 'reforme'].includes(String(req.query.vue)) ? String(req.query.vue) : '',
    typeId: nombre(req.query.type), q: String(req.query.q ?? '').slice(0, 100),
  });

  app.get('/equipements', lire, (req, res) => {
    const u = req.session.utilisateur;
    const c = criteres(req);
    const { equipes, vue, q, typeId } = c;
    const p = nombre(req.query.page) || 1;
    // Une étiquette tapée ou scannée mène droit à la fiche.
    const exact = q && !vue && !typeId && !req.query.page ? parEtiquette(q) : null;
    if (exact && equipes.includes(equipementParId(exact.id)?.equipe_id)) return res.redirect(`/equipements/${exact.id}`);
    const total = compterEquipements(c);
    const parc = listerEquipements({ ...c, limite: PAR_PAGE, offset: (p - 1) * PAR_PAGE });
    const types = typesEntretenus(equipes);
    const agit = mesEquipes(u).length > 0;
    const adresse = (autres, chemin = '/equipements') => {
      const s = new URLSearchParams(Object.entries({ vue, type: typeId || '', q, ...autres }).filter(([, x]) => x).map(([k, x]) => [k, String(x)]));
      return `${chemin}${s.size ? `?${echap(s.toString())}` : ''}`;
    };
    const ajouter = agit ? `<a class="btn btn-ghost" href="/equipements/importer">Reprendre un fichier</a><a class="btn btn-primary" href="/equipements/nouveau">${ICONES.plus}Ajouter un équipement</a>` : '';
    if (!types.length) {
      return res.send(page(req, 'Équipements', `<div class="vide"><p><b>Tout ce que votre équipe entretient, au même endroit.</b></p>
        <p>Appareils médicaux, ascenseurs, groupes électrogènes, copieurs : chacun a sa fiche, son registre, ses dates d'entretien et son contrat.
          ${agit ? 'Exportez le parc de votre outil actuel et reprenez-le d\'un coup, ou ajoutez un premier équipement.' : 'Aucune équipe n\'a encore déclaré d\'équipement.'}</p></div>`, ajouter));
    }
    const tuile = (cle, libelle, n, alerte = false) => `<a class="chiffre${alerte && n ? ' alerte' : ''}" href="${cle ? `/equipements?vue=${cle}` : '/equipements'}"${cle === vue ? ' aria-current="true"' : ''}><div class="t">${libelle}</div><div class="v">${n}</div></a>`;
    const retards = compterEcheances({ equipes, avant: aujourdhui() });
    res.send(page(req, 'Équipements',
      `<div class="chiffres">
        ${tuile('', 'Au parc', compterEquipements({ equipes }))}
        ${tuile('arret', "À l'arrêt", compterEquipements({ equipes, vue: 'arret' }))}
        <a class="chiffre${retards ? ' alerte' : ''}" href="/entretiens"><div class="t">Entretiens en retard</div><div class="v">${retards}</div></a>
        ${tuile('oublies', 'Obligation sans entretien prévu', compterEquipements({ equipes, vue: 'oublies' }), true)}
      </div>
      <form method="get" action="/equipements" class="filtres">
        <div style="flex:1 1 260px"><label for="q">Rechercher</label><input id="q" name="q" type="search" value="${echap(q)}" placeholder="Numéro, série, modèle, lieu ou service"></div>
        <div><label for="type">Type</label><select id="type" name="type"><option value="">Tous</option>${choix(types, typeId)}</select></div>
        <div><label for="vue">Montrer</label><select id="vue" name="vue">${[['', 'Le parc'], ['arret', "Ce qui est à l'arrêt"], ['oublies', 'Les obligations oubliées'], ['reforme', 'Les réformés']].map(([c2, l]) => `<option value="${c2}"${c2 === vue ? ' selected' : ''}>${l}</option>`).join('')}</select></div>
        <button class="btn" type="submit">${ICONES.loupe}Rechercher</button></form>
      ${parc.length ? `<div class="bloc"><table class="pile"><caption>Équipements entretenus</caption><thead><tr><th scope="col">Équipement</th><th scope="col">Où</th><th scope="col">Prochain entretien</th><th scope="col">État</th></tr></thead>
        <tbody>${parc.map((m) => `<tr><td><a class="nom" href="/equipements/${m.id}">${echap(nomEquipement(m))}</a><span class="sous mono">${echap(m.inventaire)}</span></td>
          <td>${m.lieu ? echap(m.lieu) : '<span class="rien">Lieu inconnu</span>'}${m.uf_code ? `<span class="sous">${echap(`${m.uf_code} ${m.uf_libelle}`)}</span>` : ''}</td>
          <td data-l="Prochain entretien">${puceEcheance(m.prochaine) || (m.obligation ? '<span class="puce p-anomalie">rien de prévu</span>' : '<span class="rien">Aucun</span>')}</td>
          <td>${tagService(m)} ${puceCriticite(m.criticite)}</td></tr>`).join('')}</tbody></table>
        <div class="bloc-pied">${pluriel(total, 'équipement')}${total > PAR_PAGE ? `, page ${p} sur ${Math.ceil(total / PAR_PAGE)}` : ''}
          ${p > 1 ? ` <a href="${adresse({ page: p - 1 })}">Page précédente</a>` : ''}${p * PAR_PAGE < total ? ` <a href="${adresse({ page: p + 1 })}">Page suivante</a>` : ''}
          <a href="${adresse({}, '/equipements/export.csv')}">Exporter cette liste</a>${vue === 'reforme' ? '' : ` <a href="${adresse({}, '/etiquettes/equipements')}">Imprimer les étiquettes</a>`}</div></div>`
        : '<div class="vide">Aucun équipement ne correspond.</div>'}`, ajouter));
  });

  app.get('/equipements/export.csv', lire, (req, res) => {
    const parc = listerEquipements({ ...criteres(req), limite: 1000000 });
    tracer(qui(req), 'equipement:exporter', { details: { lignes: parc.length } });
    res.type('text/csv; charset=utf-8').attachment(`equipements-${aujourdhui()}.csv`).send(fichierCsv([
      ['Inventaire', 'Type', 'Marque', 'Modèle', 'Numéro de série', 'Équipe', 'Lieu', 'UF', 'Service', 'État', 'Criticité', 'Obligation', 'Mise en service', 'Fin de garantie', 'Fournisseur', "Prix d'achat", 'Contrat', 'Prochain entretien'],
      ...parc.map((m) => [m.inventaire, m.type_libelle, m.marque, m.modele, m.numero_serie, m.equipe, m.lieu, m.uf_code, m.uf_libelle, SERVICE[m.etat], CRITICITES[m.criticite], m.obligation ? 'oui' : 'non',
        dateFr(m.mise_en_service), dateFr(m.garantie_fin), m.fournisseur, m.prix === null ? '' : String(m.prix).replace('.', ','), m.contrat, dateFr(m.prochaine)]),
    ]));
  });

  // --- Ajouter ---------------------------------------------------------------------
  app.get('/equipements/nouveau', ecrire, (req, res) => {
    const ajoute = equipementParId(nombre(req.query.ajoute));
    res.send(page(req, 'Ajouter un équipement', `${ajoute ? `<div class="bandeau b-ok">${ICONES.bouclier}<div><div class="t">${echap(nomEquipement(ajoute))}, ${echap(ajoute.inventaire)}, est au parc.</div></div><a class="r" href="/equipements/${ajoute.id}">Voir sa fiche</a></div>` : ''}
      ${formulaire(req.session.utilisateur)}${scriptLieux(req)}`));
  });
  app.post('/equipements', ecrire, (req, res) => {
    try {
      const id = enregistrerEquipement(qui(req), { ...req.body, id: 0, equipeId: equipeChoisie(req.session.utilisateur, req.body.equipeId), obligation: req.body.obligation === '1' });
      res.redirect(`/equipements/nouveau?ajoute=${id}`);
    } catch (e) {
      res.status(400).send(pageErreur(req, 'Équipement non ajouté', e.message, '/equipements/nouveau'));
    }
  });

  app.get('/equipements/documents/:id', lire, (req, res) => {
    const d = documentParId(nombre(req.params.id));
    const m = d ? equipementParId(d.materiel_id) : null;
    if (!m || !equipesLues(req.session.utilisateur).includes(m.equipe_id) || !fs.existsSync(cheminPreuve(d))) return res.status(404).send(pageErreur(req, 'Introuvable', 'Pièce introuvable.', '/equipements'));
    res.download(cheminPreuve(d), d.nom_origine);
  });

  // --- La fiche -------------------------------------------------------------------------------
  app.get('/equipements/:id', lire, (req, res) => {
    const u = req.session.utilisateur;
    const m = accessible(req);
    if (!m) return absent(req, res);
    const nomDe = nomsActeurs();
    const agit = entretient(u, m.equipe_id);
    const operations = operationsDe(m.id);
    const echeances = listerEcheances({ materielId: m.id });
    const autres = agit ? listerPlans({ typeId: m.type_id }).filter((p) => p.actif && !echeances.some((e) => e.plan_id === p.id)) : [];
    const demandes = listerInterventions({ materielId: m.id, equipes: equipesDe(u), recentes: true, limite: 8 });
    const ouvertes = demandes.filter((i) => ['ouverte', 'attente'].includes(i.statut));
    const pieces = piecesUtilisees({ materielId: m.id });
    // Le dernier résultat compte, sauf si l'appareil a été arrêté puis remis en service depuis.
    const douteux = m.etat === 'stock' && operations.find((o) => o.resultat || o.nature === 'etat')?.resultat === 'non_conforme';
    const appel = quiAppeler(m);
    const cout = operations.reduce((s, o) => s + (o.cout ?? 0), 0);
    const ici = `/equipements/${m.id}`;
    const etat = (cible, libelle, exemple, classe = 'btn') => `<form method="post" action="${ici}/etat" class="ligne-motif"><input type="hidden" name="etat" value="${cible}">
      <input name="motif" required maxlength="300" placeholder="${exemple}" aria-label="${libelle} : raison"><button class="${classe}">${libelle}</button></form>`;

    const decision = !agit || m.etat === 'sorti' ? '' : `<section class="decision" aria-labelledby="ecrire">
      ${m.etat === 'reparation' ? `<h2 id="ecrire">À l'arrêt</h2><p>${echap(m.motif_sortie ?? '')}</p>${etat('stock', 'Remettre en service', 'ex. réparé et contrôlé', 'btn btn-primary')}<details><summary>Écrire au registre</summary>` : '<h2 id="ecrire">Écrire au registre</h2><p>Ce que vous avez fait, ou ce que la société a fait sur place.</p>'}
      <form method="post" action="${ici}/consigner" enctype="multipart/form-data">
        <label for="texte">Compte rendu</label><textarea id="texte" name="texte" required maxlength="2000" placeholder="ex. batterie changée, débit contrôlé"></textarea>
        <div class="champs">${champsCompteRendu(u.nom, { nature: 'choisir' })}</div>
        ${echeances.length ? `<label for="planId">Cela compte pour un entretien prévu ?</label><select id="planId" name="planId"><option value="">Non</option>${echeances.map((e) => `<option value="${e.plan_id}">${echap(e.plan)}, prévu le ${echap(dateFr(e.prochaine))}</option>`).join('')}</select>` : ''}
        ${champsEnPlus()}
        <div class="actions"><button class="btn${m.etat === 'reparation' ? '' : ' btn-primary'}" type="submit">Écrire au registre</button></div></form>
      ${m.etat === 'reparation' ? '</details>' : ''}
      ${m.attribuable ? '' : `${m.etat === 'stock' ? `<details><summary>Le mettre à l'arrêt</summary>${etat('reparation', "Mettre à l'arrêt", 'ex. alarme défaillante, à ne plus utiliser')}</details>` : ''}
        <details><summary>Le réformer</summary>${etat('sorti', 'Réformer', 'ex. remplacé, irréparable', 'btn btn-danger')}</details>`}
      <details><summary>Il a changé de place</summary><form method="post" action="${ici}/deplacer" class="ligne-motif"><input id="lieu" name="lieu" required maxlength="300" list="lieux" autocomplete="off" aria-label="Où il se trouve maintenant" placeholder="ex. A012"><datalist id="lieux"></datalist><button class="btn">Déplacer</button></form></details>
    </section>`;

    res.send(page(req, `${nomEquipement(m)} ${m.inventaire}`,
      `${req.query.fait ? bandeauOk('C\'est écrit au registre.') : ''}
      ${douteux ? `<div class="bandeau b-err">${ICONES.alerte}<div><div class="t">Jugé non conforme, et toujours en service</div><div class="d">Mettez-le à l'arrêt, ou écrivez au registre le contrôle qui le déclare conforme.</div></div></div>` : ''}
      ${ouvertes.length ? `<div class="bandeau b-warn">${ICONES.alerte}<div><div class="t">${pluriel(ouvertes.length, 'demande')} en cours</div><div class="d">${ouvertes.map((i) => `<a href="/interventions/${i.id}">${echap(titreIntervention(i))}</a>`).join(', ')}</div></div></div>` : ''}
      <section class="aller" aria-label="L'essentiel">
        <div class="ou-aller"><div class="libelle">Où il se trouve</div><div class="grand">${echap(m.lieu ?? 'Lieu inconnu')}</div>${m.repere || m.uf_libelle ? `<div class="dit">${echap([m.uf_libelle, m.repere].filter(Boolean).join(', '))}</div>` : ''}</div>
        <div><div class="libelle">Qui appeler</div><div class="grand">${echap(appel.titre)}</div>${appel.detail ? `<div class="dit">${echap(appel.detail)}</div>` : ''}</div>
        <div><div class="libelle">Prochain entretien</div><div class="grand">${m.prochaine ? echap(dateFr(m.prochaine)) : 'Rien de prévu'}</div>${m.prochaine && m.prochaine < aujourdhui() ? '<div class="dit">En retard</div>' : ''}</div>
      </section>
      ${m.obligation && !echeances.length && m.etat !== 'sorti' ? `<div class="bandeau b-err">${ICONES.alerte}<div><div class="t">Soumis à une obligation, et aucun entretien n'est prévu</div></div>${agit ? '<a class="r" href="/entretiens/prevus">Prévoir un entretien</a>' : ''}</div>` : ''}
      ${m.etat === 'sorti' ? `<div class="bandeau"><span>${echap(m.motif_sortie ?? 'Réformé')}${m.sorti_le ? `, le ${echap(dateFr(m.sorti_le))}` : ''}. Son registre est conservé.</span></div>` : ''}
      ${m.note ? `<blockquote class="citation">${echap(m.note)}</blockquote>` : ''}
      ${decision}
      <div class="bloc"><div class="bloc-tete"><h2>Entretiens prévus</h2><span class="c">${echeances.length}</span></div>
        ${echeances.map((e) => `<div class="piece"><div><div class="f">${echap(e.plan)}</div><div class="m">${periode(e)}${e.reglementaire ? ', réglementaire' : ''}${e.dernier ? `, fait le ${echap(dateFr(e.dernier))}` : ', jamais fait ici'}</div></div>
          <div class="d">${puceEcheance(e.prochaine)}${agit ? `<details class="reglage"><summary>Changer</summary><form method="post" action="${ici}/suivre" class="ligne-motif"><input type="hidden" name="planId" value="${e.plan_id}">
            <input name="prochaine" type="date" value="${echap(e.prochaine)}" aria-label="Prochaine date de ${echap(e.plan)}"><button class="btn btn-petit">Fixer la date</button><button class="btn btn-petit" name="retirer" value="1" formnovalidate>Retirer</button></form></details>` : ''}</div></div>`).join('') || '<div class="vide">Aucun entretien prévu.</div>'}
        ${autres.length ? `<form method="post" action="${ici}/suivre" class="ligne-motif bloc-pied"><label class="sr" for="ajout-plan">Entretien à ajouter</label><select id="ajout-plan" name="planId">${choix(autres)}</select><button class="btn btn-petit">Ajouter à cet équipement</button></form>` : ''}</div>
      <div class="bloc"><div class="bloc-tete"><h2>Registre</h2><span class="c">${operations.length}</span><span class="d"><a href="${ici}/registre">Imprimer</a></span></div>
        ${operations.length ? tableRegistre(operations.slice(0, 25), nomDe) : '<div class="vide">Rien n\'a encore été fait sur cet équipement.</div>'}
        ${operations.length > 25 ? `<div class="bloc-pied"><a href="${ici}/registre">Voir les ${operations.length} lignes</a></div>` : ''}</div>
      ${pieces.length ? `<div class="bloc"><div class="bloc-tete"><h2>Pièces utilisées</h2></div>${pieces.map((p) => `<div class="piece"><div><div class="f"><a href="/pieces/${p.piece_id}">${echap(p.libelle)}</a></div><div class="m mono">${echap(p.reference)}</div></div><div class="d">${-p.quantite}, le ${echap(dateFr(p.cree_le.slice(0, 10)))}</div></div>`).join('')}</div>` : ''}
      <div class="bloc"><div class="bloc-tete"><h2>L'appareil</h2>${agit ? `<span class="d"><a href="/etiquettes/equipements?numero=${encodeURIComponent(m.inventaire)}">Étiquette</a> <a href="${ici}/modifier">Modifier</a></span>` : ''}</div><div class="paires">
        ${item('Type', echap(m.type_libelle))}${item('Marque et modèle', echap([m.marque, m.modele].filter(Boolean).join(' ') || 'Non précisé'))}${item('Numéro de série', `<span class="mono">${echap(m.numero_serie || 'Non précisé')}</span>`)}
        ${item('Équipe', echap(m.equipe))}${item('Importance', CRITICITES[m.criticite])}${item('Obligation', m.obligation ? 'Oui' : 'Non')}
        ${item('Mise en service', echap(dateFr(m.mise_en_service) || 'Non précisée'))}${item('Fin de garantie', echap(dateFr(m.garantie_fin) || 'Non précisée'))}${item('Fournisseur', echap(m.fournisseur ?? 'Non précisé'))}
        ${m.prix !== null ? item("Prix d'achat", euros(m.prix)) : ''}${cout ? item('Dépensé depuis', euros(cout)) : ''}
        ${m.contrat_id ? item('Contrat', `<a href="/contrats/${m.contrat_id}">${echap(m.contrat)}</a> (${etatContrat({ fin: m.contrat_fin, preavis_jours: 0, clos: 0 }).libelle.toLowerCase()})`) : ''}</div>
        ${m.attribuable && peut(u.role, 'materiel:lire') ? `<div class="bloc-pied">Confié à des agents ou à des services : <a href="/materiel/${m.id}">voir qui le détient</a></div>` : ''}</div>
      ${historiqueReplie('materiel', m.id, nomDe)}${scriptLieux(req)}`, '',
      { h1: nomEquipement(m), sous: `<span class="mono">${echap(m.inventaire)}</span> ${tagService(m)} ${puceCriticite(m.criticite)}` }));
  });

  app.get('/equipements/:id/modifier', ecrire, (req, res) => {
    const m = accessible(req);
    if (!m || !entretient(req.session.utilisateur, m.equipe_id)) return absent(req, res);
    res.send(page(req, `Modifier ${m.inventaire}`, `${formulaire(req.session.utilisateur, m, { retour: `/equipements/${m.id}` })}${scriptLieux(req)}`));
  });

  // Une feuille qui se montre : à l'inspection, au service, au prestataire.
  app.get('/equipements/:id/registre', lire, (req, res) => {
    const m = accessible(req);
    if (!m) return absent(req, res);
    const operations = operationsDe(m.id);
    const alterees = operations.flatMap((o) => o.documents).filter((d) => !verifierIntegrite(d).intacte);
    res.send(page(req, `Registre ${m.inventaire}`,
      `<div class="impr"><div class="t">${echap(config.nom)}${config.etablissement ? `, ${echap(config.etablissement)}` : ''}</div><div class="d">Édité le ${echap(dateFr(aujourdhui()))}</div></div>
      ${alterees.length ? `<div class="bandeau b-err">${ICONES.alerte}<span>Pièces modifiées ou absentes depuis leur dépôt : ${alterees.map((d) => echap(d.nom_origine)).join(', ')}.</span></div>` : ''}
      <div class="bloc"><div class="paires">${item('Équipement', echap(nomEquipement(m)))}${item('Inventaire', `<span class="mono">${echap(m.inventaire)}</span>`)}${item('Numéro de série', `<span class="mono">${echap(m.numero_serie || 'Non précisé')}</span>`)}
        ${item('Lieu', echap(m.lieu ?? 'Non précisé'))}${item('Mise en service', echap(dateFr(m.mise_en_service) || 'Non précisée'))}${item('État', SERVICE[m.etat])}</div></div>
      ${operations.length ? `<div class="bloc">${tableRegistre(operations, nomsActeurs())}</div>` : '<div class="vide">Rien n\'a encore été fait sur cet équipement.</div>'}
      <p class="aide">Une ligne du registre ne se modifie ni ne s'efface. Une erreur se corrige par une nouvelle ligne.</p>`,
      `<a class="btn btn-ghost" href="/equipements/${m.id}">Retour à la fiche</a><button class="btn btn-primary" type="button" id="imprimer">Imprimer</button><script nonce="${req.nonce}">document.getElementById('imprimer').addEventListener('click',function(){window.print();});</script>`,
      { h1: 'Registre de maintenance' }));
  });

  // --- Les gestes de l'équipe -------------------------------------------------------------------
  const GESTES = {
    modifier: (login, m, b) => { enregistrerEquipement(login, { ...b, id: m.id, equipeId: m.equipe_id, obligation: b.obligation === '1' }); },
    etat: (login, m, b) => changerService(login, m.id, { etat: String(b.etat ?? ''), motif: b.motif }),
    deplacer: (login, m, b) => deplacer(login, m.id, b.lieu),
    suivre: (login, m, b) => suivreEquipement(login, nombre(b.planId), m.id, { suivre: b.retirer !== '1', prochaine: b.prochaine }),
    consigner: (login, m, b, piece) => transaction(() => {
      // La nature suit l'entretien coché, pas la liste.
      if (nombre(b.planId)) return void faireEntretiens(login, [`${nombre(b.planId)}-${m.id}`], { ...b, equipes: [m.equipe_id], piece });
      const id = consigner(login, m.id, b.nature === 'etat' ? { ...b, nature: 'autre' } : { ...b, planId: null, interventionId: null, trace: true });
      if (piece) joindre(login, id, piece);
    }),
  };
  const fiche = (req) => `/equipements/${nombre(req.params.id)}`;
  const agir = (req, res, next) => {
    const geste = String(req.params.geste ?? 'consigner');
    const m = accessible(req);
    if (!Object.hasOwn(GESTES, geste)) return next();
    if (!m) return absent(req, res);
    if (!entretient(req.session.utilisateur, m.equipe_id)) return res.status(403).send(pageErreur(req, 'Accès refusé', "Seule l'équipe qui entretient cet équipement peut faire cela.", fiche(req)));
    try {
      GESTES[geste](qui(req), m, req.body, pieceDe(req));
    } catch (e) {
      return res.status(400).send(pageErreur(req, 'Action impossible', e.message, geste === 'modifier' ? `${fiche(req)}/modifier` : fiche(req)));
    }
    res.redirect(`${fiche(req)}${geste === 'consigner' ? '?fait=1' : ''}`);
  };
  app.post('/equipements/:id/consigner', ecrire, recevoirPiece(fiche), verifierCsrf, agir);
  app.post('/equipements/:id/:geste', ecrire, agir);
}
