// Équipements : parc, registre, entretiens périodiques, contrats, pièces, reprise d'un tableur, cloisonnement des équipes.

import test from 'node:test';
import assert from 'node:assert/strict';

import { PNG } from './_env.js';

const { initialiserSchema, ouvrirDb } = await import('../src/db.js');
const A = await import('../src/administration.js');
const C = await import('../src/contrats.js');
const E = await import('../src/equipes.js');
const G = await import('../src/registre.js');
const I = await import('../src/interventions.js');
const L = await import('../src/lieux.js');
const M = await import('../src/materiel.js');
const Q = await import('../src/equipements.js');
const V = await import('../src/preventif.js');
const R = await import('../src/reprise.js');
const { auditerCoffre } = await import('../src/preuves.js');
const { purger } = await import('../src/conservation.js');
const { pointEquipe, rappelerEquipes } = await import('../src/rappels.js');
const { creerApp } = await import('../src/serveur.js');

initialiserSchema();
const MDP = 'mot-de-passe-de-test';
for (const [login, nom, role, matricule] of [['admin', 'Admin', 'admin', 'A1'], ['claire', 'Claire Petit', 'utilisateur', 'E1'], ['ines', 'Inès Faure', 'utilisateur', 'T3'],
  ['marc', 'Marc Colin', 'utilisateur', 'T2'], ['luc', 'Luc Bernard', 'controleur', 'C1']]) {
  A.creerUtilisateur('test', { login, nom, role, motDePasse: MDP, matricule, email: `${login}@exemple.fr` });
}
E.ajouterDomainesCourants('admin');
const equipe = Object.fromEntries(E.listerEquipes().map((e) => [e.libelle, e.id]));
const BIO = equipe['Biomédical'];
const TECH = equipe['Services techniques'];
E.enregistrerEquipe('admin', { id: BIO, libelle: 'Biomédical', courriel: 'bio@exemple.fr', membres: 'ines' });
E.enregistrerEquipe('admin', { id: TECH, libelle: 'Services techniques', membres: 'marc' });
ouvrirDb().prepare("INSERT INTO ufs (code, libelle) VALUES ('2401', 'Urgences')").run();
L.creerLieu('admin', { batiment: 'A', etage: '0', porte: 'A012', libelle: 'Salle de soins' });

const jour = G.aujourdhui();
const plus = (n, unite = 'jour') => V.ajouterPeriode(jour, n, unite);
let numero = 0;
const seringue = (reste = {}) => Q.enregistrerEquipement('ines', { inventaire: `PS-${++numero}`, type: 'Pousse-seringue', equipeId: BIO, marque: 'Médiflux', modele: 'PS 50', lieu: 'A012', ...reste });

const serveur = creerApp().listen(0, '127.0.0.1');
await new Promise((r) => serveur.once('listening', r));
const BASE = `http://127.0.0.1:${serveur.address().port}`;
test.after(() => serveur.close());

async function client(login) {
  let cookie = '';
  let jeton = '';
  const go = async (chemin, options = {}) => {
    const r = await fetch(BASE + chemin, { ...options, redirect: 'manual', headers: { ...(options.headers ?? {}), cookie } });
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
  const envoyer = (chemin, champs, fichier = null) => {
    const f = new FormData();
    for (const [k, v] of Object.entries({ ...champs, _csrf: jeton })) for (const x of [].concat(v)) f.append(k, x);
    if (fichier) f.append('piece', new Blob([fichier.tampon]), fichier.nom);
    return go(chemin, { method: 'POST', body: f });
  };
  await lire('/connexion');
  await post('/connexion', { login, motDePasse: MDP });
  await lire('/');
  return { go, lire, post, envoyer };
}

test('périodes : fin de mois, année bissextile, semaines', () => {
  assert.equal(V.ajouterPeriode('2026-01-31', 1, 'mois'), '2026-02-28');
  assert.equal(V.ajouterPeriode('2028-02-29', 1, 'an'), '2029-02-28');
  assert.equal(V.ajouterPeriode('2026-12-20', 6, 'semaine'), '2027-01-31');
  assert.equal(V.ajouterPeriode('2026-03-31', -1, 'mois'), '2026-02-28');
});

test('dates et montants : les formes d’un tableur sont lues, le reste est refusé', () => {
  assert.equal(G.lireDate('03/02/2026 00:00'), '2026-02-03');
  assert.equal(G.lireDate('3/2/26'), '2026-02-03');
  assert.throws(() => G.lireDate('31/02/2026', 'Date'), /illisible/);
  assert.equal(G.lireMontant('1 450,50 €'), 1450.5);
  assert.throws(() => G.lireMontant('cher'), /illisible/);
});

test('parc : le type naît avec l’appareil, reste à l’équipe et n’est pas proposé aux agents', () => {
  assert.equal(M.materielActif(), false);
  const id = seringue({ ufId: 1, criticite: 2, prix: '1 450,00' });
  const m = Q.equipementParId(id);
  assert.deepEqual([m.equipe, m.uf_code, m.prix, m.criticite, /A012/.test(m.lieu)], ['Biomédical', '2401', 1450, 2, true]);
  assert.equal(M.materielActif(), false, 'un pousse-seringue n’ouvre pas le catalogue du matériel');
  assert.equal(M.listerTypes().length, 0);
  assert.throws(() => M.creerDemandeMateriel('claire', { agent: { matricule: 'E1', nom: 'Petit' }, typeId: m.type_id, commentaire: 'x' }), /Choisissez un type/);
  assert.throws(() => M.attribuer('admin', id, { agent: { matricule: 'E1', nom: 'Petit', prenom: 'Claire' } }), /entretenu par une équipe/);
  assert.throws(() => Q.enregistrerEquipement('marc', { inventaire: 'ST-9', type: 'Pousse-seringue', equipeId: TECH }), /entretenu par l'équipe Biomédical/);
  assert.throws(() => seringue({ inventaire: m.inventaire }), /déjà utilisé/);
  assert.throws(() => E.supprimerEquipe('admin', BIO), /Impossible/);
});

test('registre : une ligne ne ment pas sur la date, et un contrôle a un résultat', () => {
  const id = seringue();
  assert.throws(() => G.consigner('ines', id, { nature: 'reparation', faitLe: plus(1), texte: 'Demain' }), /futur/);
  assert.throws(() => G.consigner('ines', id, { nature: 'controle', texte: 'Contrôle' }), /résultat/);
  G.consigner('ines', id, { nature: 'reparation', texte: 'Batterie changée', cout: '38,50', minutes: '20' });
  const [o] = G.operationsDe(id);
  assert.deepEqual([o.intervenant, o.cout, o.minutes, o.fait_le], ['Inès Faure', 38.5, 20, jour]);
  G.changerService('ines', id, { etat: 'reparation', motif: 'Alarme muette' });
  assert.throws(() => G.changerService('ines', id, { etat: 'stock' }), /remettre en service/);
  G.changerService('ines', id, { etat: 'stock', motif: 'Haut-parleur changé' });
  assert.equal(G.operationsDe(id).length, 3, 'l’arrêt et la remise en service sont au registre');
});

test('entretien : prévu pour le type, hérité par les nouveaux, reculé une fois fait', () => {
  const ancien = seringue({ miseEnService: '2015-01-01' });
  const { type_id: typeId } = Q.equipementParId(ancien);
  const plan = V.creerPlan('ines', { libelle: 'Contrôle qualité', typeId, nature: 'controle', tousLes: 12, unite: 'mois', reglementaire: true });
  const date = (id) => V.listerEcheances({ planId: plan, materielId: id })[0]?.prochaine;
  assert.equal(date(ancien), jour, 'repris sans historique : à voir maintenant, sans dix ans de retard');
  const neuf = seringue({ miseEnService: jour });
  assert.equal(date(neuf), plus(12, 'mois'));

  assert.throws(() => V.faireEntretiens('ines', [], {}), /Cochez/);
  assert.throws(() => V.faireEntretiens('ines', [`${plan}-${ancien}`], {}), /résultat/);
  assert.throws(() => V.faireEntretiens('marc', [`${plan}-${ancien}`], { resultat: 'conforme', equipes: [TECH] }), /n’existe plus/);
  const fait = plus(-40);
  const ops = V.faireEntretiens('ines', [`${plan}-${ancien}`, `${plan}-${neuf}`], { faitLe: fait, resultat: 'conforme', intervenant: 'Société Exemple', equipes: [BIO], piece: { tampon: PNG, nom: 'pv.png' } });
  assert.equal(ops.length, 2);
  assert.equal(date(ancien), V.ajouterPeriode(fait, 12, 'mois'));
  const docs = [ancien, neuf].flatMap((id) => G.operationsDe(id).flatMap((o) => o.documents));
  assert.equal(docs.length, 2);
  assert.equal(docs[0].fichier, docs[1].fichier, 'un seul fichier pour deux registres');
  assert.equal(auditerCoffre().total, 1);

  // Un vieux compte rendu saisi après coup ne fait pas reculer la date.
  V.faireEntretiens('ines', [`${plan}-${ancien}`], { faitLe: plus(-400), resultat: 'conforme' });
  assert.equal(date(ancien), V.ajouterPeriode(fait, 12, 'mois'));
  V.modifierPlan('ines', plan, { libelle: 'Contrôle qualité', nature: 'controle', tousLes: 6, unite: 'mois', actif: true });
  assert.equal(date(ancien), V.ajouterPeriode(fait, 6, 'mois'));

  V.faireEntretiens('ines', [`${plan}-${neuf}`], { resultat: 'non_conforme', arreter: true });
  assert.equal(Q.equipementParId(neuf).etat, 'reparation');
  G.changerService('ines', neuf, { etat: 'sorti', motif: 'Irréparable' });
  assert.equal(date(neuf), undefined, 'un appareil réformé ne réclame plus rien');
  assert.ok(G.operationsDe(neuf).length >= 3, 'son registre reste');
});

test('entretien : une première date s’étale sur plusieurs mois', () => {
  const ids = Array.from({ length: 6 }, () => Q.enregistrerEquipement('ines', { inventaire: `TE-${++numero}`, type: 'Tensiomètre', equipeId: BIO }));
  const { type_id: typeId } = Q.equipementParId(ids[0]);
  const plan = V.creerPlan('ines', { libelle: 'Étalonnage', typeId, tousLes: 1, unite: 'an', premiere: plus(10), etalerMois: 6 });
  const dates = V.listerEcheances({ planId: plan }).map((e) => e.prochaine);
  assert.equal(new Set(dates).size, 6);
  assert.equal(dates[0], plus(10));
  assert.ok(dates.at(-1) < plus(10 + 184));
});

test('obligation : un appareil soumis et sans entretien prévu se voit', () => {
  const avant = Q.compterEquipements({ equipes: [BIO], vue: 'oublies' });
  Q.enregistrerEquipement('ines', { inventaire: 'DEF-1', type: 'Défibrillateur', equipeId: BIO, obligation: true });
  assert.equal(Q.compterEquipements({ equipes: [BIO], vue: 'oublies' }), avant + 1);
});

test('demande : l’étiquette ou le numéro de série suffit, et la réponse va au registre', () => {
  const id = seringue({ inventaire: 'BM-77', numeroSerie: 'SN-77' });
  const domaineId = E.listerDomaines().find((d) => d.icone === 'medical').id;
  const demande = (reste) => I.creerIntervention('claire', { genre: 'panne', domaineId, description: 'Sonne sans arrêt', agent: { matricule: 'E1', nom: 'Petit', prenom: 'Claire' }, lieu: 'A012', ...reste });
  const i = demande({ appareil: 'sn-77' });
  assert.equal(i.materiel_id, id);
  I.regler('ines', i.id, { motif: 'Capteur remplacé' });
  const [o] = G.operationsDe(id);
  assert.deepEqual([o.nature, o.texte, o.intervention_id], ['reparation', 'Capteur remplacé', i.id]);
  // Close par l'agent lui-même : personne n'a rien réparé.
  const j = demande({ appareil: 'BM-77' });
  I.regler('claire', j.id, { demandeur: true });
  assert.equal(G.operationsDe(id).length, 1);
  assert.throws(() => I.demanderRemplacement('admin', demande({ appareil: 'BM-77' }).id), /confié aux agents/);
});

test('contrats : préavis, couverture, et une équipe ne couvre pas le parc d’une autre', () => {
  const contrat = (fin, reste = {}) => C.enregistrerContrat('ines', { equipeId: BIO, libelle: 'Tous risques', prestataire: 'Exemple', telephone: '0100', fin, preavisJours: 90, ...reste });
  const etat = (id) => C.etatContrat(C.contratParId(id)).cle;
  assert.equal(etat(contrat(plus(400))), 'ok');
  assert.equal(etat(contrat(plus(120))), 'decider');
  assert.equal(etat(contrat(plus(-1))), 'fini');
  assert.throws(() => contrat(plus(-1), { debut: jour }), /avant de commencer/);
  const c = contrat(plus(400));
  const id = seringue({ inventaire: 'BM-88' });
  Q.enregistrerEquipement('marc', { inventaire: 'GE-1', type: 'Groupe électrogène', equipeId: TECH });
  assert.throws(() => C.couvrir('ines', c, 'BM-88, GE-1'), /GE-1/);
  assert.equal(Q.equipementParId(id).contrat_id, null, 'rien n’est rattaché à moitié');
  C.couvrir('ines', c, 'BM-88\nBM-77');
  assert.equal(C.contratParId(c).nb, 2);
  assert.equal(Q.equipementParId(id).prestataire, 'Exemple');
});

test('pièces : le stock ne passe pas sous zéro et chaque mouvement est gardé', () => {
  const p = C.enregistrerPiece('ines', { equipeId: BIO, reference: 'BAT', libelle: 'Batterie', quantite: '3', seuil: '2' });
  C.sortirPiece('ines', p, { quantite: 2, equipes: [BIO] });
  assert.throws(() => C.sortirPiece('ines', p, { quantite: 2, equipes: [BIO] }), /en reste que 1/);
  assert.throws(() => C.sortirPiece('marc', p, { quantite: 1, equipes: [TECH] }), /votre stock/);
  assert.equal(C.listerPieces([BIO], { manquantes: true }).length, 1);
  C.approvisionner('ines', p, { geste: 'compter', quantite: '5' });
  assert.equal(C.pieceParId(p).quantite, 5);
  assert.deepEqual(C.mouvementsDe(p).map((m) => m.quantite), [4, -2, 3]);
  assert.throws(() => C.enregistrerPiece('ines', { equipeId: BIO, reference: 'bat', libelle: 'Doublon' }), /existe déjà/);
});

const CSV = [
  'N° d\'inventaire;Désignation;Marque;Modèle;N° de série;Local;UF;Date de mise en service;Fin de garantie;Prix;Périodicité;Date du dernier entretien;État;Couleur',
  'X-1;Respirateur;Aéris;R1;S1;A012;2401;12/03/2021;;"12 500,00";12;04/02/2026;En service;bleu',
  'X-2;Respirateur;Aéris;R1;S2;Réserve du sous-sol;9999;2020-05-01;;;12;;Réformé;gris',
  'X-3;;Aéris;R1;S3;;;;;;;;;',
  'X-4;Respirateur;Aéris;R1;S4;;;32/13/2021;;;;;;',
].join('\r\n');

test('reprise : vérifier n’écrit rien, importer écrit, recommencer ne double rien', () => {
  const tampon = Buffer.from(`\ufeff${CSV}`, 'utf8');
  const avant = Q.compterEquipements();
  const essai = R.reprendre('ines', 'parc', tampon, { equipeId: BIO, simuler: true });
  assert.deepEqual([essai.creees, essai.details.types, essai.details.reformes, essai.erreurs.map((e) => e.ligne)], [2, 1, 1, [4, 5]]);
  assert.deepEqual([essai.ignorees, essai.details.lieuxLibres, essai.details.servicesInconnus], [['Couleur'], 1, 1]);
  assert.equal(Q.compterEquipements(), avant, 'une vérification ne laisse aucune trace');
  assert.equal(M.listerTypes({ tous: true }).some((t) => t.libelle === 'Respirateur'), false);

  R.reprendre('ines', 'parc', tampon, { equipeId: BIO });
  const x1 = Q.equipementParId(Q.parEtiquette('X-1').id);
  assert.deepEqual([x1.prix, x1.numero_serie, x1.uf_code, x1.mise_en_service, x1.prochaine], [12500, 'S1', '2401', '2021-03-12', '2027-02-04']);
  assert.equal(Q.equipementParId(Q.parEtiquette('X-2').id).etat, 'sorti');
  const encore = R.reprendre('ines', 'parc', tampon, { equipeId: BIO });
  assert.deepEqual([encore.creees, encore.modifiees, encore.details.types], [0, 2, 0]);
  assert.equal(G.operationsDe(x1.id).length, 1, 'le dernier entretien n’est pas compté deux fois');
  assert.equal(V.listerPlans({ typeId: x1.type_id }).length, 1);
  // Un deuxième fichier partiel ne vide pas ce qu'il ne dit pas.
  R.reprendre('ines', 'parc', Buffer.from('Inventaire;Lieu\nX-1;Bloc 3\n'), { equipeId: BIO });
  const apres = Q.equipementParId(x1.id);
  assert.deepEqual([apres.lieu, apres.modele, apres.prix, apres.prochaine], ['Bloc 3', 'R1', 12500, '2027-02-04']);
  assert.equal(R.reprendre('marc', 'parc', Buffer.from('Inventaire;Type\nX-1;Vol\n'), { equipeId: TECH }).erreurs.length, 1, 'le parc d’une autre équipe ne se prend pas par un fichier');
  assert.throws(() => R.reprendre('ines', 'parc', Buffer.from('A;B\n1;2\n'), { equipeId: BIO }), /inventaire/);
});

test('reprise de l’historique : le registre repart avec son passé, une seule fois', () => {
  const f = Buffer.from('Inventaire;Date;Type;Technicien;Description;Résultat;Coût\nX-1;04/02/2025;Curatif;Société A;Carte changée;;120,00\nX-1;05/02/2025;Contrôle qualité;Société A;Contrôle annuel;Non conforme;\nINCONNU;05/02/2025;;;x;;\n');
  const b = R.reprendre('ines', 'historique', f, { equipeId: BIO });
  assert.deepEqual([b.creees, b.erreurs.length], [2, 1]);
  assert.deepEqual([R.reprendre('ines', 'historique', f, { equipeId: BIO }).creees, R.reprendre('ines', 'historique', f, { equipeId: BIO }).details.deja], [0, 2]);
  const ops = G.operationsDe(Q.parEtiquette('X-1').id);
  assert.deepEqual(ops.filter((o) => o.fait_le.startsWith('2025')).map((o) => [o.nature, o.resultat, o.intervenant]), [['controle', 'non_conforme', 'Société A'], ['reparation', null, 'Société A']]);
});

test('écrans : le biomédical travaille chez lui, les autres équipes et les agents n’y entrent pas', async () => {
  const id = Q.parEtiquette('BM-88').id;
  const ines = await client('ines');
  const fiche = await ines.lire(`/equipements/${id}`);
  assert.match(fiche, /Sous contrat : Exemple/);
  assert.match(fiche, /Écrire au registre/);
  for (const chemin of ['/equipements', '/entretiens', '/entretiens/prevus', '/contrats', '/pieces', '/equipements/importer', '/equipements/nouveau']) assert.equal((await ines.go(chemin)).status, 200, chemin);

  const r = await ines.envoyer(`/equipements/${id}/consigner`, { nature: 'reparation', texte: 'Molette changée', faitLe: jour, intervenant: 'Inès', resultat: '', saisi_par: 'autre', interventionId: '1' }, { tampon: PNG, nom: 'photo.png' });
  assert.equal(r.status, 302);
  const [o] = G.operationsDe(id);
  assert.deepEqual([o.texte, o.saisi_par, o.intervention_id, o.documents.length], ['Molette changée', 'ines', null, 1]);
  const doc = `/equipements/documents/${o.documents[0].id}`;
  assert.equal((await ines.go(doc)).status, 200);

  const marc = await client('marc');
  assert.equal((await marc.go(`/equipements/${id}`)).status, 404);
  assert.equal((await marc.go(doc)).status, 404);
  assert.equal((await marc.post(`/equipements/${id}/etat`, { etat: 'sorti', motif: 'x' })).status, 404);
  assert.equal((await marc.post('/equipements', { inventaire: 'VOL', type: 'Lit', equipeId: BIO })).status, 400);
  assert.doesNotMatch(await marc.lire('/equipements'), /Médiflux/);

  const claire = await client('claire');
  assert.equal((await claire.go('/equipements')).status, 403);
  assert.equal((await claire.go(`/equipements/${id}`)).status, 403);
  assert.deepEqual(Object.keys(await (await claire.go('/api/appareil?n=BM-88')).json()), ['nom', 'lieu'], 'l’agent voit le nom et l’endroit, rien d’autre');
  assert.deepEqual(await (await claire.go('/api/appareil?n=RIEN')).json(), {});

  const luc = await client('luc');
  const lecture = await luc.lire(`/equipements/${id}`);
  assert.match(lecture, /Molette changée/);
  assert.doesNotMatch(lecture, /Écrire au registre/);
  assert.equal((await luc.post(`/equipements/${id}/etat`, { etat: 'sorti', motif: 'x' })).status, 403);
});

test('écrans : un appareil non conforme resté en service alerte sur sa fiche', async () => {
  const id = seringue();
  const ines = await client('ines');
  const alerte = async () => /toujours en service/.test(await ines.lire(`/equipements/${id}`));
  G.consigner('ines', id, { nature: 'controle', texte: 'Débit hors tolérance', resultat: 'non_conforme' });
  assert.equal(await alerte(), true);
  G.consigner('ines', id, { nature: 'reparation', texte: 'Joint changé' });
  assert.equal(await alerte(), true, 'une réparation sans contrôle ne suffit pas');
  G.consigner('ines', id, { nature: 'controle', texte: 'Débit vérifié', resultat: 'conforme' });
  assert.equal(await alerte(), false);
});

test('écrans : une tournée cochée d’un coup, un jeton absent est refusé', async () => {
  const ines = await client('ines');
  const ids = V.listerEcheances({ equipes: [BIO], q: 'TE-' }).slice(0, 3).map((e) => `${e.plan_id}-${e.id}`);
  await ines.lire('/entretiens?vue=tout');
  const r = await ines.envoyer('/entretiens/faits', { vue: 'tout', fait: ids, faitLe: jour, intervenant: 'Inès' }, { tampon: PNG, nom: 'tournee.png' });
  assert.equal(r.headers.get('location'), '/entretiens?vue=tout&faits=3');
  const f = new FormData();
  f.append('fait', ids[0]);
  assert.equal((await ines.go('/entretiens/faits', { method: 'POST', body: f })).status, 403);
});

test('demande : le technicien rattache un équipement de son équipe et y décompte une pièce', async () => {
  const domaineId = E.listerDomaines().find((d) => d.icone === 'eclair').id;
  const i = I.creerIntervention('claire', { genre: 'panne', domaineId, description: 'Coupures', agent: { matricule: 'E1', nom: 'Petit', prenom: 'Claire' }, lieu: 'A012' });
  const piece = C.enregistrerPiece('marc', { equipeId: TECH, reference: 'FUS', libelle: 'Fusible', quantite: '2' });
  const marc = await client('marc');
  assert.match(await marc.lire(`/interventions/${i.id}`), /Rattacher à un équipement/);
  assert.equal((await marc.post(`/interventions/${i.id}/materiel`, { inventaire: 'BM-88' })).status, 400, 'le parc d’une autre équipe');
  assert.equal((await marc.post(`/interventions/${i.id}/materiel`, { inventaire: 'GE-1' })).status, 302);
  assert.equal((await marc.post(`/interventions/${i.id}/piece`, { piece, quantite: 1 })).status, 302);
  assert.equal(C.pieceParId(piece).quantite, 1);
  assert.equal(C.piecesUtilisees({ materielId: Q.parEtiquette('GE-1').id }).length, 1);
  assert.match(await marc.lire(`/interventions/${i.id}`), /Sa fiche et son registre/);
});

test('un type peut être confié aux agents et entretenu par une équipe', () => {
  const typeId = M.creerType('admin', { libelle: 'Imprimante' });
  const id = M.creerMateriel('admin', { inventaire: 'IM-1', typeId, modele: 'L4002' });
  assert.equal(Q.equipementParId(id), null);
  M.reglerType('admin', typeId, { equipeId: equipe.Informatique, attribuable: true });
  assert.equal(Q.equipementParId(id).equipe, 'Informatique');
  assert.equal(M.listerMateriels({ q: 'IM-1' }).length, 1);
  assert.throws(() => G.changerService('admin', id, { etat: 'reparation', motif: 'x' }), /confié à des agents/);
  M.attribuer('admin', id, { ufId: 1 });
  assert.equal(Q.equipementParId(id).uf_code, '2401');
  assert.throws(() => M.reglerType('admin', typeId, { equipeId: equipe.Informatique, attribuable: false }), /encore confiés/);
  assert.throws(() => M.reglerType('admin', typeId, { equipeId: null, attribuable: false }), /au moins l'un/);
});

test('point de la semaine : ce qui presse, une fois par semaine', async () => {
  const { type_id: typeId } = Q.equipementParId(Q.parEtiquette('DEF-1').id);
  V.creerPlan('ines', { libelle: 'Test mensuel', typeId, tousLes: 1, unite: 'mois', premiere: plus(-5) });
  const p = pointEquipe(BIO);
  assert.ok(p.retards >= 1 && p.contrats >= 2);
  assert.match(p.texte, /DEF-1, Défibrillateur : Test mensuel/);
  assert.equal(await rappelerEquipes('2026-12-21'), 1);
  assert.equal(await rappelerEquipes('2026-12-27'), 0);
  assert.equal(await rappelerEquipes('2026-12-28'), 1);
});

test('conservation : le registre reste ; cinq ans après la réforme, seuls les noms s’effacent', () => {
  const id = seringue();
  G.consigner('ines', id, { nature: 'reparation', texte: 'Écran changé' });
  G.changerService('ines', id, { etat: 'sorti', motif: 'Remplacé' });
  const dater = (d) => ouvrirDb().prepare('UPDATE materiels SET sorti_le = ? WHERE id = ?').run(d, id);
  dater(plus(-4, 'an'));
  purger('admin', { annees: 1 });
  assert.equal(G.operationsDe(id).at(-1).intervenant, 'Inès Faure', 'jamais avant cinq ans, même si le réglage dit moins');
  dater(plus(-6, 'an'));
  purger('admin', { annees: 1 });
  const o = G.operationsDe(id).at(-1);
  assert.deepEqual([o.intervenant, o.saisi_par, o.texte], ['Anonymisé', '', 'Écran changé']);
});
