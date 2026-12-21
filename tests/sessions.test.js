import test from 'node:test';
import assert from 'node:assert/strict';

import './_env.js';

const { initialiserSchema, ouvrirDb } = await import('../src/db.js');
const { MagasinSessions } = await import('../src/sessions.js');

initialiserSchema();
const magasin = new MagasinSessions({ purgeMs: 0 });
const attendre = (fn) => new Promise((resoudre, rejeter) => fn((e, v) => (e ? rejeter(e) : resoudre(v))));
const expiree = () => ({ cookie: { expires: new Date(Date.now() - 1000).toISOString() } });

test('sessions : écriture, relecture, expiration à la lecture, purge, destruction', async () => {
  await attendre((cb) => magasin.set('s1', { cookie: { maxAge: 60000 }, utilisateur: { login: 'a' } }, cb));
  assert.equal((await attendre((cb) => magasin.get('s1', cb))).utilisateur.login, 'a');

  await attendre((cb) => magasin.set('s2', expiree(), cb));
  assert.equal(await attendre((cb) => magasin.get('s2', cb)), null);
  assert.equal(ouvrirDb().prepare('SELECT COUNT(*) n FROM sessions WHERE sid = ?').get('s2').n, 0, 'supprimée à la lecture');

  await attendre((cb) => magasin.set('s3', expiree(), cb));
  assert.equal(magasin.purger(), 1);

  await attendre((cb) => magasin.destroy('s1', cb));
  assert.equal(await attendre((cb) => magasin.get('s1', cb)), null);
  assert.equal(await attendre((cb) => magasin.length(cb)), 0);
});

test('sessions : touch prolonge, et une autre instance relit la même base', async () => {
  await attendre((cb) => magasin.set('s4', { cookie: { maxAge: 1000 }, utilisateur: { login: 'b' } }, cb));
  const avant = ouvrirDb().prepare('SELECT expire FROM sessions WHERE sid = ?').get('s4').expire;
  await attendre((cb) => magasin.touch('s4', { cookie: { maxAge: 3600000 } }, cb));
  const apres = ouvrirDb().prepare('SELECT expire FROM sessions WHERE sid = ?').get('s4').expire;
  assert.ok(apres > avant);

  const autre = new MagasinSessions({ purgeMs: 0 });
  assert.equal((await attendre((cb) => autre.get('s4', cb))).utilisateur.login, 'b');
});

// --- Un poste de service se partage -------------------------------------------------------------------

const { creerUtilisateur } = await import('../src/administration.js');
const E = await import('../src/equipes.js');
const { config } = await import('../src/config.js');
const { creerApp } = await import('../src/serveur.js');
const { journal } = await import('../src/audit.js');
const MDP = 'mot-de-passe-de-test';
for (const login of ['claire', 'yanis']) creerUtilisateur('test', { login, nom: `${login} test`, role: 'utilisateur', motDePasse: MDP, matricule: `M-${login}`, email: `${login}@exemple.fr` });
E.ajouterDomainesCourants('admin');
E.enregistrerEquipe('admin', { ...E.listerEquipes()[0], membres: 'yanis' });
const serveur = creerApp().listen(0, '127.0.0.1');
await new Promise((r) => serveur.once('listening', r));
const BASE = `http://127.0.0.1:${serveur.address().port}`;
test.after(() => serveur.close());

async function connecte(login) {
  let cookie = '';
  let brut = '';
  const go = async (chemin, options = {}) => {
    const r = await fetch(BASE + chemin, { ...options, redirect: 'manual', headers: { cookie } });
    const sc = r.headers.getSetCookie();
    if (sc.length) { [brut] = sc; cookie = brut.split(';')[0]; }
    return r;
  };
  const jeton = (await (await go('/connexion')).text()).match(/name="_csrf" value="([a-f0-9]+)"/)[1];
  assert.equal((await go('/connexion', { method: 'POST', body: new URLSearchParams({ login, motDePasse: MDP, _csrf: jeton }) })).headers.get('location'), '/');
  const minutes = () => Math.round((Date.parse(brut.match(/Expires=([^;]+)/)[1]) - Date.now()) / 60000);
  return { go, minutes };
}
const enBase = (login) => ouvrirDb().prepare("SELECT sid, expire, donnees FROM sessions WHERE json_extract(donnees, '$.utilisateur.login') = ?").get(login);

test('inactivité : courte pour un agent, plus longue pour une équipe, prolongée à chaque page', async () => {
  const claire = await connecte('claire');
  assert.equal(claire.minutes(), config.inactivite.agents);
  const yanis = await connecte('yanis');
  assert.equal(yanis.minutes(), config.inactivite.equipes);

  ouvrirDb().prepare('UPDATE sessions SET expire = ? WHERE sid = ?').run(Date.now() + 20000, enBase('claire').sid);
  assert.equal((await claire.go('/session')).status, 204);
  assert.ok(enBase('claire').expire > Date.now() + 14 * 60000, 'un geste repousse la fin');

  ouvrirDb().prepare('UPDATE sessions SET expire = ? WHERE sid = ?').run(Date.now() - 1, enBase('claire').sid);
  assert.equal((await claire.go('/')).headers.get('location'), '/connexion');
  assert.equal((await claire.go('/session')).status, 401);
});

test('la journée est la limite, même sans pause', async () => {
  const yanis = await connecte('yanis');
  const poser = (debut) => {
    const l = enBase('yanis');
    ouvrirDb().prepare('UPDATE sessions SET donnees = ? WHERE sid = ?').run(JSON.stringify({ ...JSON.parse(l.donnees), debut }), l.sid);
  };
  ouvrirDb().prepare("DELETE FROM sessions WHERE json_extract(donnees, '$.utilisateur.login') = 'yanis' AND sid <> ?").run(ouvrirDb().prepare("SELECT sid FROM sessions WHERE json_extract(donnees, '$.utilisateur.login') = 'yanis' ORDER BY rowid DESC").get().sid);
  poser(Date.now() - 8 * 3600000 + 10 * 60000);
  await yanis.go('/');
  assert.equal(yanis.minutes(), 10, 'dix minutes avant la fin, plus que dix minutes');
  poser(Date.now() - 8 * 3600000 - 1000);
  assert.equal((await yanis.go('/')).headers.get('location'), '/connexion?fin=journee');
});

test('la page dit au nom de qui on demande, et se ferme seule', async () => {
  const claire = await connecte('claire');
  for (const chemin of ['/', '/demande', `/intervention/nouvelle?genre=panne&domaine=${E.listerDomaines()[0].id}`]) {
    const html = await (await claire.go(chemin)).text();
    assert.match(html, /au nom de <b>claire test<\/b>\. <a href="\/deconnexion">Ce n'est pas vous \?/, chemin);
    assert.match(html, /id="inactivite"/, chemin);
  }
  assert.equal((await claire.go('/deconnexion?fin=inactivite')).headers.get('location'), '/connexion?fin=inactivite');
  assert.match(journal({ q: 'auth:deconnexion' })[0].details, /inactivite/);
  assert.match(await (await claire.go('/connexion?fin=inactivite')).text(), /nul ne demande à votre place/);
  assert.doesNotMatch(await (await claire.go('/connexion?fin=toString')).text(), /function/);
});
