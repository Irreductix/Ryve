// Reprise d'un autre outil (Excel ou CSV, colonnes à choisir), étiquettes à code QR, et ce qui se passe quand on les scanne.

import test from 'node:test';
import assert from 'node:assert/strict';
import crypto from 'node:crypto';

import './_env.js';

process.env.APP_URL = 'https://ryve.exemple.fr';
const { initialiserSchema, ouvrirDb } = await import('../src/db.js');
const A = await import('../src/administration.js');
const C = await import('../src/contrats.js');
const E = await import('../src/equipes.js');
const L = await import('../src/lieux.js');
const Q = await import('../src/equipements.js');
const R = await import('../src/reprise.js');
const T = await import('../src/etiquettes.js');
const V = await import('../src/preventif.js');
const I = await import('../src/interventions.js');
const { matriceQr } = await import('../src/qr.js');
const { lireTableau } = await import('../src/tableur.js');
const { creerJeton } = await import('../src/api.js');
const { creerApp } = await import('../src/serveur.js');

initialiserSchema();
const MDP = 'mot-de-passe-de-test';
for (const [login, nom, role, matricule] of [['admin', 'Admin', 'admin', 'A1'], ['claire', 'Claire Petit', 'utilisateur', 'E1'], ['ines', 'Inès Faure', 'utilisateur', 'T3'], ['marc', 'Marc Colin', 'utilisateur', 'T2']]) {
  A.creerUtilisateur('test', { login, nom, role, motDePasse: MDP, matricule, email: `${login}@exemple.fr` });
}
E.ajouterDomainesCourants('admin');
const equipe = Object.fromEntries(E.listerEquipes().map((e) => [e.libelle, e.id]));
const BIO = equipe['Biomédical'];
E.enregistrerEquipe('admin', { id: BIO, libelle: 'Biomédical', telephone: '4530', membres: 'ines' });
E.enregistrerEquipe('admin', { id: equipe['Services techniques'], libelle: 'Services techniques', membres: 'marc' });
const lieu = L.creerLieu('admin', { batiment: 'A', etage: '0', porte: 'A012', libelle: 'Salle de soins' });

const csv = (...lignes) => Buffer.from(lignes.join('\r\n'), 'utf8');
const reprendre = (quoi, tampon, plus = {}) => R.reprendre('ines', quoi, tampon, { equipeId: BIO, ...plus });

const serveur = creerApp().listen(0, '127.0.0.1');
await new Promise((r) => serveur.once('listening', r));
const BASE = `http://127.0.0.1:${serveur.address().port}`;
test.after(() => serveur.close());

const suivre = async (c, r) => conclure(c, r.headers.get('location'));
function visiteur() {
  let cookie = '';
  let jeton = '';
  const go = async (chemin, options = {}) => {
    const r = await fetch(BASE + chemin, { ...options, redirect: 'manual', headers: { cookie } });
    const sc = r.headers.getSetCookie?.() ?? [];
    if (sc.length) cookie = sc.map((x) => x.split(';')[0]).join('; ');
    return r;
  };
  const lire = async (chemin) => {
    const html = await (await go(chemin)).text();
    jeton = html.match(/name="_csrf" value="([a-f0-9]+)"/)?.[1] ?? jeton;
    return html;
  };
  const post = (chemin, champs) => go(chemin, { method: 'POST', body: new URLSearchParams({ ...champs, _csrf: jeton }) });
  const envoyer = (chemin, champs, tampon, nom) => {
    const f = new FormData();
    for (const [k, v] of Object.entries({ ...champs, _csrf: jeton })) f.append(k, String(v));
    f.append('piece', new Blob([tampon]), nom);
    return go(chemin, { method: 'POST', body: f });
  };
  const connecter = async (login) => { await lire('/connexion'); return post('/connexion', { login, motDePasse: MDP }); };
  return { go, lire, post, envoyer, connecter };
}
async function client(login) {
  const c = visiteur();
  await c.connecter(login);
  await c.lire('/');
  return c;
}

// Un classeur Excel minimal, sans compression : le lecteur doit s'en sortir sans bibliothèque.
function classeur(feuille, chaines = []) {
  const fichiers = {
    'xl/workbook.xml': '<workbook xmlns:r="r"><sheets><sheet name="Parc" sheetId="1" r:id="rId1"/></sheets></workbook>',
    'xl/_rels/workbook.xml.rels': '<Relationships><Relationship Id="rId1" Target="worksheets/sheet1.xml"/></Relationships>',
    'xl/styles.xml': '<styleSheet><cellXfs><xf numFmtId="0"/><xf numFmtId="14"/></cellXfs></styleSheet>',
    'xl/sharedStrings.xml': `<sst>${chaines.map((c) => `<si><t>${c}</t></si>`).join('')}</sst>`,
    'xl/worksheets/sheet1.xml': `<worksheet><sheetData>${feuille}</sheetData></worksheet>`,
  };
  const corps = [];
  const table = [];
  let place = 0;
  for (const [nom, texte] of Object.entries(fichiers)) {
    const [n, d] = [Buffer.from(nom), Buffer.from(texte)];
    const e = Buffer.alloc(30);
    e.writeUInt32LE(0x04034b50, 0); e.writeUInt32LE(d.length, 18); e.writeUInt32LE(d.length, 22); e.writeUInt16LE(n.length, 26);
    const c = Buffer.alloc(46);
    c.writeUInt32LE(0x02014b50, 0); c.writeUInt32LE(d.length, 20); c.writeUInt32LE(d.length, 24); c.writeUInt16LE(n.length, 28); c.writeUInt32LE(place, 42);
    corps.push(e, n, d);
    table.push(c, n);
    place += 30 + n.length + d.length;
  }
  const t = Buffer.concat(table);
  const fin = Buffer.alloc(22);
  fin.writeUInt32LE(0x06054b50, 0); fin.writeUInt16LE(5, 8); fin.writeUInt16LE(5, 10); fin.writeUInt32LE(t.length, 12); fin.writeUInt32LE(place, 16);
  return Buffer.concat([...corps, t, fin]);
}

// --- Le tableur ------------------------------------------------------------------------------------

test('Excel : un classeur se lit tel quel, dates comprises, et s’importe', () => {
  const f = classeur('<row r="1"><c r="A1" t="s"><v>0</v></c><c r="B1" t="s"><v>1</v></c><c r="D1" t="s"><v>2</v></c></row>'
    + '<row r="2"><c r="A2" t="inlineStr"><is><t>XL-1</t></is></c><c r="B2" t="s"><v>3</v></c><c r="D2" s="1"><v>44267</v></c></row>', ['N° inventaire', 'Type', 'Mise en service', 'Lit &amp; barrières']);
  assert.deepEqual(lireTableau(f), [['N° inventaire', 'Type', '', 'Mise en service'], ['XL-1', 'Lit & barrières', '', '2021-03-12']]);
  assert.equal(reprendre('parc', f).creees, 1);
  const m = Q.equipementParId(Q.parEtiquette('XL-1').id);
  assert.deepEqual([m.type_libelle, m.mise_en_service], ['Lit & barrières', '2021-03-12']);
  assert.throws(() => lireTableau(f.subarray(0, 300)), /illisible/);
  assert.throws(() => lireTableau(Buffer.from('d0cf11e0a1b11ae1', 'hex')), /\.xls/);
});

test('périodicité : en mots, en jours, ou d’après le titre de la colonne', () => {
  const p = (...x) => { const r = R.lirePeriode(...x); return `${r.tousLes} ${r.unite}`; };
  assert.deepEqual(['Annuelle', 'semestrielle', 'Trimestriel', 'mensuel', 'Hebdomadaire', '1 an', 'tous les 2 ans', '26 semaines', '365 jours', '90 jours', '18'].map((x) => p(x)),
    ['12 mois', '6 mois', '3 mois', '1 mois', '1 semaine', '12 mois', '24 mois', '26 semaine', '12 mois', '90 jour', '18 mois']);
  assert.equal(p('2', 'periodicite (ans)'), '24 mois');
  assert.equal(p('180', 'frequence en jours'), '180 jour');
  assert.equal(R.lirePeriode(''), null);
  assert.throws(() => R.lirePeriode('selon usage'), /illisible/);
});

// --- Contrats et pièces ------------------------------------------------------------------------------

test('contrats : créés, complétés, et les appareils couverts rattachés', () => {
  reprendre('parc', csv('Inventaire;Type', 'CT-1;Scanner', 'CT-2;Scanner', 'CT-3;Scanner'));
  const f = csv('N° contrat;Intitulé;Prestataire;Tél;Date de fin;Préavis;Montant annuel;Equipement', 'C-9;Scanners;Société Exemple;0100000000;31/12/2028;3 mois;"12 000,50";CT-1', 'C-9;Scanners;Société Exemple;;;;;CT-2, INCONNU', ';;Société Exemple;;;;;');
  const essai = reprendre('contrats', f, { simuler: true });
  assert.deepEqual([essai.creees, essai.details.couverts, essai.erreurs.map((e) => e.ligne), essai.avis.length], [1, 2, [4], 1]);
  assert.equal(C.listerContrats([BIO]).length, 0, 'une vérification n’écrit rien');
  reprendre('contrats', f);
  const [c] = C.listerContrats([BIO]);
  assert.deepEqual([c.numero, c.fin, c.preavis_jours, c.montant, c.telephone, c.nb], ['C-9', '2028-12-31', 90, 12000.5, '0100000000', 2]);
  // Un second fichier partiel complète sans rien effacer.
  const encore = reprendre('contrats', csv('Numéro;Statut', 'C-9;Résilié'));
  assert.deepEqual([encore.creees, encore.modifiees], [0, 1]);
  assert.deepEqual([C.contratParId(c.id).clos, C.contratParId(c.id).montant], [1, 12000.5]);
  reprendre('contrats', csv('Numéro;Statut', 'C-9;En cours'));
  // Dans l'autre sens : le parc désigne son contrat par son numéro.
  const parc = reprendre('parc', csv('Inventaire;Contrat', 'CT-3;c-9', 'CT-1;C-404'));
  assert.deepEqual([parc.modifiees, parc.avis.length, C.contratParId(c.id).nb], [2, 1, 3]);
});

test('pièces : une quantité relue vaut comptage, l’écart reste dans les mouvements', () => {
  const b = reprendre('pieces', csv('Code article;Désignation;Qté;Stock mini;Magasin;PU', 'BAT-1;Batterie;4,00;2;Étagère 1;38,50', ';Sans référence;1;;;', 'FIL-1;;douze;;;'));
  assert.deepEqual([b.creees, b.erreurs.map((e) => e.ligne)], [1, [3, 4]]);
  const [p] = C.listerPieces([BIO]);
  assert.deepEqual([p.reference, p.quantite, p.seuil, p.prix, p.emplacement], ['BAT-1', 4, 2, 38.5, 'Étagère 1']);
  const suite = reprendre('pieces', csv('Référence;Quantité', 'BAT-1;7'));
  assert.deepEqual([suite.modifiees, suite.details.comptees], [1, 1]);
  assert.deepEqual([C.pieceParId(p.id).quantite, C.pieceParId(p.id).seuil], [7, 2]);
  assert.deepEqual(C.mouvementsDe(p.id).map((v) => [v.quantite, v.motif]), [[3, 'Repris du fichier'], [4, 'Stock de départ']]);
  assert.equal(reprendre('pieces', csv('Référence;Quantité', 'BAT-1;7')).details.comptees, undefined, 'le même compte ne fait pas de mouvement');
});

// --- L'assistant -----------------------------------------------------------------------------------------

test('colonnes : un titre jamais vu se choisit à la main, et se retient', () => {
  const f = csv('Extraction du 12/12/2026', 'Ref interne;Famille d’appareil;Zone', 'AS-1;Moniteur;A012');
  assert.throws(() => reprendre('parc', f, { simuler: true }), /introuvable/);
  const b = reprendre('parc', f, { colonnes: { inventaire: 0, type: 1, lieu: 2 } });
  assert.deepEqual([b.creees, b.erreurs.length], [1, 0]);
  assert.equal(Q.equipementParId(Q.parEtiquette('AS-1').id).lieu_id, lieu);
  assert.deepEqual(R.lireReprise('parc', csv('Zone;Ref interne', 'A012;AS-2'), { equipeId: BIO }).index, { lieu: 0, inventaire: 1 }, 'le fichier suivant se lit tout seul');
  assert.equal(R.lireReprise('parc', csv('Zone;Ref interne', 'A012;AS-2'), { equipeId: equipe['Services techniques'] }).index.inventaire, undefined, 'chaque équipe a ses habitudes');
});

// Selon la machine, la page attend encore ou montre déjà le résultat : on lit celle qui conclut.
const conclure = async (qui, chemin) => {
  for (let i = 0; i < 600; i += 1) {
    const page = await qui.lire(chemin);
    if (!/<title>(Vérification|Import) en cours/.test(page)) return page;
    await new Promise((r) => { setTimeout(r, 50); });
  }
  throw new Error('la vérification ne finit pas');
};

test('assistant : un seul envoi, on vérifie, on corrige, on importe, puis le fichier est effacé', async () => {
  const ines = await client('ines');
  const accueil = await ines.lire('/equipements/importer');
  for (const t of ['Les équipements', "L'historique", 'Les contrats', 'Les pièces détachées']) assert.ok(accueil.includes(t), t);
  for (const q of ['parc', 'historique', 'contrats', 'pieces']) assert.equal((await ines.go(`/equipements/modele-${q}.csv`)).status, 200, q);
  const r = await ines.envoyer('/equipements/importer/pieces', { equipeId: BIO }, csv('Bidule;Nom;Quantité', 'JOINT-1;Joint;5'), 'pièces.csv');
  const chemin = r.headers.get('location');
  assert.match(chemin, /^\/equipements\/importer\/fichier\/\d+$/);
  const page = await conclure(ines, chemin);
  assert.match(page, /Une colonne manque/);
  assert.match(page, /pièces\.csv/);
  assert.match(page, /Bidule \(ex\. JOINT-1\)/);
  const vu = await suivre(ines, await ines.post(chemin, { c_reference: '0', c_libelle: '1', c_quantite: '2', geste: 'verifier' }));
  assert.match(vu, /<b>1 pièce<\/b> à ajouter/);
  assert.equal(C.listerPieces([BIO], { q: 'JOINT' }).length, 0);
  const marc = await client('marc');
  assert.equal((await marc.go(chemin)).status, 404, 'le fichier d’un autre ne se lit pas');
  assert.match(await suivre(ines, await ines.post(chemin, { c_reference: '0', c_libelle: '1', c_quantite: '2', geste: 'importer' })), /1 pièce ajoutée/);
  assert.equal(C.listerPieces([BIO], { q: 'JOINT' })[0].quantite, 5);
  assert.match(await ines.lire(chemin), /1 pièce ajoutée/, 'recharger la page ne réimporte pas : on relit le compte rendu');
  await ines.post(chemin, { c_reference: '0', c_quantite: '2', geste: 'importer' });
  assert.equal(C.listerPieces([BIO], { q: 'JOINT' })[0].quantite, 5);
  assert.equal(ouvrirDb().prepare('SELECT COUNT(*) n FROM reprises').get().n, 0, 'le fichier est effacé');
  const claire = await client('claire');
  assert.equal((await claire.go('/equipements/importer')).status, 403);

  // Un fichier oublié ne reste pas.
  await ines.envoyer('/equipements/importer/pieces', { equipeId: BIO }, csv('Référence', 'X'), 'x.csv');
  ouvrirDb().prepare("UPDATE reprises SET cree_le = datetime('now', '-2 days')").run();
  assert.equal(R.oublierFichiers(), 1);
});

test('exports : ce qui sort des contrats et des pièces revient sans rien changer', async () => {
  const ines = await client('ines');
  for (const [quoi, lister] of [['contrats', () => C.listerContrats([BIO])], ['pieces', () => C.listerPieces([BIO])]]) {
    const avant = lister();
    const f = Buffer.from(await (await ines.go(`/${quoi}/export.csv`)).arrayBuffer());
    const b = reprendre(quoi, f);
    assert.deepEqual([b.creees, b.modifiees, b.erreurs, b.avis], [0, avant.length, [], []], quoi);
    assert.deepEqual(lister(), avant, quoi);
  }
});

// --- Les étiquettes -----------------------------------------------------------------------------------------

test('code QR : toujours le même dessin, contrôlé une fois par un décodeur indépendant', () => {
  const m = matriceQr('https://ryve.exemple.fr/e/BM-01001');
  assert.equal(m.length, 29);
  assert.equal(crypto.createHash('sha256').update(m.map((l) => l.map(Number).join('')).join('\n')).digest('hex').slice(0, 16), 'f58d836fee114f63');
  assert.equal(matriceQr('BM-01001').length, 21);
  assert.throws(() => matriceQr('x'.repeat(2000)));
});

test('planche : bonne place, feuille entamée, réglages refusés quand ils ne tiennent pas', () => {
  const r = T.lireReglage({ format: 'a4-24' });
  const e = { code: 'BM-1', numero: 'BM-1', titre: 'Lit <b>' };
  const html = T.planche([e, e], r, { debut: 24 });
  assert.equal(html.match(/class="feuille"/g).length, 2, 'la dernière case, puis une nouvelle feuille');
  assert.match(html, /left:140mm;top:259\.5mm;width:70mm;height:37mm/);
  assert.match(html, /Lit &lt;b&gt;/);
  assert.match(html, /@page\{size:210mm 297mm/);
  assert.match(T.planche([e], T.lireReglage({ format: 'r-50' })), /@page\{size:50mm 25mm/);
  assert.match(T.planche([e], T.lireReglage({ format: 'a4-24', dx: '-1,5', dy: '2' })), /left:-1\.5mm;top:2\.5mm/);
  assert.throws(() => T.lireReglage({ format: 'libre-a4', l: 100, h: 50, cols: 3, rangs: 2 }), /tiennent pas/);
  assert.throws(() => T.lireReglage({ format: 'libre-r', l: 'abc', h: 50 }), /Largeur/);
  assert.throws(() => T.lireReglage({ format: 'x' }), /Format/);
});

test('étiquettes : celles de la liste, celles qu’on nomme, et jamais celles des autres', async () => {
  const ines = await client('ines');
  assert.match(await ines.lire('/etiquettes/equipements?q=CT-'), /3 équipements/);
  const planche = await (await ines.post('/etiquettes/equipements', { f_q: 'CT-', format: 'a4-21', texte: 'En panne ? Scannez' })).text();
  assert.equal(planche.match(/class="etiquette"/g).length, 3);
  assert.match(planche, /Tél\. 4530, Biomédical/);
  assert.match(planche, /En panne \? Scannez/);
  assert.match(await ines.lire('/etiquettes/equipements'), /value="a4-21" selected/, 'le format est retenu');
  assert.equal((await (await ines.post('/etiquettes/equipements', { numeros: 'CT-1\nCT-2', format: 'r-50', contenu: 'numero' })).text()).match(/class="etiquette"/g).length, 2);
  assert.match(await (await ines.post('/etiquettes/equipements', { numeros: 'CT-1 RIEN', format: 'r-50' })).text(), /Numéros inconnus : RIEN/);
  assert.match(await (await ines.post('/etiquettes/lieux', { numeros: 'a012', format: 'a4-14' })).text(), /porte A012/);
  const marc = await client('marc');
  await marc.lire('/etiquettes/equipements');
  assert.equal((await marc.post('/etiquettes/equipements', { numeros: 'CT-1', format: 'r-50' })).status, 400);
  const claire = await client('claire');
  for (const q of ['equipements', 'lieux', 'materiel']) assert.equal((await claire.go(`/etiquettes/${q}`)).status, 403, q);
  assert.equal((await claire.go('/etiquettes/constructor')).status, 404);
});

// --- Scanner ---------------------------------------------------------------------------------------------------

test('scanner : le technicien arrive sur la fiche, l’agent sur une panne déjà remplie', async () => {
  const id = Q.parEtiquette('CT-1').id;
  Q.deplacer('ines', id, 'A012');
  // Pas encore connecté : le code scanné n'est pas perdu.
  const v = visiteur();
  assert.equal((await v.go('/e/CT-1')).headers.get('location'), '/connexion');
  assert.equal((await v.connecter('ines')).headers.get('location'), '/e/CT-1');
  assert.equal((await v.go('/e/CT-1')).headers.get('location'), `/equipements/${id}`);
  assert.equal((await v.go('/equipements?q=CT-1')).headers.get('location'), `/equipements/${id}`);
  assert.equal((await v.go(`/equipements?q=${encodeURIComponent('https://ryve.exemple.fr/e/CT-1')}`)).headers.get('location'), `/equipements/${id}`, 'une douchette tape l’adresse entière');

  const claire = await client('claire');
  const vers = (await claire.go('/e/CT-1')).headers.get('location');
  assert.match(vers, /^\/intervention\/nouvelle\?genre=panne&domaine=\d+$/);
  const page = await claire.lire(vers);
  assert.match(page, /Scanner <span class="mono">CT-1/);
  assert.match(page, /name="lieu"[^>]*value="[^"]*porte A012/);
  const champs = Object.fromEntries([...page.matchAll(/<input type="hidden" name="(\w+)" value="([^"]*)"/g)].map((x) => [x[1], x[2]]));
  const r = await claire.post('/interventions', { ...champs, description: "L'écran est noir", lieu: 'A012', gene: '1' });
  assert.match(r.headers.get('location'), /envoyee=1/);
  const [i] = I.listerInterventions({ recentes: true, limite: 1 });
  assert.deepEqual([i.materiel_id, i.lieu_id, i.equipe_id], [id, lieu, BIO]);
  assert.doesNotMatch(await claire.lire('/panne'), /CT-1/, 'une demande envoyée oublie l’étiquette');
  assert.equal((await claire.go('/e/INCONNU-9')).status, 404);
});

test('scanner une porte : l’agent y signale, le technicien voit ce qui l’attend', async () => {
  const claire = await client('claire');
  assert.equal((await claire.go(`/l/${lieu}`)).headers.get('location'), '/demande');
  assert.match(await claire.lire('/demande'), /Vous êtes ici/);
  const vers = (await claire.post('/demande', { texte: 'une fuite d’eau au lavabo' })).headers.get('location');
  assert.match(vers, /^\/intervention\/nouvelle/);
  assert.match(await claire.lire(vers), /name="lieu"[^>]*value="[^"]*porte A012/);
  await claire.go('/demande?oublier=1');
  assert.doesNotMatch(await claire.lire('/demande'), /Vous êtes ici/);
  const ines = await client('ines');
  const page = await ines.lire(`/l/${lieu}`);
  assert.match(page, /écran est noir/);
  assert.match(page, /CT-1/);
  assert.equal((await ines.go('/l/9999')).status, 404);
});

test('connexion : on ne revient que dans Ryve', async () => {
  const { cheminSur } = await import('../src/routes/outils.js');
  for (const x of ['//pirate.example/', '/\\pirate.example', 'https://pirate.example/', '/e/<x>', undefined]) assert.equal(cheminSur(x, '/'), '/', String(x));
  const v = visiteur();
  await v.go('/contrats?a=1');
  await v.go('/api/lieux?q=a');
  assert.equal((await v.connecter('ines')).headers.get('location'), '/contrats?a=1', 'un appel de fond ne remplace pas la page');
});

// --- D'autres hôpitaux, d'autres usages ---------------------------------------------------------------------------

test('maintenance seule : ni accès proposés, ni catalogue réclamé', async () => {
  const etapes = A.etatMiseEnRoute().etapes.map((e) => e.cle);
  assert.deepEqual(etapes, ['ufs', 'membres', 'lieux']);
  const claire = await client('claire');
  assert.doesNotMatch(await claire.lire('/besoin'), /Un accès à un logiciel/);
  const cat = A.creerCategorie('test', { libelle: 'Gestion' });
  A.creerApplication('test', { code: 'GAM', libelle: 'Gestion administrative', categorieId: cat });
  assert.match(await claire.lire('/besoin'), /Un accès à un logiciel/);
  assert.ok(A.etatMiseEnRoute().etapes.some((e) => e.cle === 'referents'));
});

test('API : le parc page par page, et les entretiens avant une date', async () => {
  const { jeton } = creerJeton('admin', 'Supervision');
  const lire = async (chemin) => { const r = await fetch(`${BASE}/api/v1${chemin}`, { headers: { authorization: `Bearer ${jeton}` } }); return { status: r.status, ...(await r.json()) }; };
  const vus = [];
  let apres = 0;
  do {
    const p = await lire(`/equipements?equipe=biomedical&limite=2&apres=${apres}`);
    vus.push(...p.equipements.map((e) => e.inventaire));
    apres = p.suivant;
  } while (apres);
  assert.equal(vus.length, Q.compterEquipements({ equipes: [BIO] }));
  assert.equal(new Set(vus).size, vus.length);
  assert.equal((await lire('/equipements?equipe=Inconnue')).status, 400);
  V.creerPlan('ines', { typeId: Q.equipementParId(Q.parEtiquette('CT-1').id).type_id, libelle: 'Contrôle', tousLes: 12, unite: 'mois', premiere: '2020-01-01' });
  const e = await lire('/entretiens?avant=2020-01-02');
  assert.deepEqual([e.total, e.entretiens.every((x) => x.prevu_le === '2020-01-01')], [3, true]);
  assert.equal((await lire('/entretiens?avant=demain')).status, 400);
});
