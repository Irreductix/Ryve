/**
 * Tests unitaires de la couche de présentation : couleur de l'établissement,
 * accords, ancienneté, et garde-fou du tri du registre.
 */

import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';

import { tmp } from './_env.js';
import { config } from '../src/config.js';
import { couleursEtablissement, luminance, pluriel, depuis, libelleAction, LIB_ACTION, pageConnexion } from '../src/ui.js';
import { TRIS } from '../src/habilitations.js';

test("couleur de l'établissement : nuances dérivées et texte lisible dessus", () => {
  const bleu = couleursEtablissement('#12558f');
  assert.equal(bleu.accent, '#12558f', 'assez foncée, la couleur choisie sert telle quelle aux liens');
  assert.ok(luminance(bleu.signal) > luminance(bleu.accent), 'la nuance posée sur le noir est plus claire');
  assert.ok(luminance(bleu.chant) < luminance(bleu.signal), 'la tranche des touches est plus sombre que leur dessus');

  // Une teinte claire reste vive sur le noir, et fonce pour les liens.
  const clair = couleursEtablissement('#ffd400');
  assert.equal(clair.signal, '#ffd400');
  assert.ok(luminance(clair.accent) < luminance(clair.signal));

  // Valeur absente ou farfelue : on retombe sur la couleur par défaut, sans planter.
  assert.equal(couleursEtablissement('rouge vif').accent, '#12558f');
  assert.equal(couleursEtablissement('#158').accent, couleursEtablissement('#115588').accent);
});

test('accords et ancienneté', () => {
  assert.equal(pluriel(0, 'habilitation'), '0 habilitation');
  assert.equal(pluriel(1, 'habilitation'), '1 habilitation');
  assert.equal(pluriel(7, 'habilitation'), '7 habilitations');
  assert.equal(pluriel(3, 'mois', ''), '3 mois');

  const le10 = new Date('2026-09-10T08:00:00Z');
  assert.equal(depuis('2026-09-10', le10), "aujourd'hui");
  assert.equal(depuis('2026-09-09', le10), 'hier');
  assert.equal(depuis('2026-09-01', le10), 'il y a 9 jours');
  assert.equal(depuis('2026-07-10', le10), 'il y a 2 mois');
  assert.equal(depuis('2024-09-10', le10), 'il y a 2 ans');
  assert.equal(depuis(''), '', 'une date absente ne produit pas de texte');
});

test("le journal se lit en clair, le code technique reste consultable", () => {
  const html = libelleAction('habilitation:valider');
  assert.match(html, /a validé la demande/);
  assert.match(html, /title="habilitation:valider"/);
  // Une action inconnue ne disparaît pas : elle s'affiche telle quelle.
  assert.match(libelleAction('chose:inconnue'), /chose:inconnue/);
  for (const code of Object.keys(LIB_ACTION)) assert.match(code, /^[a-z]+:[a-z]+(-[a-z]+)*$/);
});

test('tri du registre : seules les colonnes connues atteignent le SQL', () => {
  assert.ok(Object.keys(TRIS).includes('agent'));
  for (const expression of Object.values(TRIS)) {
    assert.match(expression, /^[a-z_]+\.[a-z_]+$|^nb_preuves$/, 'aucune expression libre dans la clause ORDER BY');
  }
});

test('marque : le mot Ryve par défaut, le logo de l\'établissement dès qu\'il est déposé', () => {
  const origine = config.publicDir;
  const dossier = fs.mkdtempSync(path.join(tmp, 'public-'));
  try {
    config.publicDir = dossier;
    const sans = pageConnexion({});
    assert.match(sans, /<h1 class="mot"><svg[^>]*aria-hidden="true"[\s\S]*?<span class="sr">Ryve<\/span><\/h1>/);
    fs.writeFileSync(path.join(dossier, 'logo.svg'), '<svg xmlns="http://www.w3.org/2000/svg"/>');
    const avec = pageConnexion({});
    assert.match(avec, /<span class="mk"><img src="\/logo\.svg[^>]*><\/span>\s*<h1>Ryve<\/h1>/);
    assert.doesNotMatch(avec, /class="mot"/);
  } finally {
    config.publicDir = origine;
  }
});
