// Matériel : parc, attributions, demandes, départ, conservation, écrans et droits.

import test from 'node:test';
import assert from 'node:assert/strict';

import './_env.js';

const { initialiserSchema, ouvrirDb } = await import('../src/db.js');
const A = await import('../src/administration.js');
const H = await import('../src/habilitations.js');
const M = await import('../src/materiel.js');
const R = await import('../src/retours.js');
const { roleDepuisGroupes } = await import('../src/roles.js');
const { departsAConfirmer } = await import('../src/departs.js');
const { journal, etatChaine } = await import('../src/audit.js');
const { creerApp } = await import('../src/serveur.js');

initialiserSchema();
const gestion = A.creerCategorie('test', { libelle: 'Gestion' });
const paie = A.creerApplication('test', { code: 'PAIE', libelle: 'Paie', categorieId: gestion });
A.creerUf('test', { code: '2401', libelle: 'Urgences' });
const uf = H.listerUfs()[0].id;
const MDP = 'mot-de-passe-de-test';
for (const [login, nom, role, matricule] of [
  ['admin', 'Sophie Martin', 'admin', 'A0001'], ['mat', 'Hugo Lambert', 'materiel', 'M0001'], ['agent', 'Claire Petit', 'utilisateur', 'E45678'],
  ['autre', 'Nadia Garcia', 'utilisateur', 'E51230'], ['ctrl', 'Luc Bernard', 'controleur', 'C0001'],
]) A.creerUtilisateur('test', { login, nom, role, motDePasse: MDP, matricule, email: `${login}@exemple.fr` });
A.creerUtilisateur('test', { login: 'ref', nom: 'Pierre Durand', role: 'referent', motDePasse: MDP, applicationIds: [paie] });

const serveur = creerApp().listen(0, '127.0.0.1');
await new Promise((r) => serveur.once('listening', r));
const BASE = `http://127.0.0.1:${serveur.address().port}`;
test.after(() => serveur.close());

async function client(login) {
  let cookie = '';
  const go = async (chemin, options = {}) => {
    const r = await fetch(BASE + chemin, { ...options, redirect: 'manual', headers: { ...(options.headers ?? {}), cookie } });
    const sc = r.headers.getSetCookie?.() ?? [];
    if (sc.length) cookie = sc.map((c) => c.split(';')[0]).join('; ');
    return r;
  };
  const lire = async (chemin) => (await (await go(chemin)).text()).replace(/<style[\s\S]*?<\/style>|<script[\s\S]*?<\/script>/g, '');
  const poster = async (chemin, champs, depuis) => {
    const corps = new URLSearchParams(champs);
    corps.set('_csrf', (await (await go(depuis)).text()).match(/name="_csrf" value="([a-f0-9]+)"/)?.[1] ?? '');
    return go(chemin, { method: 'POST', body: corps, headers: { 'content-type': 'application/x-www-form-urlencoded' } });
  };
  await poster('/connexion', { login, motDePasse: MDP }, '/connexion');
  return { go, lire, poster };
}
const claire = { matricule: 'E45678', nom: 'Petit', prenom: 'Claire' };
const nadia = { matricule: 'E51230', nom: 'Garcia', prenom: 'Nadia' };

test('sans type déclaré, le matériel reste invisible', async () => {
  assert.equal(M.materielActif(), false);
  const agent = await client('agent');
  const accueil = await agent.lire('/');
  assert.match(accueil, /Un accès à un logiciel/);
  assert.doesNotMatch(accueil, /Du matériel/);
  assert.doesNotMatch(await agent.lire('/habilitations/nouvelle'), /cat-materiel/);
  assert.equal((await agent.go('/materiel/signaler')).headers.get('location'), '/');
});

test('types courants : ajoutés une seule fois, par l’administrateur', async () => {
  const admin = await client('admin');
  assert.match(await admin.lire('/admin/materiel'), /Ajouter les types courants/);
  assert.equal((await admin.poster('/admin/materiel/courants', {}, '/admin/materiel')).status, 302);
  assert.equal(M.listerTypes().length, M.TYPES_COURANTS.length);
  assert.equal(M.ajouterTypesCourants('admin'), 0, 'rien à ajouter la seconde fois');
  assert.throws(() => M.creerType('admin', { libelle: 'tablette' }), /existe déjà/);
  const agent = await client('agent');
  assert.equal((await agent.go('/admin/materiel')).status, 403);
});

const type = (libelle) => M.listerTypes().find((t) => t.libelle === libelle).id;

test('attribution : un seul détenteur à la fois, la reprise ferme la période', () => {
  const pc = M.creerMateriel('mat', { inventaire: 'PC-1', typeId: type('Ordinateur portable'), modele: 'Latitude' });
  assert.throws(() => M.creerMateriel('mat', { inventaire: 'pc-1', typeId: type('Écran') }), /déjà utilisé/);
  assert.throws(() => M.attribuer('mat', pc, {}), /à quel agent ou à quel service/);
  const remis = M.attribuer('mat', pc, { agent: claire, motif: 'Prise de poste' });
  assert.equal(M.nomDetenteur(remis), 'Petit Claire');
  assert.throws(() => M.attribuer('mat', pc, { agent: nadia }), /n'est pas en stock/);
  const rendu = M.changerEtat('mat', pc, { etat: 'stock' });
  assert.equal(rendu.attribution_id, null);
  assert.equal(rendu.attributions[0].repris_par, 'mat');
  M.attribuer('mat', pc, { agent: claire });
  assert.equal(M.materielParId(pc).attributions.length, 2, 'l’historique garde les deux périodes');
  assert.throws(() => M.changerEtat('mat', pc, { etat: 'sorti' }), /pourquoi ce matériel sort/);
});

test('une même saisie demande un accès et du matériel, tout ou rien', async () => {
  const agent = await client('agent');
  const chemin = `/habilitations/nouvelle/multiple?apps=${paie}&types=${type('Écran')}`;
  const html = await (await agent.go(chemin)).text();
  assert.match(html, /Envoyer les 2 demandes/);
  const deposer = (commentaire) => {
    const fd = new FormData();
    fd.set('_csrf', html.match(/name="_csrf" value="([a-f0-9]+)"/)[1]);
    for (const [k, v] of Object.entries({ apps: paie, types: type('Écran'), pour_autrui: '0', matricule: 'E45678', [`role_choix_${paie}`]: '__inconnu', ufIds: uf, commentaire })) fd.append(k, String(v));
    return agent.go('/habilitations/multiple', { method: 'POST', body: fd });
  };
  const avant = H.compterHabilitations();
  assert.equal((await deposer('')).status, 400, 'le matériel demande une raison');
  assert.equal(H.compterHabilitations(), avant, 'l’accès n’a pas été créé non plus');
  assert.equal((await deposer('Double écran pour la facturation')).headers.get('location'), '/mes-demandes?depose=2');
  const miennes = await agent.lire('/mes-demandes');
  assert.match(miennes, /href="\/materiel\/demandes\/\d+">Écran</);
  assert.match(miennes, /En attente de préparation/);
});

test('remise depuis la file : un numéro inconnu exige son modèle, puis entre au parc', async () => {
  const mat = await client('mat');
  const d = M.listerDemandesMateriel({ enAttente: true })[0];
  assert.match(await mat.lire('/'), /Ouvrir la file/);
  const dossier = await mat.lire(`/traiter/materiel/${d.id}`);
  assert.match(dossier, /class="file-item sel"/);
  assert.match(dossier, /Double écran pour la facturation/);
  const remettre = (champs) => mat.poster(`/materiel/demandes/${d.id}/remettre`, champs, '/materiel/nouveau');
  assert.equal((await remettre({ inventaire: 'EC-1' })).status, 400);
  assert.equal(M.compterMateriels({ q: 'EC-1' }), 0);
  assert.equal((await remettre({ inventaire: 'EC-1', modele: 'P2422H' })).status, 302);
  assert.equal(M.demandeMaterielParId(d.id).statut, 'remise');
  assert.ok(M.materielsDeAgent('E45678').some((m) => m.inventaire === 'EC-1'));
  assert.equal((await remettre({ inventaire: 'EC-1' })).status, 400, 'une demande ne se sert pas deux fois');
});

test('remplacement : l’agent signale, l’ancien matériel est repris et les deux fiches se répondent', async () => {
  const agent = await client('agent');
  const ancien = M.materielsDeAgent('E45678').find((m) => m.inventaire === 'PC-1');
  const signaler = (champs) => agent.poster('/materiel/signaler', champs, '/materiel/signaler');
  assert.match(await agent.lire('/materiel/signaler'), /PC-1/);
  assert.equal((await signaler({ materiel: ancien.id })).status, 400, 'sans raison');
  assert.equal((await signaler({ materiel: ancien.id, raison: 'panne' })).status, 302);
  assert.equal((await signaler({ materiel: ancien.id, raison: 'vol' })).status, 400, 'déjà signalé');
  assert.throws(() => M.creerDemandeMateriel('autre', { agent: nadia, materielId: ancien.id, raison: 'panne' }), /pas enregistré au nom/);

  const d = M.listerDemandesMateriel({ enAttente: true })[0];
  const neuf = M.creerMateriel('mat', { inventaire: 'PC-2', typeId: type('Ordinateur portable'), modele: 'Latitude 5450' });
  M.honorerDemande('mat', d.id, { inventaire: 'PC-2' });
  assert.equal(M.materielParId(ancien.id).etat, 'reparation');
  assert.equal(M.materielParId(ancien.id).remplacePar.inventaire, 'PC-2');
  const mat = await client('mat');
  const fiche = await mat.lire(`/materiel/${neuf}`);
  assert.match(fiche, /Remplace PC-1 : en panne/);
  assert.match(fiche, new RegExp(`href="/materiel/${ancien.id}"`));
});

test('un matériel jamais enregistré se signale aussi, et se règle sans remplacement', async () => {
  const autre = await client('autre');
  const r = await autre.poster('/materiel/signaler', { materiel: 'autre', typeId: type('Imprimante'), raison: 'panne' }, '/materiel/signaler');
  assert.equal(r.status, 302);
  const d = M.listerDemandesMateriel({ creePar: 'autre' })[0];
  assert.equal(d.materiel_id, null);
  assert.throws(() => M.reglerDemande('mat', d.id, { motif: '' }), /comment le problème/);
  M.reglerDemande('mat', d.id, { motif: 'Bourrage papier retiré' });
  assert.match(await autre.lire('/mes-demandes'), /Réglée : Bourrage papier retiré/);
});

test('refus motivé, lisible par le demandeur', async () => {
  const d = M.creerDemandeMateriel('agent', { agent: claire, typeId: type('Tablette'), commentaire: 'Réunions' });
  assert.throws(() => M.refuserDemandeMateriel('mat', d.id, { motif: ' ' }), /motivé/);
  M.refuserDemandeMateriel('mat', d.id, { motif: 'Réservées aux soins' });
  assert.match(await (await client('agent')).lire('/mes-demandes'), /Refusée : Réservées aux soins/);
});

test('départ : un seul signalement ferme les accès et liste le matériel', async () => {
  const h = H.creerHabilitation('test', { agent: claire, applicationId: paie, role: 'Saisie' });
  H.changerStatut('admin', h.id, 'executer');
  const tenus = M.materielsDeAgent('E45678').length;
  const autre = await client('autre');
  const r = await autre.poster('/depart', { matricule: 'E45678', motif: 'Mutation' }, '/depart');
  assert.match(await r.text(), /Matériel à récupérer/);
  assert.equal(R.retoursAttendus().length, tenus);
  const mat = await client('mat');
  const retour = R.retoursAttendus()[0];
  assert.match(await mat.lire(`/traiter/retour/${retour.id}`), /Motif : Mutation/);
  assert.equal((await mat.poster(`/materiel/${retour.materiel_id}/etat`, { etat: 'stock', retour: '/traiter' }, `/traiter/retour/${retour.id}`)).headers.get('location'), '/traiter');
  assert.equal(R.retoursAttendus().length, tenus - 1);
});

test('un prêt échu revient dans la file, une date passée est refusée', () => {
  const tel = M.creerMateriel('mat', { inventaire: 'TL-1', typeId: type('Téléphone'), modele: 'XCover' });
  assert.throws(() => M.attribuer('mat', tel, { agent: nadia, dateFin: '2020-01-01' }));
  M.attribuer('mat', tel, { agent: nadia, dateFin: '2099-01-01' });
  assert.ok(!R.retoursAttendus().some((t) => t.materiel_id === tel));
  assert.ok(R.retoursAttendus({ jour: '2099-01-02' }).some((t) => t.materiel_id === tel));
});

test('agent parti qui ne garde que du matériel : le départ reste à confirmer', () => {
  const ag = H.agentParMatricule('E51230');
  ouvrirDb().prepare("INSERT INTO departs_detectes (agent_id, source, motif, statut) VALUES (?, 'rh', 'Absent du fichier', 'a_confirmer')").run(ag.id);
  const d = departsAConfirmer().find((x) => x.agent_id === ag.id);
  assert.equal(d.acces_ouverts, 0);
  assert.equal(d.materiels, 1);
});

test('droits : le parc est réservé, une demande ne se lit que par les siens', async () => {
  const [agent, autre, ctrl, ref] = await Promise.all(['agent', 'autre', 'ctrl', 'ref'].map(client));
  const d = M.listerDemandesMateriel({ creePar: 'agent' })[0];
  const pc = M.listerMateriels({ q: 'PC-1' })[0].id;
  for (const chemin of ['/materiel', `/materiel/${pc}`, '/materiel/export.csv', '/materiel/nouveau']) assert.equal((await agent.go(chemin)).status, 403, chemin);
  assert.equal((await agent.go(`/materiel/demandes/${d.id}`)).status, 200);
  assert.equal((await autre.go(`/materiel/demandes/${d.id}`)).status, 403);
  assert.equal((await ctrl.go(`/materiel/${pc}`)).status, 200);
  assert.equal((await ctrl.go('/materiel/nouveau')).status, 403, 'le contrôleur lit sans modifier');
  assert.equal((await ctrl.poster(`/materiel/${pc}/etat`, { etat: 'stock' }, '/recherche')).status, 403);
  assert.equal((await ref.go('/materiel')).status, 403);
  assert.doesNotMatch(await ref.lire('/traiter'), /traiter\/materiel/);
  assert.equal(roleDepuisGroupes(['CN=GG_Mat,DC=ch'], { materiel: 'GG_Mat', utilisateur: 'GG_Mat' }), 'materiel');
});

test('export et journal : tout se lit en clair, la chaîne reste intacte', async () => {
  const ctrl = await client('ctrl');
  const csv = await (await ctrl.go('/materiel/export.csv')).text();
  assert.match(csv, /Numéro d'inventaire;Type;Modèle/);
  assert.match(csv, /PC-2;Ordinateur portable/);
  assert.ok(journal({ limite: 5 }).some((j) => j.action === 'materiel:exporter'));
  assert.equal(etatChaine().valide, true);
});
