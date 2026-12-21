// Contrats d'entretien et pièces détachées : les écrans de l'équipe.

import { exigerAuth } from '../roles.js';
import { equipesDe } from '../equipes.js';
import { nomsActeurs } from '../administration.js';
import { equipesLues, entretient, listerEquipements, nomEquipement } from '../equipements.js';
import {
  listerContrats, contratParId, enregistrerContrat, couvrir, etatContrat, listerPieces, pieceParId, enregistrerPiece, approvisionner, mouvementsDe,
} from '../contrats.js';
import { tracer } from '../audit.js';
import { fichierCsv } from '../csv.js';
import { aujourdhui } from '../registre.js';
import { REPRISES } from '../reprise.js';
import { echap, ICONES, page, pageErreur, item, dateFr, quand, pluriel } from '../ui.js';
import { nombre } from './outils.js';
import { lecture, ecriture, mesEquipes, champEquipe, equipeChoisie, euros } from './equipements.js';

const puceContrat = (c) => {
  const e = etatContrat(c);
  return `<span class="puce ${{ ok: 'p-fait', decider: 'p-anomalie', fini: 'p-danger', clos: 'p-neutre' }[e.cle]}">${e.libelle.toLowerCase()}${e.avant ? ` avant le ${echap(dateFr(e.avant))}` : ''}</span>`;
};

export function monter(app) {
  const qui = (req) => req.session.utilisateur.login;
  const lire = [exigerAuth, lecture];
  const ecrire = [exigerAuth, ecriture];
  const lisible = (req, x) => (x && equipesLues(req.session.utilisateur).includes(x.equipe_id) ? x : null);
  const absent = (req, res, quoi, retour) => res.status(404).send(pageErreur(req, 'Introuvable', `${quoi} introuvable.`, retour));
  const geste = (chemin, retour, fn) => app.post(chemin, ecrire, (req, res) => {
    try {
      res.redirect(fn(req) || retour(req));
    } catch (e) {
      res.status(400).send(pageErreur(req, 'Modification refusée', e.message, retour(req)));
    }
  });

  // Mêmes titres que le modèle d'import : ce qui sort peut être corrigé dans Excel et revenir.
  const exporter = (chemin, quoi, lignes) => app.get(chemin, lire, (req, res) => {
    const donnees = lignes(equipesLues(req.session.utilisateur));
    tracer(qui(req), `${quoi}:exporter`, { details: { lignes: donnees.length } });
    res.type('text/csv; charset=utf-8').attachment(`${quoi}-${aujourdhui()}.csv`).send(fichierCsv([REPRISES[quoi].modele[0], ...donnees]));
  });
  const nombreFr = (n) => (n === null ? '' : String(n).replace('.', ','));
  exporter('/contrats/export.csv', 'contrats', (equipes) => listerContrats(equipes).map((c) => [c.numero, c.libelle, c.prestataire, c.telephone, c.courriel, dateFr(c.debut), dateFr(c.fin), c.preavis_jours,
    nombreFr(c.montant), c.couverture, listerEquipements({ contratId: c.id, limite: 100000 }).map((m) => m.inventaire).join(', '), c.clos ? 'clos' : 'en cours']));
  exporter('/pieces/export.csv', 'pieces', (equipes) => listerPieces(equipes).map((p) => [p.reference, p.libelle, p.quantite, p.seuil, p.emplacement, p.fournisseur, nombreFr(p.prix)]));
  const enTete = (req, quoi) => `<a class="btn btn-ghost" href="/${quoi}/export.csv">Exporter</a>${mesEquipes(req.session.utilisateur).length ? `<a class="btn btn-ghost" href="/equipements/importer#${quoi}">Importer un fichier</a>` : ''}`;

  // --- Contrats ---------------------------------------------------------------------------------
  const formContrat = (u, c = null) => {
    const v = (x) => echap(x ?? '');
    return `<form method="post" action="/contrats" class="carte formulaire"><h2>${c ? 'Modifier le contrat' : 'Ajouter un contrat'}</h2><input type="hidden" name="id" value="${c?.id ?? ''}">
      <div class="grille2">${c ? `<input type="hidden" name="equipeId" value="${c.equipe_id}">` : champEquipe(mesEquipes(u))}
        <div><label for="libelle">Objet du contrat</label><input id="libelle" name="libelle" required maxlength="160" value="${v(c?.libelle)}" placeholder="ex. Maintenance des ascenseurs"></div>
        <div><label for="prestataire">Société</label><input id="prestataire" name="prestataire" required maxlength="120" value="${v(c?.prestataire)}"></div>
        <div><label for="telephone">Téléphone du dépannage</label><input id="telephone" name="telephone" maxlength="40" value="${v(c?.telephone)}"></div>
        <div><label for="numero">Numéro du contrat</label><input id="numero" name="numero" maxlength="80" value="${v(c?.numero)}"></div>
        <div><label for="courriel">Courriel</label><input id="courriel" name="courriel" type="email" maxlength="200" value="${v(c?.courriel)}"></div>
        <div><label for="montant">Montant par an (euros)</label><input id="montant" name="montant" maxlength="20" inputmode="decimal" value="${v(c?.montant)}"></div>
        <div><label for="debut">Début</label><input id="debut" name="debut" type="date" value="${v(c?.debut)}"></div>
        <div><label for="fin">Fin</label><input id="fin" name="fin" type="date" value="${v(c?.fin)}"></div>
        <div><label for="preavisJours">Préavis <span class="opt">(jours avant la fin pour décider)</span></label><input id="preavisJours" name="preavisJours" type="number" min="0" max="730" value="${c?.preavis_jours ?? 90}"></div></div>
      <label for="couverture">Ce qui est compris</label><textarea id="couverture" name="couverture" maxlength="1000" placeholder="ex. pièces et main-d'œuvre, intervention sous 4 heures, jour et nuit">${v(c?.couverture)}</textarea>
      ${c ? `<label class="coche"><input type="checkbox" name="clos" value="1"${c.clos ? ' checked' : ''}> Contrat clos, remplacé ou abandonné</label>` : ''}
      <div class="actions"><button class="btn btn-primary" type="submit">Enregistrer</button></div></form>`;
  };

  app.get('/contrats', lire, (req, res) => {
    const u = req.session.utilisateur;
    const contrats = listerContrats(equipesLues(u));
    const total = contrats.filter((c) => !c.clos).reduce((s, c) => s + (c.montant ?? 0), 0);
    res.send(page(req, 'Contrats',
      `${contrats.length ? `<div class="bloc"><table><caption>Contrats d'entretien</caption><thead><tr><th scope="col">Contrat</th><th scope="col">Dépannage</th><th scope="col">Équipements</th><th scope="col">Fin</th><th scope="col">État</th></tr></thead>
        <tbody>${contrats.map((c) => `<tr><td><a class="nom" href="/contrats/${c.id}">${echap(c.libelle)}</a><span class="sous">${echap(c.prestataire)}</span></td><td class="num">${echap(c.telephone ?? '')}</td><td class="num">${c.nb}</td><td class="num">${echap(dateFr(c.fin))}</td><td>${puceContrat(c)}</td></tr>`).join('')}</tbody></table>
        ${total ? `<div class="bloc-pied">${euros(total)} par an, contrats clos exclus.</div>` : ''}</div>`
        : '<div class="vide">Aucun contrat. Une fois déclaré, son numéro de dépannage s\'affiche dans chaque demande sur un appareil couvert.</div>'}
      ${mesEquipes(u).length ? `<details class="bloc" style="margin-top:22px"><summary class="bloc-tete"><h2>Ajouter un contrat</h2></summary><div style="padding:18px 20px">${formContrat(u)}</div></details>` : ''}`, enTete(req, 'contrats')));
  });
  geste('/contrats', (req) => (nombre(req.body.id) ? `/contrats/${nombre(req.body.id)}` : '/contrats'), (req) =>
    `/contrats/${enregistrerContrat(qui(req), { ...req.body, id: nombre(req.body.id), equipeId: equipeChoisie(req.session.utilisateur, req.body.equipeId), clos: req.body.clos === '1' })}`);

  app.get('/contrats/:id', lire, (req, res) => {
    const u = req.session.utilisateur;
    const c = lisible(req, contratParId(nombre(req.params.id)));
    if (!c) return absent(req, res, 'Contrat', '/contrats');
    const agit = entretient(u, c.equipe_id);
    const parc = listerEquipements({ contratId: c.id, limite: 500 });
    res.send(page(req, c.libelle,
      `<div class="bloc"><div class="paires">${item('Société', echap(c.prestataire))}${item('Dépannage', echap(c.telephone ?? 'Non précisé'))}${item('Numéro', echap(c.numero ?? 'Non précisé'))}
          ${item('Du', echap(dateFr(c.debut) || 'Non précisé'))}${item('Au', echap(dateFr(c.fin) || 'Sans date'))}${item('Préavis', pluriel(c.preavis_jours, 'jour'))}
          ${c.montant !== null ? item('Par an', euros(c.montant)) : ''}${c.courriel ? item('Courriel', echap(c.courriel)) : ''}${item('Équipe', echap(c.equipe))}</div>
        ${c.couverture ? `<div class="bloc-pied">${echap(c.couverture)}</div>` : ''}</div>
      <div class="bloc"><div class="bloc-tete"><h2>Équipements couverts</h2><span class="c">${c.nb}</span></div>
        ${parc.map((m) => `<div class="piece"><div><div class="f"><a href="/equipements/${m.id}">${echap(nomEquipement(m))}</a></div><div class="m mono">${echap(m.inventaire)}</div></div><div class="d">${m.lieu ? `<span class="m">${echap(m.lieu)}</span>` : ''}
          ${agit ? `<form method="post" action="/contrats/${c.id}/equipements"><input type="hidden" name="retirer" value="${m.id}"><button class="btn btn-petit">Retirer<span class="sr"> ${echap(m.inventaire)}</span></button></form>` : ''}</div></div>`).join('') || '<div class="vide">Aucun équipement rattaché.</div>'}
        ${agit ? `<form method="post" action="/contrats/${c.id}/equipements" style="padding:16px 20px"><label for="inventaires">Ajouter des équipements <span class="opt">(numéros d'inventaire, collés depuis un tableur si vous voulez)</span></label>
          <textarea id="inventaires" name="inventaires" required class="mono" style="min-height:60px"></textarea><div class="actions"><button class="btn" type="submit">Rattacher</button></div></form>` : ''}</div>
      ${agit ? `<details class="bloc"><summary class="bloc-tete"><h2>Modifier</h2></summary><div style="padding:18px 20px">${formContrat(u, c)}</div></details>` : ''}`,
      '', { sous: puceContrat(c) }));
  });
  geste('/contrats/:id/equipements', (req) => `/contrats/${nombre(req.params.id)}`, (req) => {
    const c = contratParId(nombre(req.params.id));
    if (!c || !entretient(req.session.utilisateur, c.equipe_id)) throw new Error('Contrat introuvable.');
    couvrir(qui(req), c.id, req.body.inventaires, { retirer: nombre(req.body.retirer) });
  });

  // --- Pièces -----------------------------------------------------------------------------------
  const formPiece = (u, p = null) => {
    const v = (x) => echap(x ?? '');
    return `<form method="post" action="/pieces" class="carte formulaire"><h2>${p ? 'Modifier la pièce' : 'Ajouter une pièce'}</h2><input type="hidden" name="id" value="${p?.id ?? ''}">
      <div class="grille2">${p ? `<input type="hidden" name="equipeId" value="${p.equipe_id}">` : champEquipe(mesEquipes(u))}
        <div><label for="libelle">Nom</label><input id="libelle" name="libelle" required maxlength="160" value="${v(p?.libelle)}" placeholder="ex. Batterie de pousse-seringue"></div>
        <div><label for="reference">Référence</label><input id="reference" name="reference" required maxlength="80" value="${v(p?.reference)}"></div>
        ${p ? '' : '<div><label for="quantite">Combien en stock</label><input id="quantite" name="quantite" type="number" min="0" value="0"></div>'}
        <div><label for="seuil">Prévenir quand il en reste <span class="opt">(0 : jamais)</span></label><input id="seuil" name="seuil" type="number" min="0" value="${p?.seuil ?? 0}"></div>
        <div><label for="emplacement">Où elle est rangée</label><input id="emplacement" name="emplacement" maxlength="120" value="${v(p?.emplacement)}" placeholder="ex. B003, étagère 2"></div>
        <div><label for="fournisseur">Fournisseur</label><input id="fournisseur" name="fournisseur" maxlength="120" value="${v(p?.fournisseur)}"></div>
        <div><label for="prix">Prix unitaire (euros)</label><input id="prix" name="prix" maxlength="20" inputmode="decimal" value="${v(p?.prix)}"></div></div>
      ${p ? `<label class="coche"><input type="checkbox" name="retiree" value="1"${p.actif ? '' : ' checked'}> Ne plus la proposer</label>` : ''}
      <div class="actions"><button class="btn btn-primary" type="submit">Enregistrer</button></div></form>`;
  };
  const puceStock = (p) => (p.quantite === 0 ? '<span class="puce p-danger">épuisée</span>' : p.seuil && p.quantite <= p.seuil ? '<span class="puce p-anomalie">à commander</span>' : '');

  app.get('/pieces', lire, (req, res) => {
    const u = req.session.utilisateur;
    const q = String(req.query.q ?? '').slice(0, 100);
    const pieces = listerPieces(equipesLues(u), { q });
    res.send(page(req, 'Pièces détachées',
      `<form method="get" action="/pieces" class="filtres"><div style="flex:1 1 260px"><label for="q">Rechercher</label><input id="q" name="q" type="search" value="${echap(q)}" placeholder="Nom, référence, emplacement, fournisseur"></div><button class="btn" type="submit">${ICONES.loupe}Rechercher</button></form>
      ${pieces.length ? `<div class="bloc"><table><caption>Pièces détachées</caption><thead><tr><th scope="col">Pièce</th><th scope="col">Rangée</th><th scope="col">En stock</th><th scope="col">Alerte</th></tr></thead>
        <tbody>${pieces.map((p) => `<tr><td><a class="nom" href="/pieces/${p.id}">${echap(p.libelle)}</a><span class="sous mono">${echap(p.reference)}</span></td><td>${echap(p.emplacement ?? '')}</td><td class="num">${p.quantite}</td><td>${puceStock(p)}</td></tr>`).join('')}</tbody></table></div>`
        : `<div class="vide">${q ? 'Aucune pièce ne correspond.' : 'Aucune pièce. Une fois déclarées, elles se décomptent depuis la demande où elles servent.'}</div>`}
      ${mesEquipes(u).length ? `<details class="bloc" style="margin-top:22px"><summary class="bloc-tete"><h2>Ajouter une pièce</h2></summary><div style="padding:18px 20px">${formPiece(u)}</div></details>` : ''}`, enTete(req, 'pieces')));
  });
  geste('/pieces', (req) => (nombre(req.body.id) ? `/pieces/${nombre(req.body.id)}` : '/pieces'), (req) => {
    enregistrerPiece(qui(req), { ...req.body, id: nombre(req.body.id), equipeId: equipeChoisie(req.session.utilisateur, req.body.equipeId), actif: req.body.retiree !== '1' });
  });

  app.get('/pieces/:id', lire, (req, res) => {
    const u = req.session.utilisateur;
    const p = lisible(req, pieceParId(nombre(req.params.id)));
    if (!p) return absent(req, res, 'Pièce', '/pieces');
    const nomDe = nomsActeurs();
    const agit = entretient(u, p.equipe_id);
    const mouvements = mouvementsDe(p.id);
    const miennes = equipesDe(u);
    const forme = (g, libelle, aide, classe) => `<form method="post" action="/pieces/${p.id}/${g}" class="ligne-motif"><input name="quantite" type="number" required min="0" style="width:120px" aria-label="${aide}"><input name="motif" maxlength="200" placeholder="${g === 'recevoir' ? 'ex. commande du 12 mars' : 'Raison, facultative'}" aria-label="${libelle} : précision"><button class="${classe}">${libelle}</button></form>`;
    res.send(page(req, p.libelle,
      `<div class="bloc"><div class="paires">${item('En stock', String(p.quantite))}${item('Alerte à', p.seuil ? String(p.seuil) : 'Aucune')}${item('Rangée', echap(p.emplacement ?? 'Non précisé'))}
        ${item('Fournisseur', echap(p.fournisseur ?? 'Non précisé'))}${item('Prix unitaire', p.prix === null ? 'Non précisé' : euros(p.prix))}${item('Équipe', echap(p.equipe))}</div></div>
      ${agit ? `<section class="decision" aria-labelledby="stock"><h2 id="stock">Une livraison</h2>${forme('recevoir', 'Ajouter au stock', 'Combien sont arrivées', 'btn btn-primary')}
        <details><summary>Corriger après comptage</summary>${forme('compter', 'Fixer le stock', 'Combien il y en a vraiment', 'btn')}</details></section>` : ''}
      <div class="bloc"><div class="bloc-tete"><h2>Mouvements</h2></div>${mouvements.length ? `<table><caption>Entrées et sorties</caption><thead><tr><th scope="col">Quand</th><th scope="col">Combien</th><th scope="col">Pourquoi</th><th scope="col">Par</th></tr></thead>
        <tbody>${mouvements.map((x) => `<tr><td class="num">${echap(quand(x.cree_le))}</td><td class="num">${x.quantite > 0 ? '+' : ''}${x.quantite}</td><td>${echap(x.motif ?? '')}${x.materiel_id ? ` <a href="/equipements/${x.materiel_id}">${echap(x.inventaire)}</a>` : ''}${x.intervention_id && miennes.length ? ` <a href="/interventions/${x.intervention_id}">demande n° ${x.intervention_id}</a>` : ''}</td><td>${echap(nomDe(x.auteur))}</td></tr>`).join('')}</tbody></table>` : '<div class="vide">Aucun mouvement.</div>'}</div>
      ${agit ? `<details class="bloc"><summary class="bloc-tete"><h2>Modifier</h2></summary><div style="padding:18px 20px">${formPiece(u, p)}</div></details>` : ''}`,
      '', { sous: `<span class="mono">${echap(p.reference)}</span> ${puceStock(p)}` }));
  });
  geste('/pieces/:id/:geste', (req) => `/pieces/${nombre(req.params.id)}`, (req) => {
    const p = pieceParId(nombre(req.params.id));
    if (!p || !entretient(req.session.utilisateur, p.equipe_id)) throw new Error('Pièce introuvable.');
    if (!['recevoir', 'compter'].includes(String(req.params.geste))) throw new Error('Geste inconnu.');
    approvisionner(qui(req), p.id, { geste: String(req.params.geste), quantite: req.body.quantite, motif: req.body.motif });
  });
}
