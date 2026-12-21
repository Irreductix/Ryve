// Étiquettes à imprimer, et ce qui se passe quand on les scanne.

import { exigerAuth, peut } from '../roles.js';
import { equipesLues, listerEquipements, compterEquipements, equipementParId, nomEquipement, parEtiquette } from '../equipements.js';
import { equipesDe, interventionsActives, listerDomaines, listerEquipes } from '../equipes.js';
import { listerMateriels, compterMateriels, materielParId, materielActif, nomMateriel } from '../materiel.js';
import { chercherLieux, compterLieux, lieuParId } from '../lieux.js';
import { listerInterventions, titreIntervention } from '../interventions.js';
import { orienter } from '../orientation.js';
import { getParametre } from '../parametres.js';
import { ouvrirDb } from '../db.js';
import { tracer } from '../audit.js';
import { FORMATS, LIBRES, MAX_ETIQUETTES, lireReglage, adresseDe, adresseDouteuse, finesse, planche } from '../etiquettes.js';
import { config } from '../config.js';
import { echap, ICONES, page, pageErreur, pluriel } from '../ui.js';
import { nombre } from './outils.js';
import { tagService } from './equipements.js';

const net = (v, max = 100) => String(v ?? '').trim().slice(0, max);
const numerosDe = (v) => [...new Set(net(v, 40000).split(/[\s,;]+/).filter(Boolean))];

// Trois sujets, un seul écran : ce qu'on étiquette, d'où vient la liste, ce qui s'écrit.
const SUJETS = {
  equipements: {
    titre: 'Étiquettes des équipements', retour: '/equipements', un: ['équipement', 's'], cles: ['vue', 'type', 'q'],
    permis: (u) => equipesLues(u).length > 0,
    criteres: (u, q) => ({ equipes: equipesLues(u), vue: ['arret', 'oublies'].includes(q.vue) ? q.vue : '', typeId: nombre(q.type), q: net(q.q) }),
    compter: compterEquipements, lister: (c) => listerEquipements({ ...c, limite: MAX_ETIQUETTES }),
    trouver: (u, n) => [equipementParId(parEtiquette(n)?.id ?? 0)].filter((m) => m && equipesLues(u).includes(m.equipe_id)),
    faire: (m) => ({ chemin: `/e/${encodeURIComponent(m.inventaire)}`, numero: m.inventaire, titre: nomEquipement(m), equipe: m.equipe_id }),
  },
  materiel: {
    titre: 'Étiquettes du matériel', retour: '/materiel', un: ['matériel', 's'], cles: ['etat', 'type', 'q'],
    permis: (u) => peut(u.role, 'materiel:lire'),
    criteres: (u, q) => ({ etat: net(q.etat, 20), typeId: nombre(q.type), q: net(q.q) }),
    compter: compterMateriels, lister: (c) => listerMateriels({ ...c, limite: MAX_ETIQUETTES }),
    trouver: (u, n) => [materielParId(parEtiquette(n)?.id ?? 0)].filter((m) => m?.attribuable),
    faire: (m) => ({ chemin: `/e/${encodeURIComponent(m.inventaire)}`, numero: m.inventaire, titre: nomMateriel(m), equipe: 0 }),
  },
  lieux: {
    titre: 'Étiquettes des portes', retour: '/admin/lieux', un: ['lieu', 'x'], cles: ['q'],
    permis: (u) => peut(u.role, 'admin:gerer') || equipesDe(u).length > 0,
    criteres: (u, q) => ({ q: net(q.q) }),
    compter: (c) => compterLieux(c.q), lister: (c) => chercherLieux(c.q, { limite: MAX_ETIQUETTES }),
    // La même porte existe souvent dans deux bâtiments : on imprime les deux, le nom complet les départage.
    trouver: (u, n) => chercherLieux(n, { limite: 200 }).filter((l) => l.porte.toLowerCase() === n.toLowerCase()),
    faire: (l) => ({ chemin: `/l/${l.id}`, numero: l.porte || l.libelle.slice(0, 24), titre: l.nom, equipe: 0 }),
  },
};

export const SCAN_MINUTES = 30;
// Ce que la dernière étiquette scannée a appris, le temps de remplir la demande.
export function scanDe(req) {
  const s = req.session.scan;
  if (s && Date.now() - s.le < SCAN_MINUTES * 60000) return s;
  delete req.session.scan;
  return null;
}

export function monter(app) {
  const cle = (req) => `etiquettes:${req.session.utilisateur.login.toLowerCase()}`;
  const garde = [exigerAuth, (req, res, next) => {
    const s = Object.hasOwn(SUJETS, req.params.quoi) ? SUJETS[req.params.quoi] : null;
    if (!s) return next('route');
    if (!s.permis(req.session.utilisateur)) return res.status(403).send(pageErreur(req, 'Accès refusé', "Ces étiquettes s'impriment dans l'équipe qui s'en occupe."));
    res.locals.s = s;
    next();
  }];

  app.get('/etiquettes/:quoi', garde, (req, res) => {
    const u = req.session.utilisateur;
    const { s } = res.locals;
    const quoi = String(req.params.quoi);
    let r;
    try {
      r = lireReglage(JSON.parse(getParametre(cle(req), '{}')));
    } catch {
      r = lireReglage();
    }
    const criteres = s.criteres(u, req.query);
    const seul = net(req.query.numero);
    const total = seul ? 1 : s.compter(criteres);
    const [exemple] = seul ? s.trouver(u, seul) : s.lister(criteres);
    if (!exemple) return res.send(page(req, s.titre, `<div class="vide">Rien à étiqueter ici. <a href="${s.retour}">Revenir à la liste</a></div>`));
    const adresse = adresseDe(s.faire(exemple).chemin);
    const filtres = s.cles.filter((k) => req.query[k]).map((k) => `<input type="hidden" name="f_${k}" value="${echap(net(req.query[k]))}">`).join('');
    const option = (c, l) => `<option value="${c}"${c === r.format ? ' selected' : ''}>${l}</option>`;
    const champ = (n, l, v, plus = '') => `<div><label for="${n}">${l}</label><input id="${n}" name="${n}" inputmode="decimal" maxlength="6" value="${String(v).replace('.', ',')}"${plus}></div>`;
    res.send(page(req, s.titre,
      `${adresseDouteuse() ? `<div class="bandeau b-warn">${ICONES.alerte}<div><div class="t">Un téléphone ne trouvera pas cette adresse</div>
        <div class="d">Renseignez <code>APP_URL</code> avec l'adresse définitive de ${echap(config.nom)} avant d'imprimer. En attendant, « Le numéro seul » fonctionne avec une douchette.</div></div></div>` : ''}
      <form method="post" action="/etiquettes/${quoi}" class="carte formulaire">${filtres}
        <fieldset class="etape-form"><legend>Lesquelles</legend>
          ${seul ? `<p>${echap(s.faire(exemple).numero)}, ${echap(s.faire(exemple).titre)}</p><input type="hidden" name="numeros" value="${echap(seul)}">`
            : `<p>${total > MAX_ETIQUETTES ? `Les ${MAX_ETIQUETTES} premières sur ${total}. Filtrez la liste pour imprimer les suivantes.` : `${pluriel(total, ...s.un)}, comme dans <a href="${s.retour}">la liste</a> que vous venez de filtrer.`}</p>
          <label for="numeros">Ou seulement ceux-ci <span class="opt">(${quoi === 'lieux' ? 'numéros de porte' : 'numéros'}, collés depuis un tableur si vous voulez)</span></label><textarea id="numeros" name="numeros" class="mono" style="min-height:60px"></textarea>`}</fieldset>
        <fieldset class="etape-form"><legend>Sur quel papier</legend>
          <label for="format">Vos étiquettes</label><select id="format" name="format"><optgroup label="Planches A4">${FORMATS.filter((f) => f.cols).map((f) => option(f.cle, f.libelle)).join('')}${option('libre-a4', LIBRES['libre-a4'])}</optgroup>
            <optgroup label="Imprimante d'étiquettes">${FORMATS.filter((f) => !f.cols).map((f) => option(f.cle, f.libelle)).join('')}${option('libre-r', LIBRES['libre-r'])}</optgroup></select>
          <div class="grille2" id="libre">${champ('l', "Largeur d'une étiquette (mm)", r.l)}${champ('h', "Hauteur d'une étiquette (mm)", r.h)}</div>
          <div class="grille2" id="libre-a4">${champ('cols', 'Étiquettes par ligne', r.cols)}${champ('rangs', 'Lignes par feuille', r.rangs)}${champ('gx', 'Écart entre colonnes (mm)', r.gx)}${champ('gy', 'Écart entre lignes (mm)', r.gy)}</div>
          <div class="grille2" id="planche"><div><label for="debut">Commencer à l'étiquette n° <span class="opt">(planche déjà entamée)</span></label><input id="debut" name="debut" type="number" min="1" max="480" value="1"></div></div>
          <details style="margin-top:16px"><summary>C'est décalé à l'impression ?</summary><p class="aide">Mesurez l'écart sur la feuille et corrigez-le ici. Le réglage est retenu pour la prochaine fois. Un nombre négatif va dans l'autre sens.</p>
            <div class="grille2">${champ('dx', 'Décaler vers la droite (mm)', r.dx)}${champ('dy', 'Décaler vers le bas (mm)', r.dy)}</div></details></fieldset>
        <fieldset class="etape-form"><legend>Ce que contient le code</legend>
          ${quoi === 'lieux' ? '' : `<div class="radios"><label class="radio"><input type="radio" name="contenu" value="adresse"${r.contenu === 'adresse' ? ' checked' : ''}> L'adresse de la fiche, pour un téléphone</label>
            <label class="radio"><input type="radio" name="contenu" value="numero"${r.contenu === 'numero' ? ' checked' : ''}> Le numéro seul, pour une douchette</label></div>`}
          <p class="champ-aide">Adresse imprimée : <code>${echap(adresse)}</code>. Elle ne devra plus changer une fois collée.</p>
          <label for="texte">Phrase sur l'étiquette <span class="opt">(facultatif)</span></label><input id="texte" name="texte" maxlength="40" value="${echap(r.texte)}"></fieldset>
        <div class="actions"><button class="btn btn-primary" type="submit">Voir les étiquettes</button><a class="btn btn-ghost" href="${s.retour}">Annuler</a></div></form>
      <script nonce="${req.nonce}">(function(){var f=document.getElementById('format'),m=function(){var v=f.value;document.getElementById('libre').hidden=v.indexOf('libre')!==0;
        document.getElementById('libre-a4').hidden=v!=='libre-a4';document.getElementById('planche').hidden=v.indexOf('a4')<0;};f.addEventListener('change',m);m();})();</script>`));
  });

  app.post('/etiquettes/:quoi', garde, (req, res) => {
    const u = req.session.utilisateur;
    const { s } = res.locals;
    const quoi = String(req.params.quoi);
    const filtres = Object.fromEntries(s.cles.map((k) => [k, net(req.body[`f_${k}`])]).filter(([, v]) => v));
    const retour = `/etiquettes/${quoi}${Object.keys(filtres).length ? `?${new URLSearchParams(filtres)}` : ''}`;
    try {
      const r = lireReglage({ ...req.body, contenu: quoi === 'lieux' ? 'adresse' : req.body.contenu });
      const numeros = numerosDe(req.body.numeros);
      const choisis = numeros.length ? numeros.map((n) => ({ n, x: s.trouver(u, n) })) : [{ n: '', x: s.lister(s.criteres(u, filtres)) }];
      const inconnus = choisis.filter((c) => c.n && !c.x.length).map((c) => c.n);
      if (inconnus.length) throw new Error(`Numéros inconnus : ${inconnus.slice(0, 10).join(', ')}${inconnus.length > 10 ? ', et d’autres' : ''}.`);
      const objets = choisis.flatMap((c) => c.x);
      if (!objets.length) throw new Error('Rien à étiqueter.');
      if (objets.length > MAX_ETIQUETTES) throw new Error(`${MAX_ETIQUETTES} étiquettes au plus à la fois.`);
      const equipes = new Map(listerEquipes().map((e) => [e.id, e.telephone ? `Tél. ${e.telephone}, ${e.libelle}` : e.libelle]));
      const liste = objets.map((x) => {
        const e = s.faire(x);
        return { code: r.contenu === 'numero' ? e.numero : adresseDe(e.chemin), numero: e.numero, titre: e.titre, detail: equipes.get(e.equipe) || config.etablissement || '' };
      });
      if (Math.min(...liste.map((e) => finesse(e.code, r))) < 0.33) throw new Error("Le code serait trop fin pour être lu. Prenez des étiquettes plus grandes, ou « Le numéro seul ».");
      ouvrirDb().prepare('INSERT INTO parametres (cle, valeur) VALUES (?, ?) ON CONFLICT(cle) DO UPDATE SET valeur = excluded.valeur').run(cle(req), JSON.stringify(r));
      tracer(u.login, 'etiquettes:imprimer', { details: { quoi, nombre: liste.length } });
      res.send(planche(liste, r, { debut: nombre(req.body.debut) || 1, nonce: req.nonce, retour }));
    } catch (e) {
      res.status(400).send(pageErreur(req, 'Étiquettes non préparées', e.message, retour));
    }
  });

  // --- Scanner ----------------------------------------------------------------------------------
  const perimee = (req, res, titre, texte) => res.status(404).send(page(req, titre, `<div class="vide"><p>${texte}</p>${interventionsActives() ? '<p><a class="btn btn-primary" href="/demande">Faire une demande</a></p>' : ''}</div>`));

  app.get('/e/:numero', exigerAuth, (req, res) => {
    const u = req.session.utilisateur;
    const trouve = parEtiquette(String(req.params.numero));
    const m = trouve ? equipementParId(trouve.id) ?? materielParId(trouve.id) : null;
    if (!m) return perimee(req, res, 'Étiquette inconnue', `Aucun appareil ne porte le numéro ${echap(net(req.params.numero, 60))}.`);
    const signale = req.query.signaler === '1';
    if (!signale && m.equipe_id && equipesDe(u).includes(m.equipe_id)) return res.redirect(`/equipements/${m.id}`);
    if (!signale && m.attribuable && peut(u.role, 'materiel:lire')) return res.redirect(`/materiel/${m.id}`);
    if (!signale && m.equipe_id && equipesLues(u).includes(m.equipe_id)) return res.redirect(`/equipements/${m.id}`);
    if (m.etat === 'sorti') return perimee(req, res, 'Appareil sorti du parc', `${echap(`${m.type_libelle} ${m.inventaire}`)} ne devrait plus servir. S'il est encore utilisé, dites-le dans une demande.`);
    if (!peut(u.role, 'habilitation:creer')) return perimee(req, res, 'Rien à voir ici', 'Votre rôle ne donne pas accès à cette fiche.');
    if (!interventionsActives()) return materielActif() ? res.redirect('/materiel/signaler') : perimee(req, res, 'Rien à signaler ici', 'Les pannes ne se déclarent pas dans ce logiciel.');
    delete req.session.brouillon;
    req.session.scan = { le: Date.now(), appareil: m.inventaire, nom: nomMateriel(m), lieu: m.lieu ?? '' };
    // L'équipe qui l'entretient répond ; si elle tient plusieurs domaines, le type de l'appareil départage.
    const pannes = listerDomaines({ actifs: true, genre: 'panne' });
    const siens = m.equipe_id ? pannes.filter((d) => d.equipe_id === m.equipe_id) : [];
    const parType = orienter(m.type_libelle, { domaines: siens.length ? siens : pannes }).domaine;
    const domaine = parType ?? (siens.length === 1 ? siens[0] : null);
    res.redirect(domaine ? `/intervention/nouvelle?genre=panne&domaine=${domaine.id}` : '/panne');
  });

  app.get('/l/:id', exigerAuth, (req, res) => {
    const u = req.session.utilisateur;
    const l = lieuParId(nombre(req.params.id));
    if (!l?.actif) return perimee(req, res, 'Étiquette périmée', "Ce lieu n'est plus au plan de l'établissement.");
    const miennes = equipesDe(u);
    const lues = equipesLues(u);
    const peutSignaler = interventionsActives() && peut(u.role, 'habilitation:creer');
    if (lues.length && req.query.signaler !== '1') {
      const ici = listerEquipements({ equipes: lues, lieuId: l.id, limite: 200 });
      const demandes = miennes.length ? listerInterventions({ lieuId: l.id, equipes: miennes, etats: ['ouverte', 'attente'], limite: 50 }) : [];
      return res.send(page(req, l.nom,
        `<div class="bloc"><div class="bloc-tete"><h2>À faire ici</h2><span class="c">${demandes.length}</span></div>
          ${demandes.length ? `<ul class="liste">${demandes.map((i) => `<li><div class="corps"><div class="t"><a href="/interventions/${i.id}">${echap(titreIntervention(i))}</a></div><div class="m">Demande n° ${i.id}, ${echap(i.domaine)}</div></div></li>`).join('')}</ul>` : '<div class="vide">Aucune demande en cours dans ce lieu.</div>'}</div>
        <div class="bloc"><div class="bloc-tete"><h2>Équipements de ce lieu</h2><span class="c">${ici.length}</span></div>
          ${ici.length ? `<ul class="liste">${ici.map((m) => `<li><div class="corps"><div class="t"><a href="/equipements/${m.id}">${echap(nomEquipement(m))}</a></div><div class="m mono">${echap(m.inventaire)}</div></div><div class="fin">${tagService(m)}</div></li>`).join('')}</ul>` : '<div class="vide">Aucun équipement rangé dans ce lieu.</div>'}</div>`,
        peutSignaler ? `<a class="btn btn-primary" href="/l/${l.id}?signaler=1">Signaler quelque chose ici</a>` : '', { sous: l.repere ? echap(l.repere) : '' }));
    }
    if (!peutSignaler) return perimee(req, res, 'Rien à signaler ici', 'Les pannes ne se déclarent pas dans ce logiciel.');
    delete req.session.brouillon;
    req.session.scan = { le: Date.now(), appareil: '', nom: '', lieu: l.nom };
    res.redirect('/demande');
  });
}
