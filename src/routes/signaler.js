// Côté agent : deux portes, « ne marche pas » ou « j'ai besoin », puis une seule page à remplir.

import { exigerAuth, exigerDroit, peut } from '../roles.js';
import { listerApplications } from '../habilitations.js';
import { materielActif, materielsDeAgent, materielParId, nomMateriel } from '../materiel.js';
import { listerDomaines, domaineParId, interventionsActives } from '../equipes.js';
import { GENES, creerIntervention, habitudes, titreIntervention, GENRES } from '../interventions.js';
import { chercherLieux, compterLieux } from '../lieux.js';
import { reconnaitrePoste } from '../postes.js';
import { parEtiquette, equipementParId, nomEquipement } from '../equipements.js';
import { orienter } from '../orientation.js';
import { notifier } from '../mailer.js';
import { config } from '../config.js';
import { echap, ICONES, page, identite } from '../ui.js';
import { nombre } from './outils.js';
import { scanDe } from './etiquettes.js';

const net = (v, max) => String(v ?? '').trim().slice(0, max);

const tuile = (href, icone, titre, desc) =>
  `<a class="besoin" href="${href}">${ICONES[icone] ?? ICONES.outil}<span class="t">${echap(titre)}</span><span class="d">${echap(desc)}</span></a>`;

// La question de l'accueil. Les mots « incident » et « demande de service » n'y figurent pas, exprès.
export const portes = ({ texte = '', titre = 'Que se passe-t-il ?', avant = '', qui = '' } = {}) => `<section class="phare">${avant}<h2>${titre}</h2>
    <form method="post" action="/demande" class="phrase">
      <label for="texte">Dites-le avec vos mots, nous trouvons la bonne équipe</label>
      <div class="phrase-ligne"><input id="texte" name="texte" maxlength="300" required autocomplete="off" value="${echap(texte)}" placeholder="ex. l'imprimante de l'accueil n'imprime plus">
        <button class="btn btn-primary" type="submit">Continuer</button></div>
    </form>
    <p class="ou">Ou choisissez :</p>
    <div class="besoins portes">
      ${tuile('/panne', 'outil', 'Quelque chose ne marche pas', 'Une panne, une fuite, un message d\'erreur : c\'est là, mais ça ne fonctionne pas.')}
      ${tuile('/besoin', 'plus', 'J\'ai besoin de quelque chose', 'Un accès, du matériel, des travaux : je ne l\'ai pas encore.')}
    </div>${qui}</section>`;

// Ce que l'étiquette scannée a déjà dit : l'agent n'a plus qu'à décrire.
const dejaSu = (s) => (!s ? '' : `<div class="reconnu">${ICONES[s.appareil ? 'outil' : 'lieu']}<div><div class="t">${s.appareil ? `${echap(s.nom)} <span class="mono">${echap(s.appareil)}</span>` : 'Vous êtes ici'}</div>
  ${s.lieu ? `<div class="d">${echap(s.lieu)}</div>` : ''}</div><a href="/demande?oublier=1">Ce n'est pas ça</a></div>`);

export async function origineDe(req) {
  return reconnaitrePoste({ ip: req.ip, annonce: req.session.poste ?? '' });
}

export function prevenirEquipe(i) {
  const lien = config.urlPublique ? `\n\n${config.urlPublique}/traiter/intervention/${i.id}` : '';
  return notifier({
    to: i.equipe_courriel,
    sujet: `${i.gene === 2 ? 'DANGER : ' : ''}${GENRES[i.genre]}, ${i.domaine} : ${titreIntervention(i)}`,
    texte: `Demande n°${i.id}, de ${i.nom} ${i.prenom}${i.telephone ? `, joignable au ${i.telephone}` : ''}.\n\n${i.description}\n\nOù : ${i.lieu}`
      + `${i.repere ? ` (${i.repere})` : ''}${i.sur_place ? `\nSur place, demander : ${i.sur_place}` : ''}`
      + `${i.appareil ? `\nAppareil : ${i.appareil}` : i.poste_nom ? `\nPoste : ${i.poste_nom}${i.ip ? ` (${i.ip})` : ''}` : ''}${lien}`,
  });
}

export function monter(app) {
  const creer = exigerDroit('habilitation:creer');
  const actif = (req, res, next) => (interventionsActives() ? next() : res.redirect('/'));
  const garde = [exigerAuth, creer, actif];

  app.get('/demande', garde, (req, res) => {
    if (req.query.oublier === '1') {
      delete req.session.scan;
      delete req.session.brouillon;
      return res.redirect('/demande');
    }
    const b = req.session.brouillon ?? {};
    res.send(page(req, 'Nouvelle demande',
      portes({ avant: dejaSu(scanDe(req)), qui: identite(req), texte: b.texte ?? '', titre: b.texte && b.hesite ? 'C\'est une panne, ou quelque chose que vous n\'avez pas encore ?' : 'Que se passe-t-il ?' })));
  });

  app.post('/demande', garde, (req, res) => {
    const texte = net(req.body.texte, 300);
    if (!texte) return res.redirect('/demande');
    const domaines = listerDomaines({ actifs: true });
    const o = orienter(texte, { domaines, applications: listerApplications({ actives: true }) });
    req.session.brouillon = { texte, applicationId: o.application?.id ?? 0, compris: true };
    if (o.vers === 'depart') return res.redirect('/depart');
    if (o.vers === 'acces') return res.redirect('/habilitations/nouvelle');
    if (o.vers === 'perte' && materielActif()) return res.redirect('/materiel/signaler');
    if (!o.genre) {
      req.session.brouillon.hesite = true;
      return res.redirect('/demande');
    }
    // Un ordinateur ou un écran en plus : c'est le catalogue du matériel qui répond.
    if (o.genre === 'besoin' && o.domaine?.appareil && !o.domaine.logiciel && materielActif() && !o.domaine.besoin) return res.redirect('/habilitations/nouvelle?cat=materiel');
    if (o.domaine && o.domaine[o.genre]) return res.redirect(`/intervention/nouvelle?genre=${o.genre}&domaine=${o.domaine.id}`);
    res.redirect(`/${o.genre}`);
  });

  app.get('/panne', garde, (req, res) => {
    // Depuis « Mon matériel » : l'appareil est déjà connu.
    const m = nombre(req.query.materiel) ? materielParId(nombre(req.query.materiel)) : null;
    if (m && m.matricule && m.matricule === req.session.utilisateur.matricule) {
      req.session.brouillon = { appareil: m.inventaire, autre: true };
      const { domaine } = orienter(m.type_libelle, { domaines: listerDomaines({ actifs: true, genre: 'panne' }) });
      if (domaine) return res.redirect(`/intervention/nouvelle?genre=panne&domaine=${domaine.id}`);
    }
    res.send(page(req, 'Quelque chose ne marche pas',
      `<section class="phare">${dejaSu(scanDe(req))}<h2>De quoi s'agit-il ?</h2><div class="besoins">
        ${listerDomaines({ actifs: true, genre: 'panne' }).map((d) => tuile(`/intervention/nouvelle?genre=panne&domaine=${d.id}`, d.icone, d.libelle, d.panne)).join('')}
        ${materielActif() ? tuile('/materiel/signaler', 'alerte', 'Un appareil perdu ou volé', 'Ordinateur ou téléphone, à dire tout de suite') : ''}
      </div></section>
      <p class="aide">Ce n'est pas une panne ? <a href="/besoin">J'ai besoin de quelque chose</a></p>`));
  });

  app.get('/besoin', garde, (req, res) => {
    res.send(page(req, "J'ai besoin de quelque chose",
      `<section class="phare"><h2>De quoi avez-vous besoin ?</h2><div class="besoins">
        ${listerApplications({ actives: true }).length ? tuile('/habilitations/nouvelle', 'cle', 'Un accès à un logiciel', 'Pour vous ou pour un collègue') : ''}
        ${materielActif() ? tuile('/habilitations/nouvelle?cat=materiel', 'ordinateur', 'Du matériel informatique', 'Ordinateur, écran, téléphone') : ''}
        ${listerDomaines({ actifs: true, genre: 'besoin' }).map((d) => tuile(`/intervention/nouvelle?genre=besoin&domaine=${d.id}`, d.icone, d.libelle, d.besoin)).join('')}
      </div></section>
      <p class="aide">Quelque chose est cassé ou ne répond plus ? <a href="/panne">Signaler une panne</a></p>`));
  });

  // --- La page à remplir -------------------------------------------------------------------
  app.get('/intervention/nouvelle', garde, async (req, res) => {
    const u = req.session.utilisateur;
    const domaine = domaineParId(nombre(req.query.domaine));
    const genre = Object.hasOwn(GENRES, String(req.query.genre)) ? String(req.query.genre) : 'panne';
    if (!domaine?.actif) return res.redirect(`/${genre}`);
    const b = req.session.brouillon ?? {};
    const origine = await origineDe(req);
    const avant = habitudes(u.login);
    const panne = genre === 'panne';
    // Le poste connaît sa place ; sinon, la dernière fois que cet agent a demandé quelque chose.
    const iciConnu = origine.poste?.lieu ?? avant.lieu;
    const scan = scanDe(req);
    const lieu = b.lieu ?? (scan?.lieu || null) ?? (domaine.appareil === 'poste' ? iciConnu : '');
    const apps = domaine.logiciel ? listerApplications({ actives: true }) : [];
    const miens = domaine.appareil ? materielsDeAgent(u.matricule) : [];
    const surPoste = domaine.appareil === 'poste';
    const reconnu = surPoste && Boolean(origine.nom);

    const blocAppareil = scan?.appareil && (b.appareil ?? scan.appareil) === scan.appareil ? `<input type="hidden" name="appareil" value="${echap(scan.appareil)}"><input type="hidden" name="autre" value="1">` : !domaine.appareil ? '' : `
      ${reconnu ? `<div class="reconnu">${ICONES.ordinateur}<div><div class="t">Votre ordinateur : <span class="mono">${echap(origine.nom)}</span></div>
          <div class="d">Reconnu tout seul, vous n'avez rien à noter.</div></div></div>
        <label class="coche"><input type="checkbox" id="autre" name="autre" value="1"${b.autre ? ' checked' : ''}> Le problème est sur un autre appareil</label>` : ''}
      <div id="bloc-appareil"><label for="appareil">${surPoste ? "Nom ou numéro de l'appareil" : "Numéro collé sur l'appareil"} <span class="opt">(s'il y en a un)</span></label>
        <input id="appareil" name="appareil" maxlength="80" autocomplete="off" list="mes-appareils" value="${echap(b.appareil ?? '')}" placeholder="Sur l'étiquette, ex. PC-01001">
        <datalist id="mes-appareils">${miens.map((m) => `<option value="${echap(m.inventaire)}">${echap(nomMateriel(m))}</option>`).join('')}</datalist>
        <div class="champ-aide" id="appareil-connu" aria-live="polite"></div></div>`;

    res.send(page(req, panne ? 'Signaler une panne' : 'Demander des travaux ou un équipement',
      `${b.erreur ? `<div class="bandeau b-err" role="alert">${ICONES.alerte}<span>${echap(b.erreur)}</span></div>` : ''}
      <form method="post" action="/interventions" class="carte formulaire">
        <input type="hidden" name="genre" value="${genre}"><input type="hidden" name="domaineId" value="${domaine.id}">
        ${b.verifier ? `<div class="bandeau b-warn" role="alert">${ICONES.alerte}<div><div class="t">${b.verifier === 'besoin' ? 'On dirait que vous demandez quelque chose de nouveau.' : 'On dirait que quelque chose ne marche plus.'}</div>
            <div class="d">Dites-nous juste ce qui est vrai, tout ce que vous avez écrit est gardé.</div>
            <div class="actions" style="margin-top:12px"><button class="btn" name="sur" value="panne">C'est une panne</button>
              <button class="btn" name="sur" value="besoin">C'est un besoin nouveau</button></div></div></div>` : ''}
        <div class="compris"><span class="ico">${ICONES[domaine.icone] ?? ICONES.outil}</span>
          <div><div class="d">${scan?.appareil ? 'Vous signalez' : b.compris ? 'Nous avons compris' : 'Vous avez choisi'}</div><div class="t">${echap(GENRES[genre])} : ${echap(domaine.libelle)}</div></div>
          ${scan?.appareil ? '' : '<a href="/demande">Ce n\'est pas ça</a>'}</div>
        ${scan?.appareil && blocAppareil.startsWith('<input') ? dejaSu(scan) : ''}
        <fieldset class="etape-form"><legend>${panne ? 'Que se passe-t-il ?' : 'De quoi avez-vous besoin ?'}</legend>
          <label class="sr" for="description">${panne ? 'Décrivez la panne' : 'Décrivez votre besoin'}</label>
          <textarea id="description" name="description" required maxlength="2000" placeholder="${echap(panne ? `ex. ${domaine.panne}` : `ex. ${domaine.besoin ?? ''}`)}" aria-describedby="desc-aide">${echap(b.texte ?? '')}</textarea>
          <div id="desc-aide" class="champ-aide">Une phrase suffit. N'écrivez jamais le nom d'un patient.</div>
          ${apps.length ? `<label for="applicationId">Quel logiciel ? <span class="opt">(facultatif)</span></label>
            <select id="applicationId" name="applicationId"><option value="">Je ne sais pas, ou un autre</option>${apps.map((a) => `<option value="${a.id}"${a.id === Number(b.applicationId) ? ' selected' : ''}>${echap(a.libelle)}</option>`).join('')}</select>` : ''}
          ${blocAppareil}
        </fieldset>
        <fieldset class="etape-form"><legend>Où faut-il aller ?</legend>
          <label for="lieu">Bâtiment, étage, porte</label>
          <input id="lieu" name="lieu" required maxlength="300" autocomplete="off" list="lieux-trouves" value="${echap(lieu)}" placeholder="ex. bâtiment B, 2e étage, porte 214" aria-describedby="lieu-aide">
          <datalist id="lieux-trouves"></datalist>
          <div id="lieu-aide" class="champ-aide">${lieu && !b.lieu ? scan?.lieu ? "Lu sur l'étiquette. Corrigez-le si ce n'est pas là." : "C'est l'endroit que nous connaissons. Corrigez-le s'il a changé."
            : compterLieux() ? 'Tapez un numéro de porte ou un service, puis choisissez dans la liste.'
              : "Assez précis pour qu'on trouve sans vous : bâtiment, étage, porte."}</div>
          ${!lieu && iciConnu ? `<button class="btn btn-petit" type="button" id="ici" data-lieu="${echap(iciConnu)}" style="margin-top:10px">${ICONES.lieu}Là où je suis : ${echap(iciConnu)}</button>` : ''}
          <div class="grille2">
            <div><label for="telephone">Votre numéro <span class="opt">(poste ou portable)</span></label>
              <input id="telephone" name="telephone" type="tel" maxlength="40" autocomplete="tel" value="${echap(b.telephone ?? avant.telephone)}" placeholder="ex. 4512"></div>
            <div><label for="surPlace">Si vous êtes parti, qui demander ? <span class="opt">(facultatif)</span></label>
              <input id="surPlace" name="surPlace" maxlength="200" autocomplete="off" value="${echap(b.surPlace ?? avant.surPlace)}" placeholder="ex. la cadre de nuit, poste 4520"></div>
          </div>
        </fieldset>
        ${panne ? `<fieldset class="etape-form"><legend>C'est gênant à quel point ?</legend>
          <div class="radios">${GENES.map((l, i) => `<label class="radio"><input type="radio" name="gene" value="${i}"${i === Number(b.gene ?? 0) ? ' checked' : ''}> ${echap(l)}</label>`).join('')}</div>
          <div class="bandeau b-err" id="danger" style="margin:16px 0 0" hidden>${ICONES.alerte}<span>${domaine.equipe_telephone
            ? `N'attendez pas : appelez aussi l'équipe au <b>${echap(domaine.equipe_telephone)}</b>.` : "N'attendez pas la réponse : prévenez aussi votre cadre et l'astreinte."}</span></div>
        </fieldset>` : ''}
        ${identite(req)}
        <div class="actions"><button class="btn btn-primary btn-grand" type="submit">Envoyer</button><a class="btn btn-ghost" href="/">Annuler</a></div>
      </form>
      <script nonce="${req.nonce}">(function(){
        var $=function(i){return document.getElementById(i);},autre=$('autre'),bloc=$('bloc-appareil'),lieu=$('lieu'),liste=$('lieux-trouves'),ici=$('ici'),danger=$('danger'),attente;
        if(autre){var maj=function(){bloc.hidden=!autre.checked;if(!autre.checked)$('appareil').value='';};autre.addEventListener('change',maj);bloc.hidden=!autre.checked;}
        var etiquette=$('appareil');
        if(etiquette)etiquette.addEventListener('change',function(){var dit=$('appareil-connu');dit.textContent='';if(etiquette.value.length<2)return;
          fetch('/api/appareil?n='+encodeURIComponent(etiquette.value)).then(function(r){return r.json();}).then(function(d){if(!d.nom)return;
            dit.textContent='Reconnu : '+d.nom+(d.lieu?', '+d.lieu:'');if(d.lieu&&!lieu.value)lieu.value=d.lieu;}).catch(function(){});});
        if(ici)ici.addEventListener('click',function(){lieu.value=ici.getAttribute('data-lieu');ici.hidden=true;lieu.focus();});
        lieu.addEventListener('input',function(){clearTimeout(attente);if(lieu.value.length<2)return;
          attente=setTimeout(function(){fetch('/api/lieux?q='+encodeURIComponent(lieu.value)).then(function(r){return r.json();}).then(function(d){
            liste.innerHTML='';d.lieux.forEach(function(n){var o=document.createElement('option');o.value=n;liste.appendChild(o);});}).catch(function(){});},180);});
        if(danger){var voir=function(){danger.hidden=document.querySelector('input[name=gene]:checked').value!=='2';};
          document.querySelectorAll('input[name=gene]').forEach(function(r){r.addEventListener('change',voir);});voir();}
      })();</script>`));
  });

  app.post('/interventions', garde, async (req, res) => {
    const u = req.session.utilisateur;
    const r = req.body;
    const genre = Object.hasOwn(GENRES, r.sur) ? r.sur : r.genre;
    const domaine = domaineParId(nombre(r.domaineId));
    const saisie = {
      texte: net(r.description, 2000), lieu: net(r.lieu, 300), telephone: net(r.telephone, 40), surPlace: net(r.surPlace, 200),
      appareil: net(r.appareil, 80), autre: r.autre === '1', applicationId: nombre(r.applicationId), gene: Number(r.gene) || 0,
    };
    const refaire = (plus) => {
      req.session.brouillon = { ...saisie, ...plus };
      res.redirect(`/intervention/nouvelle?genre=${genre === 'besoin' ? 'besoin' : 'panne'}&domaine=${domaine?.id ?? 0}`);
    };
    // Une question, une seule fois, quand les mots disent le contraire de la porte choisie.
    const lu = orienter(saisie.texte).genre;
    if (!r.sur && lu && lu !== genre) return refaire({ verifier: lu });
    let i;
    try {
      i = creerIntervention(u.login, {
        genre, domaineId: domaine?.id ?? 0, description: saisie.texte, gene: saisie.gene, telephone: saisie.telephone, surPlace: saisie.surPlace,
        // Une panne ne doit jamais rester bloquée faute de matricule dans l'annuaire : l'identifiant de connexion suffit.
        agent: { matricule: u.matricule || u.login.toUpperCase(), nom: u.nom, prenom: '', email: u.email },
        lieu: saisie.lieu, appareil: saisie.appareil, applicationId: saisie.applicationId, origine: await origineDe(req),
      });
    } catch (e) {
      return refaire({ erreur: e.message });
    }
    delete req.session.brouillon;
    delete req.session.scan;
    prevenirEquipe(i);
    res.redirect(`/interventions/${i.id}?envoyee=1`);
  });

  // L'étiquette suffit : l'agent voit ce qu'il a tapé, et l'endroit se remplit tout seul.
  app.get('/api/appareil', exigerAuth, (req, res) => {
    if (!peut(req.session.utilisateur.role, 'habilitation:creer')) return res.status(403).json({});
    const m = equipementParId(parEtiquette(String(req.query.n ?? ''))?.id ?? 0);
    res.json(m && !m.attribuable && m.etat !== 'sorti' ? { nom: nomEquipement(m), lieu: m.lieu ?? '' } : {});
  });

  app.get('/api/lieux', exigerAuth, (req, res) => {
    if (!peut(req.session.utilisateur.role, 'habilitation:creer')) return res.status(403).json({ lieux: [] });
    res.json({ lieux: chercherLieux(String(req.query.q ?? '').slice(0, 100)).map((l) => l.nom) });
  });
}
