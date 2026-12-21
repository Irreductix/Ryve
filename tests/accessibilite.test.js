/**
 * Ce qui se vérifie mécaniquement dans le HTML et la feuille de style, sur les
 * pages réelles. Un audit RGAA reste nécessaire : le parcours au lecteur
 * d'écran, notamment, demande un contrôle humain.
 */

import test from 'node:test';
import assert from 'node:assert/strict';

import './_env.js';

const { initialiserSchema } = await import('../src/db.js');
const A = await import('../src/administration.js');
const H = await import('../src/habilitations.js');
const { creerApp } = await import('../src/serveur.js');
const { STYLE, couleursEtablissement, contraste } = await import('../src/ui.js');

initialiserSchema();
const cat = A.creerCategorie('test', { libelle: 'Gestion' });
const gam = A.creerApplication('test', { code: 'GAM', libelle: 'Gestion administrative', categorieId: cat });
const dpi = A.creerApplication('test', { code: 'DPI', libelle: 'Dossier patient', categorieId: cat });
const MDP = 'mot-de-passe-de-test';
A.creerUtilisateur('test', { login: 'admin', nom: 'Admin', role: 'admin', motDePasse: MDP });

// De quoi peupler la file : une ouverture à traiter, une fermeture demandée.
// Sans elle, la boîte de traitement s'auditerait vide, sans aucun de ses contrôles.
const ouverture = H.creerHabilitation('admin', {
  agent: { matricule: 'A1000', nom: 'Dupont', prenom: 'Louise' },
  applicationId: gam, role: 'Consultation', demandeur: 'admin',
});
const fermeture = H.creerHabilitation('admin', {
  agent: { matricule: 'A1001', nom: 'Martin', prenom: 'Paul' },
  applicationId: gam, role: 'Saisie', demandeur: 'admin',
});
H.changerStatut('admin', fermeture.id, 'executer');
H.demanderRetrait('admin', fermeture.id, { motif: 'Départ le 30 juin', demandeur: 'A1000 Louise Dupont' });

const serveur = creerApp().listen(0, '127.0.0.1');
await new Promise((r) => serveur.once('listening', r));
const BASE = `http://127.0.0.1:${serveur.address().port}`;
test.after(() => serveur.close());

let cookie = '';
const go = async (chemin) => {
  const r = await fetch(BASE + chemin, { redirect: 'manual', headers: { cookie } });
  const sc = r.headers.getSetCookie?.() ?? [];
  if (sc.length) cookie = sc.map((c) => c.split(';')[0]).join('; ');
  return r;
};
const connexion = await (await go('/connexion')).text();
await fetch(`${BASE}/connexion`, {
  method: 'POST',
  redirect: 'manual',
  headers: { cookie, 'content-type': 'application/x-www-form-urlencoded' },
  body: new URLSearchParams({ login: 'admin', motDePasse: MDP, _csrf: connexion.match(/name="_csrf" value="([a-f0-9]+)"/)[1] }),
}).then((r) => {
  const sc = r.headers.getSetCookie?.() ?? [];
  if (sc.length) cookie = sc.map((c) => c.split(';')[0]).join('; ');
});

// Un échantillon représentatif : consultation, liste, formulaire, fiche, administration.
const PAGES = [
  '/', '/traiter', `/traiter/${ouverture.id}`, `/traiter/${fermeture.id}`,
  `/habilitations/${fermeture.id}`,
  '/suivi', '/recherche', '/mes-demandes', '/habilitations/nouvelle', '/depart',
  `/habilitations/nouvelle/multiple?apps=${gam}&apps=${dpi}`,
  `/habilitations/nouvelle/${gam}`, '/packs', '/export', '/coffre', '/audit', '/revues',
  '/admin/applications', '/admin/categories', '/admin/ufs', '/admin/sites',
  '/admin/utilisateurs', '/admin/routage', '/admin/import', '/aide', '/admin/api', '/admin/configuration', '/admin/configuration?tester=1', '/absences', '/departs', '/approbations', '/admin/packs', '/admin/bibliotheque', '/indicateurs', '/rapprochements',
];

const pages = new Map();
for (const chemin of PAGES) {
  const r = await go(chemin);
  assert.equal(r.status, 200, `${chemin} doit répondre 200`);
  pages.set(chemin, await r.text());
}
pages.set('/connexion (déconnecté)', connexion);

// Pannes et travaux : déclarés après coup, parce qu'ils changent l'accueil et le menu de tout le monde.
const E = await import('../src/equipes.js');
const I = await import('../src/interventions.js');
const L = await import('../src/lieux.js');
const P = await import('../src/postes.js');
E.ajouterDomainesCourants('admin');
L.creerLieu('admin', { batiment: 'B', etage: '2', porte: 'B214', repere: 'Au fond du couloir' });
const recu = P.enregistrerInventaire({ nom: 'PC-01001', adresses: [{ ip: '10.0.0.8', mac: 'AA' }], disques: [{ nom: 'C:', taille_go: 400, libre_go: 8 }], ecrans: [{ modele: 'P24' }] });
const domaine = E.listerDomaines()[0];
const panne = (plus) => I.creerIntervention('admin', {
  genre: 'panne', domaineId: domaine.id, description: 'Écran noir', gene: 2, lieu: 'B214', telephone: '4512', surPlace: 'La collègue',
  agent: { matricule: 'A1000', nom: 'Dupont', prenom: 'Louise' }, origine: { ip: '10.0.0.8', nom: 'PC-01001', poste: P.posteParNom('PC-01001'), source: 'inventaire' }, ...plus,
});
const enCours = panne();
panne({ lieu: 'Bureau écrit à la main' });
const medical = E.listerDomaines().find((d) => d.icone === 'medical');
const Q = await import('../src/equipements.js');
const V = await import('../src/preventif.js');
const G = await import('../src/registre.js');
const C = await import('../src/contrats.js');
const close = panne({ description: 'Souris cassée' });
I.noter('admin', enCours.id, { texte: 'On arrive' });
I.regler('admin', close.id, { motif: 'Souris changée' });
const enParc = Q.enregistrerEquipement('admin', { inventaire: 'BM-1', type: 'Pousse-seringue', equipeId: medical.equipe_id, lieu: 'B214', obligation: true, criticite: 2, prix: '1450' });
const plan = V.creerPlan('admin', { libelle: 'Contrôle', nature: 'controle', typeId: Q.equipementParId(enParc).type_id, tousLes: 12, unite: 'mois', reglementaire: true, premiere: '2026-01-10', consignes: 'Vérifier le débit' });
G.consigner('admin', enParc, { nature: 'reparation', texte: 'Batterie changée', cout: '38' });
const arrete = Q.enregistrerEquipement('admin', { inventaire: 'BM-2', type: 'Lit', equipeId: medical.equipe_id, obligation: true });
G.changerService('admin', arrete, { etat: 'reparation', motif: 'Barrière bloquée' });
const contrat = C.enregistrerContrat('admin', { equipeId: medical.equipe_id, libelle: 'Tous risques', prestataire: 'Exemple', fin: '2026-02-01', montant: '900' });
C.couvrir('admin', contrat, 'BM-1');
const piece = C.enregistrerPiece('admin', { equipeId: medical.equipe_id, reference: 'BAT', libelle: 'Batterie', quantite: '1', seuil: '2' });
const Rp = await import('../src/reprise.js');
const Lx = await import('../src/lieux.js');
const depot = `/equipements/importer/fichier/${Rp.deposerFichier('admin', { quoi: 'parc', equipeId: medical.equipe_id, nom: 'parc.csv', tampon: Buffer.from('Inventaire;Type;Couleur\nZ-1;Lit;bleu\nZ-2;;rouge\n') })}`;
const seringue = panne({ domaineId: medical.id, appareil: 'BM-1' });
for (const chemin of [
  '/', '/demande', '/panne', '/besoin', `/intervention/nouvelle?genre=panne&domaine=${domaine.id}`, `/intervention/nouvelle?genre=panne&domaine=${medical.id}`, '/traiter', `/traiter/intervention/${enCours.id}`,
  '/interventions', `/interventions/${enCours.id}`, `/interventions/${close.id}`, `/interventions/${close.id}?envoyee=1`, '/mes-demandes',
  '/equipements', `/equipements/${enParc}`, `/equipements/${arrete}`, `/equipements/${enParc}/modifier`, `/equipements/${enParc}/registre`, '/equipements/nouveau', '/equipements/importer', depot, '/etiquettes/equipements', '/etiquettes/lieux', `/l/${Lx.chercherLieux()[0].id}`,
  '/entretiens', '/entretiens?vue=tout', '/entretiens/prevus', `/entretiens/prevus/${plan}`, '/contrats', `/contrats/${contrat}`, '/pieces', `/pieces/${piece}`, `/interventions/${seringue.id}`, '/admin/materiel',
  '/postes', `/postes/${recu.id}`, '/admin/interventions', '/admin/interventions/domaines/nouveau', '/admin/lieux', '/admin/postes', '/admin/import', '/aide',
]) {
  const r = await go(chemin);
  assert.equal(r.status, 200, `${chemin} doit répondre 200`);
  pages.set(`${chemin} (interventions)`, await r.text());
}

// On n'analyse que le contenu, pas le style ni les scripts.
const contenu = (html) => html.replace(/<style[\s\S]*?<\/style>/g, '').replace(/<script[\s\S]*?<\/script>/g, '');

test('chaque page déclare sa langue, son titre et un seul titre de niveau 1', () => {
  for (const [chemin, html] of pages) {
    assert.match(html, /<html lang="fr">/, `${chemin} : langue de la page`);
    const titre = html.match(/<title>([^<]*)<\/title>/)?.[1] ?? '';
    assert.ok(titre.trim().length > 3, `${chemin} : titre de page explicite`);
    const h1 = contenu(html).match(/<h1[^>]*>/g) ?? [];
    assert.equal(h1.length, 1, `${chemin} : un seul h1`);
  }
});

test('la hiérarchie des titres ne saute pas de niveau', () => {
  for (const [chemin, html] of pages) {
    const niveaux = [...contenu(html).matchAll(/<h([1-6])[^>]*>/g)].map((m) => Number(m[1]));
    let precedent = 0;
    for (const n of niveaux) {
      if (precedent) assert.ok(n <= precedent + 1, `${chemin} : saut de h${precedent} à h${n}`);
      precedent = n;
    }
  }
});

test('chaque champ de formulaire porte une étiquette ou un intitulé accessible', () => {
  for (const [chemin, html] of pages) {
    const corps = contenu(html);
    const etiquettes = new Set([...corps.matchAll(/<label[^>]*\bfor="([^"]+)"/g)].map((m) => m[1]));
    // Une étiquette peut aussi englober son champ : <label>texte <input></label>.
    const englobants = [...corps.matchAll(/<label\b[^>]*>[\s\S]*?<\/label>/g)].map((m) => [m.index, m.index + m[0].length]);
    const dansUneEtiquette = (i) => englobants.some(([debut, fin]) => i > debut && i < fin);

    for (const champ of corps.matchAll(/<(input|select|textarea)\b([^>]*)>/g)) {
      const attrs = champ[2];
      const type = attrs.match(/\btype="([^"]+)"/)?.[1] ?? 'text';
      if (['hidden', 'submit', 'button'].includes(type)) continue;
      const id = attrs.match(/\bid="([^"]+)"/)?.[1];
      const nomme = (id && etiquettes.has(id))
        || /aria-label="[^"]+"/.test(attrs)
        || /aria-labelledby="/.test(attrs)
        || dansUneEtiquette(champ.index);
      assert.ok(nomme, `${chemin} : champ sans étiquette (${champ[0].slice(0, 90)})`);
    }
  }
});

test('chaque tableau de données porte une légende et des en-têtes déclarés', () => {
  for (const [chemin, html] of pages) {
    for (const tableau of contenu(html).matchAll(/<table[\s\S]*?<\/table>/g)) {
      const t = tableau[0];
      assert.match(t, /<caption>/, `${chemin} : tableau sans légende`);
      const entetes = t.match(/<th\b[^>]*>/g) ?? [];
      assert.ok(entetes.length > 0, `${chemin} : tableau sans en-tête`);
      for (const th of entetes) assert.match(th, /scope="(col|row)"/, `${chemin} : en-tête sans portée (${th})`);
    }
  }
});

test('chaque image porte un texte alternatif, chaque lien un intitulé', () => {
  for (const [chemin, html] of pages) {
    const corps = contenu(html);
    for (const img of corps.matchAll(/<img\b[^>]*>/g)) {
      assert.match(img[0], /\salt="/, `${chemin} : image sans alternative (${img[0]})`);
    }
    for (const lien of corps.matchAll(/<a\b[^>]*>([\s\S]*?)<\/a>/g)) {
      const texte = lien[1].replace(/<svg[\s\S]*?<\/svg>/g, '').replace(/<[^>]+>/g, '').trim();
      const accessible = texte.length > 0 || /aria-label="[^"]+"/.test(lien[0]) || /title="[^"]+"/.test(lien[0]);
      assert.ok(accessible, `${chemin} : lien sans intitulé (${lien[0].slice(0, 90)})`);
    }
  }
});

test('un lien d’évitement ouvre chaque page authentifiée et vise le contenu', () => {
  for (const [chemin, html] of pages) {
    if (chemin.startsWith('/connexion')) continue;
    const corps = contenu(html);
    const premierLien = corps.match(/<a\b[^>]*>/);
    assert.match(premierLien?.[0] ?? '', /class="evitement"/, `${chemin} : le lien d'évitement doit venir en premier`);
    assert.match(corps, /<a class="evitement" href="#contenu">/);
    assert.match(corps, /id="contenu"/, `${chemin} : cible du lien d'évitement`);
    assert.match(corps, /<main\b/, `${chemin} : repère principal`);
    assert.match(corps, /<nav\b[^>]*aria-label="/, `${chemin} : navigation nommée`);
  }
});

test('la page courante est signalée autrement que par la couleur', () => {
  for (const [chemin, html] of pages) {
    if (chemin.startsWith('/connexion')) continue;
    assert.match(contenu(html), /aria-current="page"/, `${chemin} : élément de navigation courant signalé`);
  }
});

test('un statut n’est jamais porté par la seule couleur', () => {
  for (const [chemin, html] of pages) {
    for (const tag of contenu(html).matchAll(/<span class="tag[^"]*"[^>]*>([\s\S]*?)<\/span>/g)) {
      assert.ok(tag[1].replace(/<[^>]+>/g, '').trim().length > 0, `${chemin} : statut sans libellé`);
    }
  }
});

// Couleurs lues dans la feuille de style : le test ne peut pas diverger de la source.
const jeton = (nom) => {
  const v = STYLE.match(new RegExp(`--${nom}:\\s*(#[0-9a-f]{3,6})`, 'i'))?.[1];
  assert.ok(v, `jeton de couleur --${nom} introuvable dans la feuille de style`);
  return v;
};

test('contrastes de la palette : texte courant, texte secondaire, statuts, liens', () => {
  const papier = jeton('papier');
  const creme = jeton('creme');
  const sable = jeton('sable');
  const noir = jeton('noir');
  const paires = [
    ['texte principal', jeton('encre'), creme],
    ['texte secondaire', jeton('encre-2'), sable],
    ['texte discret', jeton('encre-3'), creme],
    ['texte discret sur ligne choisie', jeton('encre-3'), sable],
    ['statut en attente', jeton('attente'), papier],
    ['statut actif', jeton('fait'), papier],
    ['statut clos', jeton('clos'), sable],
    ['anomalie', jeton('anomalie'), papier],
    ['lien', jeton('accent'), sable],
    ['texte sur l\'en-tête', creme, noir],
    ['texte discret sur l\'en-tête', jeton('doux-nuit'), noir],
    ['texte sur fond en attente', jeton('attente'), jeton('attente-fond')],
    ['texte sur fond actif', jeton('fait'), jeton('fait-fond')],
    ['texte sur fond anomalie', jeton('anomalie'), jeton('anomalie-fond')],
  ];
  for (const [nom, avant, arriere] of paires) {
    const r = contraste(avant, arriere);
    assert.ok(r >= 4.5, `${nom} : contraste ${r.toFixed(2)} pour ${avant} sur ${arriere}, seuil 4.5`);
  }
});

test('couleur d’établissement : le texte reste lisible, quelle que soit la teinte choisie', () => {
  for (const teinte of ['#12558f', '#7a2f4f', '#1f6f8b', '#ffd400', '#9ee37d', '#000000', '#ffffff']) {
    const c = couleursEtablissement(teinte);
    assert.ok(contraste(c.signal, jeton('noir')) >= 4.5, `${teinte} sur l'en-tête, et encre noire sur les touches (obtenu : ${c.signal})`);
    for (const fond of ['papier', 'creme', 'sable']) {
      assert.ok(contraste(c.accent, jeton(fond)) >= 4.5, `lien en ${teinte} sur ${fond} (obtenu : ${c.accent})`);
    }
  }
});

test('taille des cibles : les boutons tiennent la règle des 24 px', () => {
  for (const regle of ['.btn{', '.btn-petit{']) {
    const bloc = STYLE.slice(STYLE.indexOf(regle));
    const hauteur = Number(bloc.match(/min-height:(\d+)px/)?.[1] ?? 0);
    assert.ok(hauteur >= 24, `${regle} : hauteur minimale ${hauteur}px`);
  }
  assert.match(STYLE, /:focus-visible\{outline:3px solid/, 'la prise de focus reste visible');
});
