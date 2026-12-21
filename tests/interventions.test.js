// Pannes et travaux : orientation, lieux, reconnaissance du poste, parcours de l'agent, cloisonnement des équipes, inventaire.

import test from 'node:test';
import assert from 'node:assert/strict';

import './_env.js';

const { initialiserSchema, ouvrirDb } = await import('../src/db.js');
const A = await import('../src/administration.js');
const E = await import('../src/equipes.js');
const I = await import('../src/interventions.js');
const L = await import('../src/lieux.js');
const P = await import('../src/postes.js');
const M = await import('../src/materiel.js');
const { orienter } = await import('../src/orientation.js');
const { creerJeton } = await import('../src/api.js');
const { purger } = await import('../src/conservation.js');
const { creerApp } = await import('../src/serveur.js');

initialiserSchema();
const MDP = 'mot-de-passe-de-test';
A.creerCategorie('test', { libelle: 'Gestion' });
A.creerApplication('test', { code: 'GAM', libelle: 'GAM', categorieId: 1 });
for (const [login, nom, role, matricule] of [['admin', 'Admin', 'admin', 'A1'], ['claire', 'Claire Petit', 'utilisateur', 'E1'], ['paul', 'Paul Roy', 'utilisateur', 'E2'],
  ['yanis', 'Yanis Roche', 'utilisateur', 'T1'], ['marc', 'Marc Colin', 'utilisateur', 'T2'], ['sansmat', 'Sans Matricule', 'utilisateur', '']]) {
  A.creerUtilisateur('test', { login, nom, role, motDePasse: MDP, matricule, email: `${login}@exemple.fr` });
}
A.creerSite('test', 'Site principal');
const siteId = ouvrirDb().prepare('SELECT id FROM sites').get().id;

assert.equal(E.interventionsActives(), false, "invisible tant qu'aucun domaine n'est déclaré");
E.ajouterDomainesCourants('admin');
const equipe = Object.fromEntries(E.listerEquipes().map((e) => [e.libelle, e.id]));
E.enregistrerEquipe('admin', { id: equipe.Informatique, libelle: 'Informatique', voitPostes: true, membres: 'yanis' });
E.enregistrerEquipe('admin', { id: equipe['Services techniques'], libelle: 'Services techniques', telephone: '4555', membres: 'marc' });
const domaines = E.listerDomaines({ actifs: true });
const dom = Object.fromEntries(domaines.map((d) => [d.icone, d.id]));
const b214 = L.creerLieu('admin', { siteId, batiment: 'B', etage: '2', porte: 'B214', libelle: 'Admissions', repere: 'Au fond du couloir' });

const serveur = creerApp().listen(0, '127.0.0.1');
await new Promise((r) => serveur.once('listening', r));
const BASE = `http://127.0.0.1:${serveur.address().port}`;
test.after(() => serveur.close());

function client() {
  let cookie = '';
  let jeton = '';
  const go = async (chemin, options = {}) => {
    const r = await fetch(BASE + chemin, { ...options, redirect: 'manual', headers: { ...(options.headers ?? {}), cookie } });
    const sc = r.headers.getSetCookie?.() ?? [];
    if (sc.length) cookie = sc.map((c) => c.split(';')[0]).join('; ');
    return r;
  };
  const lire = async (chemin) => {
    const html = await (await go(chemin)).text();
    jeton = html.match(/name="_csrf" value="([a-f0-9]+)"/)?.[1] ?? jeton;
    return html;
  };
  const post = (chemin, champs) => go(chemin, { method: 'POST', body: new URLSearchParams({ ...champs, _csrf: jeton }) });
  const connecter = async (login) => {
    await lire('/connexion');
    await post('/connexion', { login, motDePasse: MDP });
    await lire('/demande');
    return { go, lire, post };
  };
  return { go, lire, post, connecter };
}
const demander = (plus = {}) => I.creerIntervention('claire', {
  genre: 'panne', domaineId: dom.ordinateur, description: 'Écran noir au démarrage', lieu: 'B214', agent: { matricule: 'E1', nom: 'Petit', prenom: 'Claire' }, ...plus,
});

test('une phrase suffit à trouver la porte et la bonne équipe', () => {
  const lire = (t) => {
    const o = orienter(t, { domaines, applications: [{ id: 1, code: 'GAM', libelle: 'GAM' }] });
    return [o.genre, o.domaine?.icone ?? null, o.vers];
  };
  assert.deepEqual(lire("l'imprimante de l'accueil n'imprime plus").slice(0, 2), ['panne', 'imprimante']);
  assert.deepEqual(lire("il y a une fuite d'eau dans la salle de soins").slice(0, 2), ['panne', 'goutte']);
  assert.deepEqual(lire("l'ampoule du couloir est grillée").slice(0, 2), ['panne', 'eclair']);
  assert.deepEqual(lire('il me faudrait une étagère de plus').slice(0, 2), ['besoin', 'porte']);
  assert.equal(lire('je voudrais un accès à la GAM')[2], 'acces');
  assert.equal(lire("on m'a volé mon ordinateur portable")[2], 'perte');
});

test('lieux : une porte suffit, un texte inconnu reste écrit tel quel, l\'import signale ses lignes fausses', () => {
  assert.equal(L.reconnaitreLieu('porte b214').lieu.id, b214);
  assert.equal(L.reconnaitreLieu('derrière le gymnase').libre, 'derrière le gymnase');
  assert.equal(L.chercherLieux('admiss').length, 1);
  const bilan = L.importerLieux('admin', Buffer.from('Site;Bâtiment;Étage;Porte;Nom;UF;Repère\nSite principal;A;0;A012;Soins;;\nInconnu;A;0;A013;;;\n', 'utf8'));
  assert.equal(bilan.creees, 1);
  assert.equal(bilan.erreurs[0].ligne, 3);
});

test('poste : reconnu par son raccourci, son adresse ou le DNS, jamais un serveur partagé', async () => {
  P.enregistrerInventaire({ nom: 'pc-01001', modele: 'Latitude', numero_serie: 'To be filled by O.E.M.', adresses: [{ ip: '10.0.0.8', mac: 'aa:bb' }], disques: { nom: 'C:', taille_go: 400, libre_go: 8 } });
  P.enregistrerInventaire({ nom: 'SRV-TSE', serveur: true, adresses: [{ ip: '10.0.0.9' }] });
  assert.equal((await P.reconnaitrePoste({ ip: '::ffff:10.0.0.8' })).nom, 'PC-01001');
  assert.equal((await P.reconnaitrePoste({ ip: '10.9.9.9', annonce: 'PC-01001' })).source, 'raccourci');
  P.remplacerDns(async () => ['pc-neuf.chu.local']);
  const parDns = await P.reconnaitrePoste({ ip: '10.0.0.77' });
  assert.deepEqual([parDns.nom, parDns.poste, parDns.source], ['PC-NEUF', null, 'dns']);
  P.remplacerDns(async () => { throw new Error('NXDOMAIN'); });
  assert.equal((await P.reconnaitrePoste({ ip: '10.0.0.78' })).nom, null);
  const partage = await P.reconnaitrePoste({ ip: '10.0.0.9' });
  assert.deepEqual([partage.nom, partage.partage], [null, true]);
  const p = P.posteParNom('PC-01001');
  assert.equal(p.numero_serie, '', "un numéro d'usine vide n'est pas un numéro de série");
  assert.match(P.constats(p)[0], /presque plein/);
  // Le bail a changé de main : l'adresse suit le dernier qui la porte.
  P.enregistrerInventaire({ nom: 'PC-01002', adresses: [{ ip: '10.0.0.8' }] });
  assert.equal((await P.reconnaitrePoste({ ip: '10.0.0.8' })).nom, 'PC-01002');
  P.enregistrerInventaire({ nom: 'PC-01001', adresses: [{ ip: '10.0.0.8' }] });
});

test('une panne apprend au poste où il se trouve, et un texte libre ne l\'efface pas', () => {
  const poste = P.posteParNom('PC-01001');
  const origine = { ip: '10.0.0.8', nom: 'PC-01001', poste, source: 'inventaire' };
  const i = demander({ origine });
  assert.deepEqual([i.poste_nom, i.ip, i.repere], ['PC-01001', '10.0.0.8', 'Au fond du couloir']);
  assert.equal(P.posteParNom('PC-01001').lieu_id, b214);
  demander({ origine, lieu: 'mon bureau' });
  assert.equal(P.posteParNom('PC-01001').lieu_id, b214);
  assert.throws(() => demander({ lieu: ' ' }), /Indiquez où aller/);
});

test('cycle de vie : attente, réponse, réglée, rouverte avec son histoire', () => {
  const i = demander();
  I.confier('yanis', i.id, 'yanis');
  assert.throws(() => I.confier('yanis', i.id, 'marc'), /ne fait pas partie/);
  I.mettreEnAttente('yanis', i.id, { motif: 'Quel est le numéro de série ?' });
  assert.equal(I.noter('claire', i.id, { texte: 'Il est illisible', demandeur: true }).statut, 'ouverte', 'la réponse attendue remet en file');
  I.noter('yanis', i.id, { texte: 'Alimentation à commander', interne: true });
  assert.equal(I.notesDe(i.id).some((n) => n.interne), false);
  assert.throws(() => I.regler('yanis', i.id, {}), /une phrase/);
  assert.equal(I.regler('yanis', i.id, { motif: 'Câble changé' }).statut, 'resolue');
  const r = I.rouvrir('claire', i.id, { motif: 'Toujours noir' });
  assert.deepEqual([r.statut, r.assigne_a], ['ouverte', 'yanis']);
  const t = I.reclasser('yanis', i.id, { genre: 'panne', domaineId: dom.eclair });
  assert.deepEqual([t.equipe, t.assigne_a], ['Services techniques', null], "changée d'équipe, elle repart sans traitant");
});

test('remplacement : la panne attend le matériel neuf et se ferme avec lui', () => {
  M.ajouterTypesCourants('admin');
  const typeId = M.listerTypes().find((t) => t.libelle === 'Ordinateur portable').id;
  const vieux = M.creerMateriel('admin', { inventaire: 'PC-01001', typeId, modele: 'Latitude' });
  M.creerMateriel('admin', { inventaire: 'PC-09999', typeId, modele: 'Neuf' });
  M.attribuer('admin', vieux, { agent: { matricule: 'E1', nom: 'Petit', prenom: 'Claire' }, motif: 'Dotation' });
  const i = demander({ appareil: 'PC-01001' });
  const d = I.demanderRemplacement('admin', i.id);
  assert.equal(I.interventionParId(i.id).statut, 'attente');
  assert.throws(() => I.demanderRemplacement('admin', i.id), /déjà demandé/);
  M.honorerDemande('admin', d.id, { inventaire: 'PC-09999' });
  I.suivreRemplacement('admin', M.demandeMaterielParId(d.id), 'Appareil remplacé.');
  assert.equal(I.interventionParId(i.id).statut, 'resolue');
});

test('agent : de la phrase au ticket, avec le poste et l\'endroit, sans mot de métier', async () => {
  const c = await client().connecter('claire');
  const accueil = await c.lire('/?poste=PC-01001');
  assert.match(accueil, /Quelque chose ne marche pas/);
  assert.match(accueil, /J&#39;ai besoin de quelque chose|J'ai besoin de quelque chose/);
  for (const chemin of ['/', '/demande', '/panne', '/besoin']) assert.doesNotMatch(await c.lire(chemin), /\bincident|demande de service|ticket/i, chemin);
  const r = await c.post('/demande', { texte: "mon ordinateur ne s'allume plus" });
  assert.equal(r.headers.get('location'), `/intervention/nouvelle?genre=panne&domaine=${dom.ordinateur}`);
  const formulaire = await c.lire(r.headers.get('location'));
  assert.match(formulaire, /Votre ordinateur : <span class="mono">PC-01001/);
  assert.match(formulaire, /mon ordinateur ne s(&#39;|')allume plus/, 'la phrase déjà écrite est reprise');
  assert.match(formulaire, /value="Site principal, bâtiment B, étage 2, porte B214 \(Admissions\)"/, 'le poste connaît sa place');
  const envoi = await c.post('/interventions', { genre: 'panne', domaineId: dom.ordinateur, description: "Ne s'allume plus", lieu: 'B214', telephone: '4512', surPlace: 'La collègue', gene: '1' });
  const fiche = envoi.headers.get('location').split('?')[0];
  const i = I.interventionParId(Number(fiche.split('/').pop()));
  assert.deepEqual([i.poste_nom, i.poste_source, i.gene], ['PC-01001', 'raccourci', 1]);
  assert.match(await c.lire(fiche), /Où ça en est/);
  assert.match(await c.lire('/mes-demandes'), new RegExp(`href="${fiche}"`));
});

test('agent : les mots contredisent la porte choisie, une seule question est posée et rien n\'est perdu', async () => {
  const c = await client().connecter('claire');
  const champs = { genre: 'besoin', domaineId: dom.porte, description: 'La serrure est cassée', lieu: 'B214', telephone: '4512' };
  const r = await c.post('/interventions', champs);
  assert.match(r.headers.get('location'), /^\/intervention\/nouvelle\?genre=besoin/);
  const html = await c.lire(r.headers.get('location'));
  assert.match(html, /On dirait que quelque chose ne marche plus/);
  assert.match(html, /La serrure est cassée/);
  const fin = await c.post('/interventions', { ...champs, sur: 'panne' });
  assert.equal(I.interventionParId(Number(fin.headers.get('location').match(/\d+/)[0])).genre, 'panne');
});

test('un compte sans matricule peut quand même signaler une panne', async () => {
  const c = await client().connecter('sansmat');
  const r = await c.post('/interventions', { genre: 'panne', domaineId: dom.goutte, description: 'Fuite sous le lavabo', lieu: 'Local du rez-de-chaussée', gene: '2' });
  const id = Number(r.headers.get('location').match(/\/interventions\/(\d+)/)[1]);
  assert.equal(I.interventionParId(id).matricule, 'SANSMAT');
  assert.match(await c.lire(`/interventions/${id}`), /4555/, "le numéro de l'équipe s'affiche en cas de danger");
});

test('cloisonnement : chacun ses demandes, chaque équipe les siennes, et le réseau seulement pour l\'informatique', async () => {
  const pc = demander({ origine: { ip: '10.0.0.8', nom: 'PC-01001', poste: P.posteParNom('PC-01001'), source: 'inventaire' } });
  const eau = demander({ domaineId: dom.goutte, description: 'Robinet qui goutte', origine: { ip: '10.0.0.8', nom: 'PC-01001', poste: null, source: 'inventaire' } });
  const paul = await client().connecter('paul');
  assert.equal((await paul.go(`/interventions/${pc.id}`)).status, 404);
  assert.equal((await paul.post(`/interventions/${pc.id}/regler`, { motif: 'x' })).status, 404);
  for (const p of ['/interventions', '/interventions/export.csv', '/postes', '/traiter', '/admin/interventions', '/admin/lieux', '/admin/postes']) assert.equal((await paul.go(p)).status, 403, p);

  const marc = await client().connecter('marc');
  assert.equal((await marc.go(`/interventions/${pc.id}`)).status, 404);
  assert.equal((await marc.go('/postes')).status, 403);
  const vue = await marc.lire(`/traiter/intervention/${eau.id}`);
  assert.match(vue, /Robinet qui goutte/);
  assert.doesNotMatch(vue, /10\.0\.0\.8/);
  assert.doesNotMatch(await (await marc.go('/interventions/export.csv?etat=toutes')).text(), /10\.0\.0\.8/);

  const yanis = await client().connecter('yanis');
  const dossier = await yanis.lire(`/traiter/intervention/${pc.id}`);
  for (const attendu of [/PC-01001/, /10\.0\.0\.8/, /porte B214/, /Au fond du couloir/]) assert.match(dossier, attendu);
  assert.equal((await yanis.go(`/traiter/intervention/${eau.id}`)).headers.get('location'), `/interventions/${eau.id}`);
  assert.equal((await yanis.go('/postes')).status, 200);
  const pris = await yanis.post(`/interventions/${pc.id}/confier`, { login: 'yanis', retour: `/traiter/intervention/${pc.id}` });
  assert.equal(pris.headers.get('location'), `/traiter/intervention/${pc.id}`);
  const claire = await client().connecter('claire');
  assert.match(await claire.lire(`/interventions/${pc.id}`), /Yanis Roche s&#39;en occupe|Yanis Roche s'en occupe/);
  assert.equal((await claire.post(`/interventions/${pc.id}/confier`, { login: 'claire' })).status, 403);
});

test('inventaire : le jeton des postes dépose et ne lit rien, celui de lecture ne dépose rien', async () => {
  const depot = creerJeton('admin', 'Postes', 'inventaire').jeton;
  const lecture = creerJeton('admin', 'GLPI').jeton;
  const appel = (jeton, chemin, corps) => fetch(`${BASE}/api/v1${chemin}`, {
    method: corps ? 'POST' : 'GET', headers: { authorization: `Bearer ${jeton}`, 'content-type': 'application/json' }, body: corps,
  });
  const envoi = (o) => JSON.stringify(o);
  const ok = await appel(depot, '/postes', envoi({ nom: 'UC-77', adresses: [{ ip: '10.0.1.7' }], utilisateur: 'claire' }));
  assert.deepEqual([ok.status, await ok.json()], [201, { poste: 'UC-77' }]);
  assert.doesNotMatch(JSON.stringify(P.posteParNom('UC-77')), /claire/, "le nom de l'utilisateur n'est pas retenu");
  assert.equal((await appel(depot, '/habilitations')).status, 403);
  assert.equal((await appel(lecture, '/postes', envoi({ nom: 'UC-78' }))).status, 405);
  assert.equal((await appel(depot, '/postes', envoi({ nom: '<b>' }))).status, 400);
  assert.equal((await appel(depot, '/postes', '{cassé')).status, 400);
  assert.equal((await appel(depot, '/postes', envoi({ nom: 'A', systeme: 'x'.repeat(70000) }))).status, 413);
});

test('appareil médical : il arrive au biomédical, sans quitter Ryve', () => {
  const d = E.listerDomaines().find((x) => x.icone === 'medical');
  assert.equal(orienter('le pousse-seringue ne marche plus', { domaines }).domaine.id, d.id);
  assert.equal(d.equipe, 'Biomédical');
});

test('plan des locaux : ce que les agents écrivent devient un lieu, et les demandes passées suivent', () => {
  const a = demander({ lieu: 'Bureau 12 du pavillon' });
  const b = demander({ lieu: 'bureau 12 du Pavillon' });
  assert.equal(L.lieuxEcrits().find((x) => /pavillon/i.test(x.texte)).n, 2);
  assert.throws(() => L.rattacherLieu('admin', 'Bureau 12 du pavillon', 'nulle part'), /pas dans le plan/);
  const id = L.rattacherLieu('admin', 'Bureau 12 du pavillon');
  assert.deepEqual([I.interventionParId(a.id).lieu_id, I.interventionParId(b.id).lieu_id], [id, id]);
  demander({ lieu: 'la 214 au fond' });
  assert.equal(L.rattacherLieu('admin', 'la 214 au fond', 'B214'), b214);
  assert.throws(() => L.rattacherLieu('admin', 'la 214 au fond', 'B214'), /ne figure plus/);
});

test('conservation : une demande close perd ce qui touche aux personnes, et garde le lieu et le domaine', () => {
  const i = demander({ telephone: '4512', surPlace: 'La collègue', origine: { ip: '10.0.0.8', nom: 'PC-01001', poste: null, source: 'inventaire' } });
  I.regler('yanis', i.id, { motif: 'Fait' });
  ouvrirDb().prepare("UPDATE interventions SET traite_le = '2010-01-01 08:00:00' WHERE id = ?").run(i.id);
  const bilan = purger('admin', { annees: 10 });
  assert.equal(bilan.interventions, 1);
  const v = I.interventionParId(i.id);
  assert.deepEqual([v.description, v.telephone, v.sur_place, v.ip, v.poste_nom], ['', null, null, null, null]);
  assert.equal(v.lieu_id, b214);
});
