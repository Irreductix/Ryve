// Connexion et déconnexion.

import crypto from 'node:crypto';

import { config } from '../config.js';
import { authentifierDetail, expliquerErreurLdap } from '../auth.js';
import { tracer } from '../audit.js';
import { estBloque, enregistrerEchec, reinitialiser } from '../connexion.js';
import { memoriserCompteAnnuaire } from '../administration.js';
import { suivreGroupes } from '../equipes.js';
import { pageConnexion } from '../ui.js';
import { inactiviteDe } from '../sessions.js';
import { cheminSur } from './outils.js';

const MESSAGES = {
  identifiants: 'Identifiants invalides ou rôle non attribué.',
  role: 'Compte reconnu, mais aucun rôle Ryve ne lui est attribué. Demandez à la DSI de vous ajouter au groupe voulu.',
  injoignable: "L'annuaire est injoignable pour le moment. Réessayez dans quelques minutes ; un compte local de secours reste utilisable.",
};

const FINS = {
  inactivite: 'Personne ne s\'est servi de Ryve depuis un moment : la session a été fermée, pour que nul ne demande à votre place.',
  journee: 'La journée est passée : redonnez votre mot de passe.',
};

export function monter(app) {
  app.get('/connexion', (req, res) => {
    if (req.session.utilisateur) return res.redirect('/');
    res.send(pageConnexion(req, { info: Object.hasOwn(FINS, String(req.query.fin)) ? FINS[String(req.query.fin)] : '' }));
  });
  // La page le demande tant que quelqu'un écrit, pour que la session ne tombe pas au milieu d'une phrase.
  app.get('/session', (req, res) => { res.status(req.session.utilisateur ? 204 : 401).end(); });
  app.post('/connexion', async (req, res) => {
    const login = String(req.body.login ?? '').trim().slice(0, 200);
    const cle = `${req.ip}|${login.toLowerCase()}`;
    if (estBloque(cle)) {
      tracer(login || '?', 'auth:bloque', { details: { ip: req.ip } });
      return res.status(429).send(pageConnexion(req, { erreur: 'Trop de tentatives. Réessayez dans dix minutes.' }));
    }
    const { utilisateur: u, motif, detail, groupes } = await authentifierDetail(login, String(req.body.motDePasse ?? ''));
    if (!u) {
      if (motif === 'injoignable') {
        console.error(`[${config.nom}] annuaire injoignable : ${detail}`);
        tracer(login || '?', 'auth:annuaire-injoignable', { details: { ip: req.ip, erreur: String(detail).slice(0, 300) } });
        return res.status(503).send(pageConnexion(req, { erreur: MESSAGES.injoignable }));
      }
      if (motif === 'role') {
        tracer(login, 'auth:sans-role', { details: { ip: req.ip, groupes: String(detail).slice(0, 300) } });
        return res.status(403).send(pageConnexion(req, { erreur: MESSAGES.role }));
      }
      enregistrerEchec(cle);
      const raison = expliquerErreurLdap(detail);
      tracer(login || '?', 'auth:echec', { details: { ip: req.ip, ...(raison ? { raison } : {}) } });
      return res.status(401).send(pageConnexion(req, { erreur: MESSAGES.identifiants }));
    }
    reinitialiser(cle);
    if (u.source === 'ldap') {
      memoriserCompteAnnuaire(u);
      suivreGroupes(u.login, groupes);
    }
    // Le poste annoncé par le raccourci du bureau survit à la connexion.
    const { poste, apres } = req.session;
    req.session.regenerate((err) => {
      if (err) return res.status(500).send(pageConnexion(req, { erreur: 'Erreur de session.' }));
      Object.assign(req.session, { utilisateur: u, debut: Date.now(), inactivite: inactiviteDe(u) });
      if (req.session.inactivite) req.session.cookie.maxAge = req.session.inactivite;
      if (poste) req.session.poste = poste;
      req.session.csrf = crypto.randomBytes(24).toString('hex');
      tracer(u.login, 'auth:succes', { details: { role: u.role, source: u.source, ...(u.secours ? { secours: true } : {}) } });
      res.redirect(cheminSur(apres, '/'));
    });
  });
  app.get('/deconnexion', (req, res) => {
    const login = req.session.utilisateur?.login;
    const seule = req.query.fin === 'inactivite';
    req.session.destroy(() => {
      if (login) tracer(login, 'auth:deconnexion', seule ? { details: { inactivite: true } } : {});
      res.redirect(seule ? '/connexion?fin=inactivite' : '/connexion');
    });
  });
}
