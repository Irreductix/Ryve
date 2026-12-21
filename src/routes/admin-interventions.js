// Administration des pannes et travaux : équipes, domaines, lieux, inventaire des postes.

import { exigerAuth, exigerDroit } from '../roles.js';
import { listerSites, listerUfs } from '../habilitations.js';
import {
  listerEquipes, enregistrerEquipe, supprimerEquipe, listerDomaines, domaineParId, enregistrerDomaine, ajouterDomainesCourants, ICONES_DOMAINE,
} from '../equipes.js';
import { chercherLieux, compterLieux, creerLieu, modifierRepere, retirerLieu, lieuxEcrits, rattacherLieu } from '../lieux.js';
import { compterPostes } from '../postes.js';
import { config } from '../config.js';
import { echap, ICONES, page, pageErreur, pluriel } from '../ui.js';
import { nombre } from './outils.js';

const PAR_PAGE = 100;

const formulaireEquipe = (e = null) => {
  const s = e?.id ?? 'neuve';
  const v = (x) => echap(x ?? '');
  return `<form method="post" action="/admin/interventions/equipes"><input type="hidden" name="id" value="${e?.id ?? ''}">
    <div class="grille2">
      <div><label for="libelle-${s}">Nom</label><input id="libelle-${s}" name="libelle" required maxlength="80" value="${v(e?.libelle)}" placeholder="ex. Biomédical"></div>
      <div><label for="courriel-${s}">Courriel prévenu à chaque demande <span class="opt">(facultatif)</span></label><input id="courriel-${s}" name="courriel" type="email" maxlength="200" value="${v(e?.courriel)}"></div>
      <div><label for="telephone-${s}">Téléphone en cas de danger <span class="opt">(montré à l'agent)</span></label><input id="telephone-${s}" name="telephone" maxlength="40" value="${v(e?.telephone)}" placeholder="ex. 4444"></div>
      ${config.authMode === 'ldap' ? `<div><label for="groupe-${s}">Groupe de l'annuaire <span class="opt">(il fait alors foi)</span></label><input id="groupe-${s}" name="groupe" maxlength="300" value="${v(e?.groupe)}" placeholder="ex. GRP_SUPPORT_INFO"></div>`
        : `<input type="hidden" name="groupe" value="${v(e?.groupe)}">`}
    </div>
    <label for="membres-${s}">Membres <span class="opt">(identifiants de connexion, séparés par des virgules)</span></label>
    <textarea id="membres-${s}" name="membres" maxlength="4000" style="min-height:60px">${echap((e?.membres ?? []).join(', '))}</textarea>
    <label class="coche"><input type="checkbox" name="voitPostes" value="1"${e?.voit_postes ? ' checked' : ''}> Cette équipe voit le nom, l'adresse IP et l'inventaire des postes</label>
    <div class="actions"><button class="btn${e ? '' : ' btn-primary'}" type="submit">${e ? 'Enregistrer' : 'Créer l\'équipe'}</button></div></form>`;
};

export function monter(app) {
  const admin = exigerDroit('admin:gerer');
  const acteur = (req) => req.session.utilisateur.login;
  const geste = (chemin, retour, fn) => app.post(chemin, exigerAuth, admin, (req, res) => {
    try {
      res.redirect(fn(req) || retour);
    } catch (e) {
      res.status(400).send(pageErreur(req, 'Modification refusée', e.message, retour));
    }
  });

  app.get('/admin/interventions', exigerAuth, admin, (req, res) => {
    const equipes = listerEquipes();
    const domaines = listerDomaines();
    const sansMembre = equipes.filter((e) => !e.membres.length && !e.groupe);
    res.send(page(req, 'Pannes et travaux',
      `${domaines.length ? '' : `<div class="carte"><h2>Réunir toutes les demandes techniques ici</h2>
          <p class="aide">Les agents signalent une panne d'ordinateur, une fuite d'eau ou une porte bloquée au même endroit, et chaque demande part chez la bonne équipe.
            Tant qu'aucun domaine n'est déclaré, rien n'apparaît. Commencez par la liste courante : trois équipes, douze domaines, tout se modifie ensuite.</p>
          <form method="post" action="/admin/interventions/courants"><button class="btn btn-primary">Partir de la liste courante</button></form></div>`}
      ${sansMembre.length && domaines.length ? `<div class="bandeau b-warn">${ICONES.alerte}<span>${sansMembre.map((e) => echap(e.libelle)).join(', ')} : aucun membre. Seuls les administrateurs voient ces demandes.</span></div>` : ''}
      <section><h2>Équipes</h2>
        ${equipes.map((e) => `<details class="bloc"><summary class="bloc-tete"><h2>${echap(e.libelle)}</h2><span class="c">${pluriel(e.membres.length, 'membre')}${e.groupe ? `, groupe ${echap(e.groupe)}` : ''}</span></summary>
          <div style="padding:18px 20px">${formulaireEquipe(e)}
            <form method="post" action="/admin/interventions/equipes/${e.id}/supprimer" data-confirmer="Supprimer cette équipe ?" style="margin-top:12px"><button class="btn btn-danger btn-petit">Supprimer l'équipe</button></form></div></details>`).join('')}
        <details class="bloc"><summary class="bloc-tete"><h2>Ajouter une équipe</h2></summary><div style="padding:18px 20px">${formulaireEquipe()}</div></details></section>
      ${domaines.length ? `<section><h2>Domaines</h2>
        <p class="aide">Ce que l'agent choisit. Les exemples lui parlent ; les mots servent à comprendre sa phrase et à trouver l'équipe.</p>
        <div class="bloc"><table><caption>Domaines de panne et de travaux</caption><thead><tr><th scope="col">Domaine</th><th scope="col">Équipe</th><th scope="col">Panne</th><th scope="col">Besoin</th><th scope="col">État</th><th scope="col"><span class="sr">Action</span></th></tr></thead>
          <tbody>${domaines.map((d) => `<tr><td><b>${echap(d.libelle)}</b></td><td>${echap(d.equipe)}</td><td>${d.panne ? echap(d.panne) : '<span class="rien">non proposé</span>'}</td><td>${d.besoin ? echap(d.besoin) : '<span class="rien">non proposé</span>'}</td>
            <td>${d.actif ? '<span class="puce p-fait">ouvert</span>' : '<span class="puce p-neutre">fermé</span>'}</td><td class="acts"><a class="btn btn-petit" href="/admin/interventions/domaines/${d.id}">Modifier<span class="sr"> ${echap(d.libelle)}</span></a></td></tr>`).join('')}</tbody></table></div></section>` : ''}`,
      equipes.length ? `<a class="btn btn-primary" href="/admin/interventions/domaines/nouveau">${ICONES.plus}Ajouter un domaine</a>` : ''));
  });

  geste('/admin/interventions/courants', '/admin/interventions', (req) => { ajouterDomainesCourants(acteur(req)); });
  geste('/admin/interventions/equipes', '/admin/interventions', (req) => {
    const b = req.body;
    enregistrerEquipe(acteur(req), { id: nombre(b.id), libelle: b.libelle, courriel: b.courriel, telephone: b.telephone, groupe: b.groupe, voitPostes: b.voitPostes === '1', membres: b.membres ?? '' });
  });
  geste('/admin/interventions/equipes/:id/supprimer', '/admin/interventions', (req) => { supprimerEquipe(acteur(req), nombre(req.params.id)); });

  app.get('/admin/interventions/domaines/:id', exigerAuth, admin, (req, res) => {
    const d = domaineParId(nombre(req.params.id));
    if (!d && req.params.id !== 'nouveau') return res.status(404).send(pageErreur(req, 'Introuvable', 'Domaine introuvable.', '/admin/interventions'));
    const radio = (valeur, libelle) => `<label class="radio"><input type="radio" name="appareil" value="${valeur}"${(d?.appareil ?? '') === valeur ? ' checked' : ''}> ${libelle}</label>`;
    res.send(page(req, d ? `Domaine : ${d.libelle}` : 'Ajouter un domaine',
      `<form method="post" action="/admin/interventions/domaines" class="carte formulaire"><input type="hidden" name="id" value="${d?.id ?? ''}">
        <div class="grille2">
          <div><label for="libelle">Nom, dans les mots de l'agent</label><input id="libelle" name="libelle" required maxlength="80" value="${echap(d?.libelle ?? '')}" placeholder="ex. Lit, brancard, fauteuil"></div>
          <div><label for="equipeId">Équipe qui reçoit</label><select id="equipeId" name="equipeId" required>${listerEquipes().map((e) => `<option value="${e.id}"${e.id === d?.equipe_id ? ' selected' : ''}>${echap(e.libelle)}</option>`).join('')}</select></div>
          <div><label for="panne">Exemples de panne <span class="opt">(vide : pas proposé)</span></label><input id="panne" name="panne" maxlength="200" value="${echap(d?.panne ?? '')}"></div>
          <div><label for="besoin">Exemples de besoin <span class="opt">(vide : pas proposé)</span></label><input id="besoin" name="besoin" maxlength="200" value="${echap(d?.besoin ?? '')}"></div>
          <div><label for="icone">Dessin</label><select id="icone" name="icone">${Object.entries(ICONES_DOMAINE).map(([c, l]) => `<option value="${c}"${c === d?.icone ? ' selected' : ''}>${l}</option>`).join('')}</select></div>
        </div>
        <label for="mots">Mots qui y mènent <span class="opt">(séparés par des virgules, sans accent si vous voulez)</span></label>
        <textarea id="mots" name="mots" maxlength="1000">${echap(d?.mots ?? '')}</textarea>
        <fieldset class="etape-form" style="margin-top:20px"><legend>Cela concerne un appareil ?</legend>
          <div class="radios">${radio('', 'Non, un endroit')}${radio('poste', "L'ordinateur de l'agent, reconnu tout seul")}${radio('autre', 'Un autre appareil, à désigner')}</div>
          <label class="coche"><input type="checkbox" name="logiciel" value="1"${d?.logiciel ? ' checked' : ''}> Demander aussi quel logiciel est concerné</label>
          <label class="coche"><input type="checkbox" name="actif" value="1"${!d || d.actif ? ' checked' : ''}> Proposé aux agents</label></fieldset>
        <div class="actions"><button class="btn btn-primary" type="submit">Enregistrer</button><a class="btn btn-ghost" href="/admin/interventions">Retour</a></div></form>`));
  });
  geste('/admin/interventions/domaines', '/admin/interventions', (req) => {
    const b = req.body;
    enregistrerDomaine(acteur(req), { ...b, id: nombre(b.id), equipeId: nombre(b.equipeId), logiciel: b.logiciel === '1', actif: b.actif === '1' });
  });

  // --- Lieux ------------------------------------------------------------------------------
  app.get('/admin/lieux', exigerAuth, admin, (req, res) => {
    const q = String(req.query.q ?? '').slice(0, 100);
    const p = nombre(req.query.page) || 1;
    const total = compterLieux(q, { actifs: false });
    const lieux = chercherLieux(q, { limite: PAR_PAGE, offset: (p - 1) * PAR_PAGE, actifs: false });
    const ecrits = p === 1 && !q ? lieuxEcrits() : [];
    const suite = (n) => `/admin/lieux?${echap(new URLSearchParams({ ...(q ? { q } : {}), page: String(n) }).toString())}`;
    res.send(page(req, 'Lieux',
      `<p class="aide">Le plan de l'établissement, pièce par pièce. Les agents y choisissent une porte au lieu de la décrire, et le technicien sait où aller. Sans lui, l'agent écrit le lieu à la main.</p>
      <form method="get" action="/admin/lieux" class="filtres"><div style="flex:1 1 260px"><label for="q">Rechercher</label><input id="q" name="q" type="search" value="${echap(q)}" placeholder="Porte, nom, bâtiment, service"></div>
        <button class="btn" type="submit">${ICONES.loupe}Rechercher</button></form>
      ${lieux.length ? `<div class="bloc"><table><caption>Lieux</caption><thead><tr><th scope="col">Lieu</th><th scope="col">Service</th><th scope="col">Repère pour le trouver</th><th scope="col"><span class="sr">Action</span></th></tr></thead>
        <tbody>${lieux.map((l) => `<tr><td>${echap(l.nom)}${l.actif ? '' : ' <span class="puce p-neutre">retiré</span>'}</td><td>${l.uf_code ? echap(`${l.uf_code} ${l.uf_libelle}`) : ''}</td>
          <td><form method="post" action="/admin/lieux/${l.id}/repere" class="ligne-motif"><input name="repere" maxlength="300" value="${echap(l.repere ?? '')}" aria-label="Repère de ${echap(l.nom)}" placeholder="ex. après les ascenseurs, à gauche"><button class="btn btn-petit">Noter</button></form></td>
          <td class="acts"><form method="post" action="/admin/lieux/${l.id}/retirer"><button class="btn btn-petit">${l.actif ? 'Retirer' : 'Remettre'}<span class="sr"> ${echap(l.nom)}</span></button></form></td></tr>`).join('')}</tbody></table>
        <div class="bloc-pied">${pluriel(total, 'lieu', 'x')}${p > 1 ? ` <a href="${suite(p - 1)}">Page précédente</a>` : ''}${p * PAR_PAGE < total ? ` <a href="${suite(p + 1)}">Page suivante</a>` : ''} <a href="/etiquettes/lieux${q ? `?q=${encodeURIComponent(q)}` : ''}">Imprimer les étiquettes des portes</a></div></div>`
        : `<div class="vide">${q ? 'Aucun lieu ne correspond.' : 'Aucun lieu pour l\'instant. Les services techniques tiennent souvent ce fichier : importez-le. Sans lui, le plan se remplit ici, à partir de ce que les agents écrivent.'}</div>`}
      ${ecrits.length ? `<div class="bloc"><div class="bloc-tete"><h2>Écrits à la main par les agents</h2></div>
        <table><caption>Lieux écrits à la main</caption><thead><tr><th scope="col">Ce qu'ils ont écrit</th><th scope="col">Demandes</th><th scope="col">Lieu du plan, ou vide pour l'ajouter tel quel</th></tr></thead>
        <tbody>${ecrits.map((e) => `<tr><td>${echap(e.texte)}</td><td class="num">${e.n}</td><td><form method="post" action="/admin/lieux/rattacher" class="ligne-motif"><input type="hidden" name="texte" value="${echap(e.texte)}">
          <input name="lieu" maxlength="300" list="plan" autocomplete="off" aria-label="Lieu du plan pour ${echap(e.texte)}" placeholder="ex. B214"><button class="btn btn-petit">Mettre au plan</button></form></td></tr>`).join('')}</tbody></table></div>
        <datalist id="plan">${chercherLieux('', { limite: 1000 }).map((l) => `<option value="${echap(l.nom)}"></option>`).join('')}</datalist>` : ''}
      <form method="post" action="/admin/lieux" class="carte"><h2>Ajouter un lieu</h2><div class="grille2">
        <div><label for="siteId">Site</label><select id="siteId" name="siteId"><option value="">Non précisé</option>${listerSites().map((s) => `<option value="${s.id}">${echap(s.nom)}</option>`).join('')}</select></div>
        <div><label for="batiment">Bâtiment</label><input id="batiment" name="batiment" maxlength="60" placeholder="ex. B"></div>
        <div><label for="etage">Étage</label><input id="etage" name="etage" maxlength="40" placeholder="ex. 2, ou 0 pour le rez-de-chaussée"></div>
        <div><label for="porte">Porte</label><input id="porte" name="porte" maxlength="40" placeholder="ex. B214"></div>
        <div><label for="libelle">Nom</label><input id="libelle" name="libelle" maxlength="120" placeholder="ex. Bureau des admissions"></div>
        <div><label for="ufId">Service</label><select id="ufId" name="ufId"><option value="">Non précisé</option>${listerUfs().map((x) => `<option value="${x.id}">${echap(`${x.code} ${x.libelle}`)}</option>`).join('')}</select></div></div>
        <label for="repere">Repère pour le trouver <span class="opt">(facultatif)</span></label><input id="repere" name="repere" maxlength="300">
        <div class="actions"><button class="btn btn-primary" type="submit">${ICONES.plus}Ajouter</button></div></form>`,
      `<a class="btn btn-primary" href="/admin/import">${ICONES.televerser}Importer un tableur</a>`));
  });
  geste('/admin/lieux', '/admin/lieux', (req) => {
    const b = req.body;
    creerLieu(acteur(req), { siteId: nombre(b.siteId), batiment: b.batiment, etage: b.etage, porte: b.porte, libelle: b.libelle, ufId: nombre(b.ufId), repere: b.repere });
  });
  geste('/admin/lieux/rattacher', '/admin/lieux', (req) => { rattacherLieu(acteur(req), req.body.texte, req.body.lieu); });
  geste('/admin/lieux/:id/repere', '/admin/lieux', (req) => { modifierRepere(acteur(req), nombre(req.params.id), req.body.repere); });
  geste('/admin/lieux/:id/retirer', '/admin/lieux', (req) => { retirerLieu(acteur(req), nombre(req.params.id)); });

  // --- Inventaire des postes ------------------------------------------------------------------
  app.get('/admin/postes', exigerAuth, admin, (req, res) => {
    const adresse = config.urlPublique || 'https://ryve.etablissement.local';
    res.send(page(req, 'Inventaire des postes',
      `<p class="aide">${compterPostes() ? `${pluriel(compterPostes(), 'poste')} ${compterPostes() >= 2 ? 'connus' : 'connu'}. ` : ''}Trois moyens de reconnaître le poste d'un agent, du plus simple au plus complet. Ils se cumulent.</p>
      <div class="bloc"><div class="bloc-tete"><h2>1. Rien à installer</h2></div><div style="padding:16px 20px">
        <p>L'adresse IP est lue à chaque demande, et le DNS interne donne le nom du poste quand il le connaît. Derrière un proxy, il faut <code>TRUST_PROXY=true</code>.
          ${config.posteDns ? 'La recherche par le DNS est active.' : 'La recherche par le DNS est coupée (<code>POSTE_DNS=non</code>).'}</p></div></div>
      <div class="bloc"><div class="bloc-tete"><h2>2. Un raccourci sur le bureau</h2></div><div style="padding:16px 20px">
        <p>Déployé par stratégie de groupe, il annonce le nom du poste à coup sûr, même en DHCP :</p>
        <p><code class="copier">${echap(adresse)}/?poste=%ComputerName%</code></p></div></div>
      <div class="bloc"><div class="bloc-tete"><h2>3. L'inventaire complet, sans se déplacer</h2></div><div style="padding:16px 20px">
        <p>Un script PowerShell, sans installation, envoie modèle, numéro de série, mémoire, disques, écrans et adresses. Il ne relève ni le nom de l'utilisateur, ni ses fichiers, ni ses logiciels.</p>
        <ol><li>Créez un jeton « Inventaire des postes » dans <a href="/admin/api">API</a> : il permet d'envoyer un inventaire, et rien d'autre.</li>
          <li>Téléchargez <a href="/inventaire-poste.ps1" download>inventaire-poste.ps1</a> et relisez-le.</li>
          <li>Essayez-le sur un poste, puis planifiez-le par stratégie de groupe : au démarrage et une fois par jour.</li></ol>
        <p><code class="copier">powershell -ExecutionPolicy Bypass -File inventaire-poste.ps1 -Adresse ${echap(adresse)} -Jeton rgs_...</code></p>
        <p>Le détail est dans <a href="https://github.com/Irreductix/Ryve/blob/main/docs/POSTES.md">docs/POSTES.md</a>.</p></div></div>`,
      '<a class="btn btn-ghost" href="/postes">Voir les postes</a>'));
  });
}
