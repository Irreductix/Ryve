// Reprendre un fichier : on l'envoie une fois, on vérifie les colonnes et le résultat, puis on importe exactement ce qu'on a vu.

import { exigerAuth } from '../roles.js';
import { REPRISES, deposerFichier, fichierDepose, retirerFichier } from '../reprise.js';
import { lancer, attendre, travailDe } from '../reprise-suivi.js';
import { listerEquipes } from '../equipes.js';
import { entretient } from '../equipements.js';
import { fichierCsv } from '../csv.js';
import { EXTENSIONS_TABLEUR } from '../tableur.js';
import { echap, ICONES, page, pageErreur, bandeauOk, bandeauAlerte, pluriel } from '../ui.js';
import { nombre } from './outils.js';
import { ecriture, mesEquipes, equipeChoisie, choix, recevoirPiece, pieceDe } from './equipements.js';

const ACCUEIL = '/equipements/importer';
const RETOURS = { parc: ['/equipements', 'Voir le parc'], historique: ['/equipements', 'Voir le parc'], contrats: ['/contrats', 'Voir les contrats'], pieces: ['/pieces', 'Voir les pièces'] };
const s = (n) => (n >= 2 ? 's' : '');
const DETAILS = {
  deja: (n) => `${pluriel(n, 'ligne')} déjà au registre, laissée${s(n)} telle${s(n)} quelle${s(n)}`,
  types: (n) => `${pluriel(n, 'type')} d'équipement créé${s(n)} au passage`,
  echeances: (n) => `${pluriel(n, 'date')} d'entretien prévue${s(n)}`,
  reformes: (n) => `${pluriel(n, 'réformé')}, gardé${s(n)} pour l'historique`,
  servicesInconnus: (n) => `${pluriel(n, 'service')} inconnu${s(n)} : le champ reste vide tant que l'UF n'est pas déclarée`,
  lieuxLibres: (n) => `${pluriel(n, 'lieu', 'x')} hors du plan : gardé${s(n)} tel${s(n)} quel${s(n)}`,
  couverts: (n) => `${pluriel(n, 'équipement')} rattaché${s(n)} à un contrat`,
  comptees: (n) => `${pluriel(n, 'stock')} corrigé${s(n)}, avec le mouvement`,
};
const nommer = (def, n) => (def.noms[0] === 'ligne de registre' ? `${n} ligne${n >= 2 ? 's' : ''} de registre` : pluriel(n, def.noms[0]));

function lignesEcartees(titre, liste) {
  if (!liste.length) return '';
  return `<div class="bloc"><div class="bloc-tete"><h2>${titre}</h2><span class="c">${liste.length}</span></div>
    <table><caption>${titre}</caption><thead><tr><th scope="col">Ligne</th><th scope="col">Raison</th></tr></thead><tbody>${liste.slice(0, 200).map((e) => `<tr><td class="num">${e.ligne}</td><td>${echap(e.message)}</td></tr>`).join('')}</tbody></table>
    ${liste.length > 200 ? '<div class="bloc-pied">Les 200 premières seulement.</div>' : ''}</div>`;
}
const resultat = (def, b) => `<ul style="margin:12px 0 0;padding-left:20px"><li><b>${nommer(def, b.creees)}</b> à ajouter${b.modifiees ? `, <b>${b.modifiees}</b> à mettre à jour` : ''}</li>
  ${Object.entries(DETAILS).filter(([c]) => b.details[c]).map(([c, dire]) => `<li>${dire(b.details[c])}</li>`).join('')}
  ${b.erreurs.length ? `<li><b>${pluriel(b.erreurs.length, 'ligne')} refusée${b.erreurs.length >= 2 ? 's' : ''}</b>, détail plus bas</li>` : ''}</ul>`;

export function monter(app, { verifierCsrf }) {
  const qui = (req) => req.session.utilisateur.login;
  const ecrire = [exigerAuth, ecriture];

  app.get('/equipements/modele-:quoi.csv', ecrire, (req, res, next) => {
    const quoi = String(req.params.quoi);
    if (!Object.hasOwn(REPRISES, quoi)) return next();
    res.type('text/csv; charset=utf-8').attachment(`modele-${quoi}.csv`).send(fichierCsv(REPRISES[quoi].modele));
  });

  app.get(ACCUEIL, ecrire, (req, res) => {
    const equipes = mesEquipes(req.session.utilisateur);
    const bloc = ([quoi, def], i) => `<form method="post" action="${ACCUEIL}/${quoi}" enctype="multipart/form-data" class="carte" id="${quoi}"><h2>${i + 1}. ${def.titre}</h2>
        <p class="aide">${def.aide} <a href="/equipements/modele-${quoi}.csv">Voir un modèle<span class="sr"> pour ${def.titre.toLowerCase()}</span></a>.</p>
        ${equipes.length > 1 ? `<label for="equipe-${quoi}">Équipe</label><select id="equipe-${quoi}" name="equipeId" required>${choix(equipes)}</select>` : `<input type="hidden" name="equipeId" value="${equipes[0].id}">`}
        <label for="fichier-${quoi}">Fichier Excel ou CSV</label><input id="fichier-${quoi}" type="file" name="piece" required accept="${EXTENSIONS_TABLEUR}">
        <div class="actions"><button class="btn btn-primary">Vérifier ce fichier</button></div></form>`;
    res.send(page(req, 'Reprendre un parc existant',
      `<p class="aide">Exportez votre outil actuel, quel qu'il soit, et envoyez le fichier tel quel. Vous verrez ce qui a été compris, vous corrigerez les colonnes au besoin, et rien ne s'écrit avant votre accord.
        Renvoyer un fichier met à jour, sans créer de doublon.</p>
      <div class="deux-col">${Object.entries(REPRISES).map(bloc).join('')}</div>`));
  });

  app.post(`${ACCUEIL}/:quoi`, ecrire, recevoirPiece(() => ACCUEIL), verifierCsrf, async (req, res, next) => {
    const quoi = String(req.params.quoi);
    if (!Object.hasOwn(REPRISES, quoi)) return next();
    try {
      const piece = pieceDe(req);
      if (!piece) throw new Error('Aucun fichier reçu.');
      const id = deposerFichier(qui(req), { quoi, equipeId: equipeChoisie(req.session.utilisateur, req.body.equipeId), ...piece });
      const t = lancer(qui(req), fichierDepose(qui(req), id), 'verifier');
      if (await attendre(t) && t.refus) {
        retirerFichier(id);
        throw new Error(t.refus);
      }
      res.redirect(`${ACCUEIL}/fichier/${id}`);
    } catch (e) {
      res.status(400).send(pageErreur(req, 'Fichier refusé', e.message, ACCUEIL));
    }
  });

  // --- Le fichier déposé ----------------------------------------------------------------------
  // Après l'import, le fichier est effacé : son compte rendu reste lisible par la même personne.
  const fichier = (req, res, next) => {
    const id = nombre(req.params.id);
    const t = travailDe(qui(req), id);
    const f = fichierDepose(qui(req), id) ?? (t?.geste === 'importer' ? t.fichier : null);
    if (!f || !entretient(req.session.utilisateur, f.equipe_id)) return res.status(404).send(pageErreur(req, 'Introuvable', "Ce fichier n'est plus là : il est effacé après l'import, ou au bout d'un jour. Envoyez-le de nouveau.", ACCUEIL));
    Object.assign(res.locals, { f, t, chemin: `${ACCUEIL}/fichier/${id}` });
    next();
  };

  const ligneFichier = (f, total) => `${echap(f.nom)}${total ? `, ${pluriel(total, 'ligne')}` : ''}, équipe ${echap(listerEquipes().find((e) => e.id === f.equipe_id)?.libelle ?? '')}`;

  const patience = (req, res, t) => {
    const { f, chemin } = res.locals;
    const importe = t.geste === 'importer';
    const phrase = t.total ? `${t.faites} lignes sur ${t.total}` : 'Lecture du fichier';
    res.send(page(req, importe ? 'Import en cours' : 'Vérification en cours',
      `<section class="decision" aria-labelledby="avance"><h2 id="avance">${importe ? "L'import avance" : 'Le fichier est en cours de vérification'}</h2>
        <p id="phrase" role="status">${phrase}</p>
        <progress id="barre" class="avancement" aria-labelledby="avance" max="${t.total || 1}" value="${t.faites}"></progress>
        <p class="aide">${importe ? "Vous pouvez quitter cette page et y revenir : l'import continue, et les autres travaillent normalement."
    : "Rien n'est écrit pendant la vérification. Vous pouvez quitter cette page et y revenir."}</p>
        <div class="actions"><a class="btn" href="${chemin}">Actualiser</a></div></section>
      <script nonce="${req.nonce}">(function(){var p=document.getElementById('phrase'),b=document.getElementById('barre');
        function voir(){fetch('${chemin}/etat').then(function(r){return r.json();}).then(function(e){if(e.termine){location.reload();return;}
          if(e.total){b.max=e.total;b.value=e.faites;p.textContent=e.faites+' lignes sur '+e.total;}setTimeout(voir,1000);}).catch(function(){setTimeout(voir,4000);});}
        setTimeout(voir,700);})();</script>`,
      '', { sous: ligneFichier(f, t.total) }));
  };

  const ecran = (req, res, t) => {
    const { f, chemin } = res.locals;
    const { entete, index, exemple, total, bilan: b, manque } = t.resultat;
    const def = REPRISES[f.quoi];
    const options = (choisie) => `<option value="">Pas dans ce fichier</option>${entete.map((t, i) => (String(t).trim() || exemple[i]
      ? `<option value="${i}"${i === choisie ? ' selected' : ''}>${echap(String(t).trim() || `Colonne ${i + 1}`)}${exemple[i] ? ` (ex. ${echap(String(exemple[i]).slice(0, 30))})` : ''}</option>` : '')).join('')}`;
    const rien = b && !b.creees && !b.modifiees;
    const champ = ([c, x]) => `<div><label for="c_${c}">${x.libelle}</label>
          <select id="c_${c}" name="c_${c}"${x.requis && index[c] === undefined ? ' aria-invalid="true"' : ''}>${options(index[c])}</select></div>`;
    const lus = Object.entries(def.champs).filter(([c, x]) => index[c] !== undefined || x.requis);
    const absents = Object.entries(def.champs).filter(([c, x]) => index[c] === undefined && !x.requis);
    res.send(page(req, 'Vérifier avant d’importer',
      `${f.commence_le ? bandeauAlerte("Un import de ce fichier s'est arrêté avant la fin. Relancez-le : ce qui est déjà écrit sera reconnu, pas doublé.") : ''}
      <section class="decision" aria-labelledby="bilan"><h2 id="bilan">${b ? (rien ? "Rien à écrire avec ces colonnes" : "Rien n'est encore écrit") : 'Une colonne manque'}</h2>
        ${b ? resultat(def, b) : `<p role="alert">${echap(manque)}</p>`}
        ${b && !rien ? `<form method="post" action="${chemin}" class="actions" style="margin-top:18px">${Object.entries(index).map(([c, i]) => `<input type="hidden" name="c_${c}" value="${i}">`).join('')}
          <button class="btn btn-primary" name="geste" value="importer">Importer</button></form>` : ''}</section>
      <form method="post" action="${chemin}" class="carte" style="margin-top:22px"><h2>Ce que contient chaque colonne</h2>
        <p class="aide">Une ligne est fausse ? Corrigez-la et vérifiez de nouveau. Vos choix seront retenus pour le prochain fichier.${b?.ignorees.length ? ` <b>Pas reprises : ${b.ignorees.map((x) => echap(x)).join(', ')}.</b> C'est peut-être sans importance.` : ''}</p>
        <div class="grille2">${lus.map(champ).join('')}</div>
        ${absents.length ? `<details style="margin-top:16px"${b ? '' : ' open'}><summary>Indiquer une autre information du fichier (${absents.length})</summary><div class="grille2">${absents.map(champ).join('')}</div></details>` : ''}
        <div class="actions"><button class="btn" name="geste" value="verifier">Vérifier de nouveau</button><a class="btn btn-ghost" href="${ACCUEIL}">Prendre un autre fichier</a></div></form>
      ${b ? lignesEcartees('Lignes refusées', b.erreurs) + lignesEcartees('À savoir', b.avis) : ''}`,
      '', { sous: ligneFichier(f, total) }));
  };

  const compteRendu = (req, res, t) => {
    const { f, chemin } = res.locals;
    const def = REPRISES[f.quoi];
    const b = t.resultat;
    if (!b) return res.status(t.refus ? 400 : 500).send(pageErreur(req, 'Import interrompu', `${t.refus || t.erreur}${t.faites ? ` ${t.faites} lignes sur ${t.total} étaient passées : relancez, elles ne seront pas doublées.` : ''}`, `${chemin}?reprendre=1`));
    const [retour, voir] = RETOURS[f.quoi];
    res.send(page(req, 'Import terminé',
      `${bandeauOk(`${nommer(def, b.creees)} ajouté${/e$/.test(def.noms[0]) ? 'e' : ''}${b.creees >= 2 ? 's' : ''}, ${b.modifiees} mis${/e$/.test(def.noms[0]) ? 'es' : ''} à jour.`)}
      <div class="actions"><a class="btn btn-primary" href="${retour}">${voir}</a><a class="btn" href="${ACCUEIL}">Reprendre un autre fichier</a>
        ${f.quoi === 'parc' && b.creees ? '<a class="btn btn-ghost" href="/etiquettes/equipements">Imprimer les étiquettes</a>' : ''}</div>
      ${b.erreurs.length ? `<p class="aide" style="margin-top:18px">${ICONES.alerte} Corrigez les lignes refusées dans le tableur, puis renvoyez le fichier entier : le reste ne sera pas doublé.</p>` : ''}
      ${lignesEcartees('Lignes refusées', b.erreurs)}${lignesEcartees('À savoir', b.avis)}`));
  };

  app.get(`${ACCUEIL}/fichier/:id`, ecrire, fichier, async (req, res) => {
    const { f } = res.locals;
    let { t } = res.locals;
    // Après un redémarrage, ou pour repartir d'un import interrompu, on revérifie.
    // Un échec s'affiche d'abord ; c'est en revenant sur la page qu'on réessaie, sinon l'attente tournerait en rond.
    if (!t || (t.termine && !t.resultat && (t.geste === 'verifier' ? t.vu : req.query.reprendre))) t = lancer(qui(req), f, 'verifier', t?.colonnes ?? null);
    if (!await attendre(t)) return patience(req, res, t);
    if (t.geste === 'importer') return compteRendu(req, res, t);
    if (!t.resultat) {
      t.vu = true;
      if (t.refus) retirerFichier(f.id);
      return res.status(400).send(pageErreur(req, t.refus ? 'Fichier refusé' : 'Vérification impossible', t.refus || t.erreur, ACCUEIL));
    }
    ecran(req, res, t);
  });
  app.get(`${ACCUEIL}/fichier/:id/etat`, ecrire, fichier, (req, res) => {
    const { t } = res.locals;
    res.json(t ? { termine: t.termine, faites: t.faites, total: t.total } : { termine: true });
  });
  app.post(`${ACCUEIL}/fichier/:id`, ecrire, fichier, (req, res) => {
    const { f, t, chemin } = res.locals;
    const def = REPRISES[f.quoi];
    const colonnes = Object.fromEntries(Object.keys(def.champs).map((c) => [c, req.body[`c_${c}`]]).filter(([, v]) => /^\d+$/.test(String(v ?? ''))).map(([c, v]) => [c, Number(v)]));
    // Déjà importé : le bouton cliqué deux fois mène au même compte rendu.
    if (t?.geste !== 'importer' || !t.resultat) lancer(qui(req), f, req.body.geste === 'importer' ? 'importer' : 'verifier', colonnes);
    res.redirect(303, chemin);
  });
}
