// Un gros import ne doit bloquer personne : l'essai se fait à côté, l'écriture par petits lots.

import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';

import './_env.js';

const { config } = await import('../src/config.js');
const { initialiserSchema, ouvrirDb, transaction } = await import('../src/db.js');
const A = await import('../src/administration.js');
const E = await import('../src/equipes.js');
const R = await import('../src/reprise.js');
const S = await import('../src/reprise-suivi.js');
const { tracer, verifierChaine } = await import('../src/audit.js');
const { creerApp } = await import('../src/serveur.js');

initialiserSchema();
const db = ouvrirDb();
const MDP = 'mot-de-passe-de-test';
for (const login of ['ines', 'marc']) A.creerUtilisateur('test', { login, nom: login, role: 'utilisateur', motDePasse: MDP, matricule: `M-${login}`, email: `${login}@exemple.fr` });
E.ajouterDomainesCourants('admin');
const BIO = E.listerEquipes().find((e) => e.libelle === 'Biomédical').id;
E.enregistrerEquipe('admin', { id: BIO, libelle: 'Biomédical', membres: 'ines' });
const csv = (...lignes) => Buffer.from(lignes.join('\n'));
const parc = (n, debut = 0) => csv('Inventaire;Type;Marque;Lieu;Périodicité;Dernier entretien', ...Array.from({ length: n }, (_, i) => `G-${debut + i};Type ${i % 20};M;Local ${i % 50};12;04/02/2026`));
const combien = () => db.prepare('SELECT COUNT(*) n FROM materiels').get().n;
const deposer = (tampon, quoi = 'parc') => R.fichierDepose('ines', R.deposerFichier('ines', { quoi, equipeId: BIO, nom: 'f.csv', tampon }));
// Selon la machine, la page attend encore ou montre déjà le résultat : on lit celle qui conclut.
const conclure = async (qui, chemin) => {
  for (let i = 0; i < 600; i += 1) {
    const page = await qui.lire(chemin);
    if (!/<title>(Vérification|Import) en cours/.test(page)) return page;
    await new Promise((r) => { setTimeout(r, 50); });
  }
  throw new Error('la vérification ne finit pas');
};
const copies = () => fs.readdirSync(path.dirname(config.dbPath)).filter((n) => n.startsWith('verification-'));

const serveur = creerApp().listen(0, '127.0.0.1');
await new Promise((r) => serveur.once('listening', r));
const BASE = `http://127.0.0.1:${serveur.address().port}`;
test.after(() => serveur.close());
async function client(login) {
  let cookie = '';
  let jeton = '';
  const go = async (chemin, options = {}) => {
    const r = await fetch(BASE + chemin, { ...options, redirect: 'manual', headers: { cookie } });
    const sc = r.headers.getSetCookie();
    if (sc.length) cookie = sc.map((x) => x.split(';')[0]).join('; ');
    return r;
  };
  const lire = async (chemin) => {
    const html = await (await go(chemin)).text();
    jeton = html.match(/name="_csrf" value="([a-f0-9]+)"/)?.[1] ?? jeton;
    return html;
  };
  await lire('/connexion');
  await go('/connexion', { method: 'POST', body: new URLSearchParams({ login, motDePasse: MDP, _csrf: jeton }) });
  await lire('/panne');
  return { go, lire, jeton: () => jeton };
}

test("l'essai se fait sur une copie : rien n'est écrit, et la copie est effacée", async () => {
  const f = deposer(parc(30));
  const journal = db.prepare('SELECT COUNT(*) n FROM journal_audit').get().n;
  const t = S.lancer('ines', f, 'verifier');
  await t.fin;
  assert.deepEqual([t.erreur, t.refus, t.resultat.total, t.resultat.bilan.creees], ['', '', 30, 30]);
  assert.equal(t.resultat.exemple[0], 'G-0');
  assert.equal(combien(), 0);
  assert.equal(db.prepare('SELECT COUNT(*) n FROM journal_audit').get().n, journal);
  assert.deepEqual(copies(), []);
  assert.equal(S.travailDe('marc', f.id), null, 'chacun ne suit que ses fichiers');
});

test('une copie laissée par un arrêt brutal est effacée au démarrage', () => {
  const dossier = path.dirname(config.dbPath);
  fs.writeFileSync(path.join(dossier, 'verification-1-1-1.db'), 'x');
  fs.writeFileSync(path.join(dossier, 'verification-1-1-1.db-wal'), 'x');
  assert.equal(S.effacerCopies(), 2);
  assert.ok(fs.existsSync(config.dbPath));
});

test('pendant un gros import, les autres continuent : pages rapides, demandes enregistrées, journal intact', async () => {
  const marc = await client('marc');
  const f = deposer(parc(2500));
  const t = S.lancer('ines', f, 'importer');
  assert.equal(S.lancer('ines', f, 'importer'), t, 'deux clics, un seul import');
  while (!t.faites) await new Promise((r) => { setTimeout(r, 10); });
  const temps = [];
  let vuesEnRoute = 0;
  while (!t.termine) {
    const debut = performance.now();
    assert.equal((await marc.go('/panne')).status, 200);
    temps.push(performance.now() - debut);
    tracer('marc', 'test:pendant');
    if (!t.termine && t.faites < t.total) vuesEnRoute += 1;
  }
  assert.equal(t.erreur, '');
  assert.deepEqual([t.resultat.creees, t.resultat.erreurs.length, combien()], [2500, 0, 2500]);
  assert.ok(vuesEnRoute >= 5, `${vuesEnRoute} pages servies pendant l'import`);
  temps.sort((a, b) => a - b);
  // L'import d'un seul tenant bloquait plusieurs secondes : la marge est large pour une machine lente.
  assert.ok(temps[Math.floor(temps.length / 2)] < 400, `page médiane en ${Math.round(temps[Math.floor(temps.length / 2)])} ms`);
  assert.equal(verifierChaine().valide, true);
  assert.equal(R.fichierDepose('ines', f.id), null, 'le fichier importé est effacé');
});

test('par lots ou d’un seul tenant, le résultat est le même', async () => {
  const deja = await R.reprendreParLots('ines', 'parc', R.lireReprise('parc', parc(120), { equipeId: BIO }), { equipeId: BIO, lotMs: 0 });
  const entier = R.reprendre('ines', 'parc', parc(120), { equipeId: BIO });
  assert.deepEqual([deja.creees, deja.modifiees, deja.erreurs], [0, 120, []]);
  assert.deepEqual({ ...deja, simuler: 0 }, { ...entier, simuler: 0 });
});

test("interrompu en route : ce qui est écrit reste, et relancer termine sans doubler", async () => {
  const avant = combien();
  const f = deposer(parc(60, 90000));
  R.marquerImport(f.id);
  await assert.rejects(R.reprendreParLots('ines', 'parc', R.lireReprise('parc', parc(60, 90000), { equipeId: BIO }), {
    equipeId: BIO, lotMs: 0, avancer: (n) => { if (n === 25) throw new Error('coupure'); },
  }), /coupure/);
  assert.equal(combien(), avant + 25);
  const ines = await client('ines');
  assert.match(await conclure(ines, `/equipements/importer/fichier/${f.id}`), /arrêté avant la fin/);
  const t = S.lancer('ines', R.fichierDepose('ines', f.id), 'importer');
  await t.fin;
  assert.deepEqual([t.resultat.creees, t.resultat.modifiees, combien()], [35, 25, avant + 60]);
});

test('une ligne refusée ne fait pas tomber les suivantes avec elle', () => {
  // La première ligne crée l'entretien de 7 mois puis échoue sur sa date : la suivante doit pouvoir le créer à son tour.
  const b = R.reprendre('ines', 'parc', csv('Inventaire;Type;Périodicité;Dernier entretien', 'N-1;Nouveau;7;01/01/2999', 'N-2;Nouveau;7;04/02/2026', 'N-3;Nouveau;7;04/02/2026'), { equipeId: BIO });
  assert.deepEqual([b.creees, b.erreurs.map((e) => e.ligne)], [2, [2]]);
});

test('à l’écran : fichier illisible refusé, même sur une machine lente, avancement lisible par la page', async () => {
  const ines = await client('ines');
  await ines.lire('/equipements/importer');
  const corps = new FormData();
  corps.append('_csrf', ines.jeton());
  corps.append('equipeId', String(BIO));
  corps.append('piece', new Blob(['']), 'vide.csv');
  let r = await ines.go('/equipements/importer/parc', { method: 'POST', body: corps });
  // Une machine lente passe par la page d'attente : le refus s'y lit pareil.
  for (let i = 0; i < 20 && r.status === 302; i += 1) {
    const suite = r.headers.get('location');
    await S.travailDe('ines', suite.split('/').pop()).fin;
    r = await ines.go(suite);
  }
  assert.equal(r.status, 400);
  assert.equal(db.prepare('SELECT COUNT(*) n FROM reprises').get().n, 0);
  // Refus arrivé après l'attente : affiché, jamais relancé en boucle.
  const mauvais = deposer('');
  await S.lancer('ines', mauvais, 'verifier').fin;
  const refus = await ines.go(`/equipements/importer/fichier/${mauvais.id}`);
  assert.equal(refus.status, 400);
  assert.match(await refus.text(), /Fichier refusé/);
  assert.equal(db.prepare('SELECT COUNT(*) n FROM reprises').get().n, 0);
  const f = deposer(parc(3000));
  S.lancer('ines', f, 'verifier');
  const page = await ines.lire(`/equipements/importer/fichier/${f.id}`);
  assert.match(page, /Vérification en cours|Rien n'est encore écrit/);
  const etat = await (await ines.go(`/equipements/importer/fichier/${f.id}/etat`)).json();
  assert.equal(typeof etat.termine, 'boolean');
  await S.travailDe('ines', f.id).fin;
  assert.equal((await (await client('marc')).go(`/equipements/importer/fichier/${f.id}/etat`)).status, 403);
});

test('une transaction réserve l’écriture dès le début, imbriquée comprise', () => {
  assert.equal(transaction(() => transaction(() => 3)), 3);
  assert.throws(() => transaction(() => { throw new Error('non'); }), /non/);
  assert.equal(db.prepare('PRAGMA busy_timeout').get().timeout, 5000);
});
