// Indicateurs des équipes techniques : des délais et des retards fabriqués, dont le résultat est connu d'avance.

import test from 'node:test';
import assert from 'node:assert/strict';

import './_env.js';

const { initialiserSchema, ouvrirDb } = await import('../src/db.js');
const A = await import('../src/administration.js');
const E = await import('../src/equipes.js');
const I = await import('../src/interventions.js');
const Q = await import('../src/equipements.js');
const V = await import('../src/preventif.js');
const G = await import('../src/registre.js');
const C = await import('../src/contrats.js');
const T = await import('../src/indicateurs-techniques.js');
const { duree } = await import('../src/routes/indicateurs.js');
const { creerApp } = await import('../src/serveur.js');

initialiserSchema();
const db = ouvrirDb();
const MDP = 'mot-de-passe-de-test';
for (const [login, role] of [['claire', 'utilisateur'], ['ines', 'utilisateur'], ['marc', 'utilisateur'], ['luc', 'controleur'], ['mona', 'materiel']]) {
  A.creerUtilisateur('test', { login, nom: login, role, motDePasse: MDP, matricule: `M-${login}`, email: `${login}@exemple.fr` });
}
E.ajouterDomainesCourants('admin');
const equipe = Object.fromEntries(E.listerEquipes().map((e) => [e.libelle, e.id]));
const BIO = equipe['Biomédical'];
const TECH = equipe['Services techniques'];
E.enregistrerEquipe('admin', { id: BIO, libelle: 'Biomédical', membres: 'ines' });
E.enregistrerEquipe('admin', { id: TECH, libelle: 'Services techniques', membres: 'marc' });
const dom = Object.fromEntries(E.listerDomaines().map((d) => [d.icone, d.id]));
const jour = G.aujourdhui();
const plus = (n) => V.ajouterPeriode(jour, n, 'jour');
const depuis = plus(-180);
const heure = (il) => new Date(Date.now() - il * 3600000).toISOString().slice(0, 19).replace('T', ' ');
const claire = { matricule: 'M-claire', nom: 'Petit', prenom: 'Claire' };
const panne = (icone, reste = {}) => I.creerIntervention('claire', { genre: 'panne', domaineId: dom[icone], description: 'En panne.', agent: claire, lieu: 'Bloc 3', ...reste });
const dater = (id, dates) => db.prepare(`UPDATE interventions SET ${Object.keys(dates).map((c) => `${c} = ?`).join(', ')} WHERE id = ?`).run(...Object.values(dates), id);

const appareil = Q.enregistrerEquipement('ines', { inventaire: 'BM-1', type: 'Pousse-seringue', equipeId: BIO, marque: 'Médiflux', modele: 'PS 50', lieu: 'Bloc 3' });

test('une durée se lit en minutes, en heures, puis en jours', () => {
  assert.deepEqual([null, 0, 12 / 1440, 5 / 24, 30 / 24, 2.5, 12].map(duree), ['-', '1 min', '12 min', '5 h', '30 h', '2,5 j', '12 j']);
});

test('la prise en charge se date une seule fois, au premier geste de l’équipe', () => {
  const i = panne('goutte');
  assert.equal(I.interventionParId(i.id).pris_le, null);
  I.noter('claire', i.id, { texte: 'Ça coule toujours.', demandeur: true });
  assert.equal(I.interventionParId(i.id).pris_le, null, 'un message du demandeur n’est pas une prise en charge');
  I.confier('marc', i.id, 'marc');
  assert.ok(I.interventionParId(i.id).pris_le);
  dater(i.id, { pris_le: '2026-01-01 08:00:00' });
  I.noter('marc', i.id, { texte: 'Pièce commandée.' });
  I.regler('marc', i.id, { motif: 'Joint changé.' });
  assert.equal(I.interventionParId(i.id).pris_le, '2026-01-01 08:00:00');
  I.rouvrir('claire', i.id, { motif: 'Ça recommence.' });
  assert.equal(I.interventionParId(i.id).rouvertures, 1);
  const seule = panne('goutte');
  I.regler('claire', seule.id, { demandeur: true });
  assert.equal(I.interventionParId(seule.id).pris_le, null, 'réglée toute seule : personne ne s’en est saisi');
  db.prepare('DELETE FROM intervention_notes').run();
  db.prepare('DELETE FROM interventions').run();
});

test('délais des pannes : prise en charge, règlement, gravité, domaine, et chacun son équipe', () => {
  // Trois pannes biomédicales réglées en 2, 4 et 12 heures, prises en une heure ; une d'eau en 48 heures.
  for (const h of [2, 4, 12]) {
    const i = panne('medical', { gene: 2, appareil: 'BM-1' });
    dater(i.id, { statut: 'resolue', cree_le: heure(100), pris_le: heure(99), traite_le: heure(100 - h) });
  }
  const eau = panne('goutte');
  dater(eau.id, { statut: 'resolue', cree_le: heure(100), traite_le: heure(52), rouvertures: 1 });
  const vieille = panne('goutte');
  dater(vieille.id, { statut: 'resolue', cree_le: heure(24 * 300), traite_le: heure(24 * 299) });
  dater(panne('goutte').id, { statut: 'annulee', traite_le: heure(1) });
  panne('goutte', { gene: 1 });

  const bio = T.bilanInterventions({ depuis, equipes: [BIO] });
  assert.deepEqual([bio.pannes.recues, bio.pannes.reglees, bio.pannes.rouvertes], [3, 3, 0]);
  assert.equal(Math.round(bio.pannes.reglement.mediane * 24), 4);
  assert.equal(Math.round(bio.pannes.prise.mediane * 24), 1);
  assert.deepEqual(bio.parGene.map((g) => g.reglees), [3, 0, 0], 'du plus grave au moins grave');
  const tech = T.bilanInterventions({ depuis, equipes: [TECH] });
  assert.deepEqual([tech.pannes.recues, tech.pannes.reglees, tech.pannes.rouvertes], [2, 1, 1], 'ni la classée sans suite, ni celle d’avant la période');
  assert.equal(Math.round(tech.pannes.reglement.mediane * 24), 48);
  assert.equal(T.bilanInterventions({ depuis, equipes: [BIO, TECH] }).parDomaine.length, 2);
  assert.equal(T.bilanInterventions({ depuis, equipes: [] }).pannes.recues, 0, 'sans équipe, rien');

  const ici = T.interventionsEnCours([TECH]);
  assert.deepEqual([ici.toutes.n, ici.libres.n, ici.bloquantes.n, ici.attente.n], [1, 1, 1, 0]);
  const r = T.pannesRepetees({ depuis, equipes: [BIO, TECH] });
  assert.deepEqual(r.appareils.map((a) => [a.nom, a.n]), [['BM-1', 3]]);
  const mois = [new Date().toISOString().slice(0, 7)];
  assert.ok(T.interventionsParMois(mois, [TECH])[0].pannes >= 1);
});

test('entretiens tenus : à temps, après la date, toujours dus, et un vieux retard ne s’efface pas', () => {
  const typeId = Q.equipementParId(appareil).type_id;
  const plan = V.creerPlan('ines', { typeId, libelle: 'Contrôle qualité', nature: 'controle', tousLes: 1, unite: 'mois', reglementaire: true, premiere: plus(-90) });
  const cible = `${plan}-${appareil}`;
  const faire = (faitLe) => V.faireEntretiens('ines', [cible], { faitLe, resultat: 'conforme' });
  const prevus = () => db.prepare('SELECT prevu_le FROM operations WHERE plan_id = ? ORDER BY id').all(plan).map((o) => o.prevu_le);

  faire(plus(-91));
  assert.deepEqual(prevus(), [plus(-90)], 'le compte rendu garde la date à laquelle il répond');
  const suivant = V.ajouterPeriode(plus(-91), 1, 'mois');
  faire(plus(-50));
  assert.deepEqual(prevus(), [plus(-90), suivant]);
  faire(plus(-85));
  assert.equal(prevus()[2], null, 'un compte rendu saisi après coup ne répond à aucune date');

  const t = T.tenueEntretiens({ depuis, equipes: [BIO] });
  assert.deepEqual([t.global.attendus, t.global.aTemps, t.global.tard, t.global.dus], [3, 1, 1, 1]);
  assert.equal(t.reglementaire.attendus, 3);
  const court = T.tenueEntretiens({ depuis: plus(-2), equipes: [BIO] });
  assert.deepEqual([court.global.attendus, court.global.dus, court.global.taux], [1, 1, 0]);
  assert.equal(T.tenueEntretiens({ depuis, equipes: [TECH] }).global.taux, null, 'rien d’attendu : pas de taux inventé');
  assert.equal(T.entretienEnCours([BIO]).retard.reglementaires, 1);
});

test('coût de l’entretien : interventions et pièces, rangées par type', () => {
  G.consigner('ines', appareil, { nature: 'reparation', texte: 'Clavier remplacé.', cout: '100', minutes: 30 });
  const piece = C.enregistrerPiece('ines', { equipeId: BIO, reference: 'BAT', libelle: 'Batterie', quantite: '5', seuil: '1', prix: '20' });
  C.sortirPiece('ines', piece, { quantite: 2, equipes: [BIO], materielId: appareil });
  const a = T.activiteEntretien({ depuis, equipes: [BIO] });
  assert.deepEqual([a.global.reparations, a.global.minutes, a.global.cout], [1, 30, 140]);
  assert.deepEqual([a.parType[0].libelle, a.parType[0].interventions, a.parType[0].pieces], ['Pousse-seringue', 100, 40]);
  assert.equal(T.activiteEntretien({ depuis, equipes: [TECH] }).global.cout, 0);
});

const serveur = creerApp().listen(0, '127.0.0.1');
await new Promise((r) => serveur.once('listening', r));
const BASE = `http://127.0.0.1:${serveur.address().port}`;
test.after(() => serveur.close());
async function client(login) {
  let cookie = '';
  const go = async (chemin, options = {}) => {
    const r = await fetch(BASE + chemin, { ...options, redirect: 'manual', headers: { cookie } });
    const sc = r.headers.getSetCookie();
    if (sc.length) cookie = sc.map((x) => x.split(';')[0]).join('; ');
    return r;
  };
  const jeton = (await (await go('/connexion')).text()).match(/name="_csrf" value="([a-f0-9]+)"/)[1];
  await go('/connexion', { method: 'POST', body: new URLSearchParams({ login, motDePasse: MDP, _csrf: jeton }) });
  return go;
}

test('à l’écran : l’équipe voit les siens, le contrôle voit tout, l’agent rien', async () => {
  const ines = await client('ines');
  const page = await (await ines('/indicateurs/pannes')).text();
  assert.match(page, /BM-1/);
  assert.doesNotMatch(page, /Eau, sanitaires/, 'les pannes d’une autre équipe restent chez elle');
  assert.doesNotMatch(page, /name="equipe"/);
  assert.match(page, /class="actif" aria-current="page">Indicateurs/);
  const forcee = await (await ines(`/indicateurs/pannes?equipe=${TECH}`)).text();
  assert.doesNotMatch(forcee, /Eau, sanitaires/, 'demander une autre équipe ne l’ouvre pas');
  assert.match(await (await ines('/indicateurs/entretiens')).text(), /Contrôle qualité/);
  assert.equal((await ines('/indicateurs')).status, 403);

  const luc = await client('luc');
  const tout = await (await luc('/indicateurs/pannes')).text();
  assert.match(tout, /Eau, sanitaires/);
  assert.match(tout, /name="equipe"/);
  assert.match(await (await luc('/indicateurs')).text(), /href="\/indicateurs\/entretiens"/);

  const csv = Buffer.from(await (await luc(`/indicateurs/pannes.csv?equipe=${BIO}`)).arrayBuffer()).toString('utf8');
  assert.match(csv, /total;pannes;3;3;0;1,0;1,0;4,0/);
  assert.match(await (await luc('/indicateurs/entretiens.csv')).text(), /entretien attendu;Contrôle qualité;Pousse-seringue;oui;3;1;1;1/);
  assert.equal((await (await client('mona'))('/indicateurs/entretiens')).status, 200, 'le gestionnaire du matériel lit le parc');
  const claireVoit = await client('claire');
  for (const c of ['pannes', 'entretiens', 'pannes.csv', 'entretiens.csv']) assert.equal((await claireVoit(`/indicateurs/${c}`)).status, 403);
});
