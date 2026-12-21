// API en lecture, dépôt de l'inventaire des postes (docs/API.md), et gestion de ses jetons par l'administrateur.

import express from 'express';

import { exigerAuth, exigerDroit } from '../roles.js';
import { enregistrerInventaire } from '../postes.js';
import { USAGES, jetonValide, creerJeton, listerJetons, revoquerJeton, habilitationsApi, accesAgentApi, applicationsApi, equipementsApi, entretiensApi } from '../api.js';
import { echap, page, pageErreur, dateFr } from '../ui.js';
import { nombre } from './outils.js';

export function routeurApi() {
  const r = express.Router();
  r.use((req, res, next) => {
    res.set('Cache-Control', 'no-store');
    const m = /^Bearer\s+(\S+)$/i.exec(String(req.headers.authorization ?? ''));
    const j = m ? jetonValide(m[1]) : null;
    if (!j) return res.status(401).set('WWW-Authenticate', 'Bearer').json({ erreur: 'Jeton absent, inconnu ou révoqué.' });
    // Le jeton de l'inventaire est posé sur tous les postes : il dépose, et ne lit rien.
    if (j.usage === 'inventaire') {
      return req.method === 'POST' && req.path === '/postes' ? next() : res.status(403).json({ erreur: "Ce jeton ne permet que d'envoyer l'inventaire d'un poste." });
    }
    if (req.method !== 'GET') return res.status(405).set('Allow', 'GET').json({ erreur: 'API en lecture seule.' });
    req.jeton = j;
    next();
  });
  const repondre = (fn) => (req, res) => {
    try {
      const resultat = fn(req);
      if (resultat === null) return res.status(404).json({ erreur: 'Introuvable.' });
      res.json(resultat);
    } catch (e) {
      res.status(400).json({ erreur: e.message });
    }
  };
  r.post('/postes', express.json({ limit: '64kb' }), (req, res) => {
    try {
      const p = enregistrerInventaire(req.body, { ip: req.ip });
      res.status(201).json({ poste: p.nom });
    } catch (e) {
      res.status(400).json({ erreur: e.message });
    }
  });
  r.get('/demandes', repondre((req) => habilitationsApi({
    enAttente: true, application: String(req.query.application ?? ''), apres: nombre(req.query.apres), limite: nombre(req.query.limite) || 100,
  })));
  r.get('/habilitations', repondre((req) => habilitationsApi({
    statut: String(req.query.etat ?? ''), application: String(req.query.application ?? ''),
    modifieDepuis: String(req.query.modifie_depuis ?? ''), apres: nombre(req.query.apres), limite: nombre(req.query.limite) || 100,
  })));
  r.get('/agents/:matricule/acces', repondre((req) => accesAgentApi(req.params.matricule, { tous: req.query.tous === '1' })));
  r.get('/applications', repondre(() => ({ applications: applicationsApi() })));
  r.get('/equipements', repondre((req) => equipementsApi({ equipe: String(req.query.equipe ?? ''), reformes: req.query.reformes === '1', apres: nombre(req.query.apres), limite: nombre(req.query.limite) || 100 })));
  r.get('/entretiens', repondre((req) => entretiensApi({ equipe: String(req.query.equipe ?? ''), avant: String(req.query.avant ?? ''), limite: nombre(req.query.limite) || 500 })));
  r.use((req, res) => res.status(404).json({ erreur: 'Point d’accès inconnu. Voir docs/API.md.' }));
  // Un corps illisible ou trop gros reste une erreur de l'appelant, en JSON.
  // eslint-disable-next-line no-unused-vars
  r.use((err, req, res, next) => res.status(err.status ?? 400).json({ erreur: 'Corps de requête illisible ou trop volumineux.' }));
  return r;
}

export function monter(app) {
  const admin = exigerDroit('admin:gerer');

  // Le jeton neuf n'est affiché que dans la réponse à sa création : il ne passe ni par la session ni par la base.
  const pageJetons = (req, nouveau = null) => {
    const lignes = listerJetons().map((j) => `<tr>
        <td>${echap(j.nom)}<span class="sous">${echap(j.prefixe)}…, ${echap((USAGES[j.usage] ?? j.usage).toLowerCase())}</span></td>
        <td>${echap(dateFr(j.cree_le))}</td>
        <td>${j.dernier_usage ? `${echap(dateFr(j.dernier_usage))}<span class="sous">${j.usages} appel${j.usages >= 2 ? 's' : ''}</span>` : 'jamais'}</td>
        <td>${j.actif ? '<span class="tag t-executee">actif</span>' : '<span class="tag t-revoquee">révoqué</span>'}</td>
        <td class="acts">${j.actif ? `<form method="post" action="/admin/api/${j.id}/revoquer" data-confirmer="Révoquer ce jeton ? L'outil qui l'utilise perdra l'accès."><button class="btn btn-danger btn-petit">Révoquer<span class="sr"> ${echap(j.nom)}</span></button></form>` : ''}</td></tr>`).join('');
    return page(req, 'API en lecture',
        `${nouveau ? `<div class="bandeau b-ok"><div><div class="t">Jeton créé pour « ${echap(nouveau.nom)} »</div>
            <div class="d">Copiez-le maintenant : il ne sera plus affiché.</div>
            <code class="hash" style="display:inline-block;margin-top:6px;user-select:all">${echap(nouveau.jeton)}</code></div></div>` : ''}
        <p class="aide">GLPI, la supervision ou un script lisent les demandes en attente, les accès d'un agent, le parc entretenu et les entretiens prévus, sans pouvoir rien modifier.
          Chaque outil a son jeton, révocable à tout moment. Mode d'emploi : <a href="https://github.com/Irreductix/Ryve/blob/main/docs/API.md">docs/API.md</a>.</p>
        <div class="deux-col">
          <section><h2>Jetons</h2>
            ${lignes ? `<div class="bloc"><table><caption>Jetons de l'API</caption><thead><tr><th scope="col">Outil</th><th scope="col">Créé le</th><th scope="col">Dernier appel</th><th scope="col">État</th><th scope="col"><span class="sr">Action</span></th></tr></thead><tbody>${lignes}</tbody></table></div>`
              : '<div class="vide">Aucun jeton.</div>'}
          </section>
          <form method="post" action="/admin/api" class="carte">
            <h2>Nouveau jeton</h2>
            <label for="nom-jeton">Outil qui l'utilisera</label>
            <input id="nom-jeton" name="nom" required maxlength="80" placeholder="ex. GLPI, supervision Centreon">
            <label for="usage">Ce qu'il permet</label>
            <select id="usage" name="usage"><option value="lecture">Lire le registre, sans rien modifier</option><option value="inventaire">Envoyer l'inventaire des postes, sans rien lire</option></select>
            <div class="actions"><button class="btn btn-primary" type="submit">Créer le jeton</button></div>
          </form>
        </div>`);
  };

  app.get('/admin/api', exigerAuth, admin, (req, res) => res.send(pageJetons(req)));

  app.post('/admin/api', exigerAuth, admin, (req, res) => {
    let jeton;
    try {
      ({ jeton } = creerJeton(req.session.utilisateur.login, req.body.nom, String(req.body.usage ?? 'lecture')));
    } catch (e) {
      return res.status(400).send(pageErreur(req, 'Jeton non créé', e.message, '/admin/api'));
    }
    res.set('Cache-Control', 'no-store').send(pageJetons(req, { nom: String(req.body.nom).trim(), jeton }));
  });

  app.post('/admin/api/:id/revoquer', exigerAuth, admin, (req, res) => {
    try {
      revoquerJeton(req.session.utilisateur.login, nombre(req.params.id));
    } catch (e) {
      return res.status(400).send(pageErreur(req, 'Révocation impossible', e.message, '/admin/api'));
    }
    res.redirect('/admin/api');
  });
}
