// Postes de travail : retrouver un ordinateur par son nom, son adresse ou sa place, et lire son inventaire.

import { exigerAuth, peut } from '../roles.js';
import { voitPostes, equipesDe } from '../equipes.js';
import { listerPostes, compterPostes, posteParId, constats, situerPoste, supprimerPoste, materielDuPoste } from '../postes.js';
import { reconnaitreLieu } from '../lieux.js';
import { listerInterventions, titreIntervention } from '../interventions.js';
import { creerMateriel, listerTypes, materielParId, nomDetenteur } from '../materiel.js';
import { echap, ICONES, page, pageErreur, item, quand, pluriel } from '../ui.js';
import { nombre } from './outils.js';
import { historiqueReplie } from './materiel.js';
import { nomsActeurs } from '../administration.js';

const PAR_PAGE = 50;
const go = (n) => (n === null || n === undefined ? '' : n >= 1000 ? `${(n / 1000).toFixed(1).replace('.', ',')} To` : `${String(n).replace('.', ',')} Go`);

// L'inventaire tel qu'un technicien le lit au téléphone. `ip` : l'adresse d'où la demande est partie.
export function resumePoste(p, ip = '') {
  const alertes = constats(p);
  const adresses = p.adresses.map((a) => `<code class="copier">${echap(a.ip)}</code>${a.mac ? ` <span class="mat">${echap(a.mac)}</span>` : ''}`).join('<br>');
  return `${alertes.length ? `<ul class="constats">${alertes.map((a) => `<li>${echap(a)}</li>`).join('')}</ul>` : ''}
    <div class="paires">
      ${item('Nom du poste', `<code class="copier">${echap(p.nom)}</code>`)}
      ${item(p.adresses.length >= 2 ? 'Adresses IP' : 'Adresse IP', adresses || 'Inconnue')}
      ${ip && !p.adresses.some((a) => a.ip === ip) ? item('Adresse au moment de la demande', `<code class="copier">${echap(ip)}</code>`) : ''}
      ${p.modele || p.fabricant ? item('Modèle', echap(`${p.fabricant} ${p.modele}`.trim())) : ''}
      ${p.numero_serie ? item('Numéro de série', `<code class="copier">${echap(p.numero_serie)}</code>`) : ''}
      ${p.systeme ? item('Système', echap(p.systeme)) : ''}
      ${p.processeur ? item('Processeur', echap(p.processeur)) : ''}
      ${p.memoire_go ? item('Mémoire', go(p.memoire_go)) : ''}
      ${p.disques.length ? item('Disques', p.disques.map((d) => `${echap(d.nom)} ${go(d.libre_go)} libres sur ${go(d.taille_go)}`).join('<br>')) : ''}
      ${p.ecrans.length ? item('Écrans', p.ecrans.map((e) => `${echap(e.modele || 'Écran')}${e.numero_serie ? ` <span class="mat">${echap(e.numero_serie)}</span>` : ''}`).join('<br>')) : ''}
      ${p.demarre_le ? item('Démarré', echap(quand(p.demarre_le))) : ''}
      ${item('Inventaire reçu', p.vu_le ? echap(quand(p.vu_le)) : 'Jamais')}
    </div>`;
}

export function monter(app) {
  const voir = (req, res, next) => (voitPostes(req.session.utilisateur) ? next()
    : res.status(403).send(pageErreur(req, 'Accès refusé', "L'inventaire des postes est réservé aux équipes informatiques.")));
  const agir = (u) => peut(u.role, 'materiel:gerer') || equipesDe(u).length > 0;

  app.get('/postes', exigerAuth, voir, (req, res) => {
    const q = String(req.query.q ?? '').slice(0, 100);
    const vue = ['muets', 'sans-lieu'].includes(String(req.query.vue)) ? String(req.query.vue) : '';
    const p = nombre(req.query.page) || 1;
    const total = compterPostes({ q, vue });
    const lignes = listerPostes({ q, vue, limite: PAR_PAGE, offset: (p - 1) * PAR_PAGE });
    const tuile = (cle, libelle, n) => `<a class="chiffre" href="/postes${cle ? `?vue=${cle}` : ''}"${cle === vue ? ' aria-current="true"' : ''}><div class="t">${libelle}</div><div class="v">${n}</div></a>`;
    const suite = (n) => `/postes?${echap(new URLSearchParams({ ...(q ? { q } : {}), ...(vue ? { vue } : {}), page: String(n) }).toString())}`;
    res.send(page(req, 'Postes de travail',
      `<div class="chiffres">${tuile('', 'Postes connus', compterPostes())}${tuile('sans-lieu', 'Sans emplacement', compterPostes({ vue: 'sans-lieu' }))}${tuile('muets', 'Muets depuis 30 jours', compterPostes({ vue: 'muets' }))}</div>
      <form method="get" action="/postes" class="filtres">${vue ? `<input type="hidden" name="vue" value="${vue}">` : ''}
        <div style="flex:1 1 260px"><label for="q">Rechercher</label><input id="q" name="q" type="search" value="${echap(q)}" placeholder="Nom, adresse IP ou MAC, modèle, série, lieu"></div>
        <button class="btn" type="submit">${ICONES.loupe}Rechercher</button></form>
      ${lignes.length ? `<div class="bloc"><table><caption>Postes de travail</caption><thead><tr><th scope="col">Poste</th><th scope="col">Où</th><th scope="col">Adresse IP</th><th scope="col">Modèle</th><th scope="col">Inventaire</th></tr></thead>
        <tbody>${lignes.map((x) => `<tr><td><a class="nom mono" href="/postes/${x.id}">${echap(x.nom)}</a>${x.partage ? '<span class="sous">session distante</span>' : ''}</td><td>${x.lieu ? echap(x.lieu) : '<span class="rien">Inconnu</span>'}</td>
          <td class="num">${echap(x.ip ?? '')}</td><td>${echap(`${x.fabricant} ${x.modele}`.trim())}</td><td class="num">${x.vu_le ? echap(quand(x.vu_le)) : 'jamais'}</td></tr>`).join('')}</tbody></table>
        <div class="bloc-pied">${pluriel(total, 'poste')}${p > 1 ? ` <a href="${suite(p - 1)}">Page précédente</a>` : ''}${p * PAR_PAGE < total ? ` <a href="${suite(p + 1)}">Page suivante</a>` : ''}</div></div>`
        : `<div class="vide">${q || vue ? 'Aucun poste ne correspond.' : `Aucun poste n'a encore envoyé son inventaire.${peut(req.session.utilisateur.role, 'admin:gerer') ? ' <a href="/admin/postes">Mettre en place l\'inventaire</a>' : ''}`}</div>`}`));
  });

  app.get('/postes/:id', exigerAuth, voir, (req, res) => {
    const u = req.session.utilisateur;
    const p = posteParId(nombre(req.params.id));
    if (!p) return res.status(404).send(pageErreur(req, 'Introuvable', 'Poste introuvable.', '/postes'));
    const parc = materielDuPoste(p);
    const m = parc ? materielParId(parc) : null;
    const types = peut(u.role, 'materiel:gerer') ? listerTypes({ actifs: true }) : [];
    const pannes = listerInterventions({ posteId: p.id, equipes: u.role === 'controleur' ? null : equipesDe(u), recentes: true, limite: 10 });
    res.send(page(req, `Poste ${p.nom}`,
      `<section class="aller" aria-label="Emplacement"><div class="ou-aller"><div class="libelle">Où il se trouve</div><div class="grand">${echap(p.lieu ?? 'Emplacement inconnu')}</div>${p.repere ? `<div class="dit">${echap(p.repere)}</div>` : ''}</div></section>
      ${p.partage ? `<div class="bandeau">${ICONES.ordinateur}<span>Ce poste sert des sessions distantes : une demande qui en part ne dit pas où est l'agent, qui doit alors nommer son poste.</span></div>` : ''}
      <div class="bloc"><div class="bloc-tete"><h2>Inventaire</h2></div>${resumePoste(p)}</div>
      ${m ? `<div class="bandeau">${ICONES.boite}<span>Au parc sous le numéro <a href="/materiel/${m.id}">${echap(m.inventaire)}</a>${m.attribution_id ? `, confié à ${echap(nomDetenteur(m))}` : ''}.</span></div>` : ''}
      ${!m && types.length && !p.partage ? `<form method="post" action="/postes/${p.id}/parc" class="carte"><h2>L'ajouter au parc</h2>
          <div class="grille2"><div><label for="inventaire">Numéro d'inventaire</label><input id="inventaire" name="inventaire" required maxlength="60" value="${echap(p.nom)}"></div>
            <div><label for="typeId">Type</label><select id="typeId" name="typeId">${types.map((t) => `<option value="${t.id}">${echap(t.libelle)}</option>`).join('')}</select></div></div>
          <div class="actions"><button class="btn">Ajouter au parc</button></div></form>` : ''}
      ${agir(u) && !p.partage ? `<form method="post" action="/postes/${p.id}/situer" class="carte"><label for="lieu">${p.lieu ? 'Il a changé de place ?' : 'Dire où il se trouve'}</label>
          <div class="ligne-motif"><input id="lieu" name="lieu" required maxlength="300" list="lieux-trouves" autocomplete="off" placeholder="Bâtiment, étage, porte"><button class="btn">Enregistrer</button></div><datalist id="lieux-trouves"></datalist></form>
          <script nonce="${req.nonce}">(function(){var l=document.getElementById('lieu'),d=document.getElementById('lieux-trouves');
            l.addEventListener('input',function(){if(l.value.length<2)return;fetch('/api/lieux?q='+encodeURIComponent(l.value)).then(function(r){return r.json();}).then(function(x){
              d.innerHTML='';x.lieux.forEach(function(n){var o=document.createElement('option');o.value=n;d.appendChild(o);});}).catch(function(){});});})();</script>` : ''}
      ${pannes.length ? `<div class="bloc"><div class="bloc-tete"><h2>Pannes sur ce poste</h2></div>${pannes.map((i) => `<div class="piece"><div><div class="f"><a href="/interventions/${i.id}">${echap(titreIntervention(i))}</a></div><div class="m">${echap(quand(i.cree_le))}</div></div></div>`).join('')}</div>` : ''}
      ${historiqueReplie('poste', p.id, nomsActeurs())}
      ${peut(u.role, 'admin:gerer') ? `<form method="post" action="/postes/${p.id}/supprimer" data-confirmer="Retirer ce poste de l'inventaire ? Il reviendra à son prochain envoi."><button class="btn btn-danger">Retirer de l'inventaire</button></form>` : ''}`));
  });

  app.post('/postes/:id/:geste', exigerAuth, voir, (req, res, next) => {
    const u = req.session.utilisateur;
    const p = posteParId(nombre(req.params.id));
    if (!p) return res.status(404).send(pageErreur(req, 'Introuvable', 'Poste introuvable.', '/postes'));
    try {
      if (req.params.geste === 'situer' && agir(u)) {
        const { lieu, libre } = reconnaitreLieu(req.body.lieu);
        if (!lieu && !libre) throw new Error('Indiquez le lieu.');
        situerPoste(u.login, p.id, { lieuId: lieu?.id ?? null, libre, force: true });
      } else if (req.params.geste === 'parc' && peut(u.role, 'materiel:gerer')) {
        creerMateriel(u.login, { inventaire: req.body.inventaire, typeId: nombre(req.body.typeId), modele: `${p.fabricant} ${p.modele}`.trim(), numeroSerie: p.numero_serie });
      } else if (req.params.geste === 'supprimer' && peut(u.role, 'admin:gerer')) {
        supprimerPoste(u.login, p.id);
        return res.redirect('/postes');
      } else return next();
    } catch (e) {
      return res.status(400).send(pageErreur(req, 'Action impossible', e.message, `/postes/${p.id}`));
    }
    res.redirect(`/postes/${p.id}`);
  });
}
