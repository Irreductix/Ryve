// Lecture d'un tableur : CSV, ou classeur Excel (.xlsx) sans passer par « Enregistrer sous ».

import zlib from 'node:zlib';

import { decoder, lireCsv } from './csv.js';

export const EXTENSIONS_TABLEUR = '.xlsx,.csv,.txt';

const MAX_DEPLIE = 120 * 1024 * 1024;
const MAX_LIGNES = 200000;
const MAX_COLONNES = 400;
const ILLISIBLE = 'Ce classeur Excel est illisible. Enregistrez-le en CSV, puis réessayez.';

// --- L'archive ---------------------------------------------------------------------------------

function ouvrirZip(t) {
  let fin = -1;
  for (let i = t.length - 22; i >= Math.max(0, t.length - 65557); i -= 1) if (t.readUInt32LE(i) === 0x06054b50) { fin = i; break; }
  if (fin < 0) throw new Error(ILLISIBLE);
  const entrees = new Map();
  let p = t.readUInt32LE(fin + 16);
  for (let i = 0; i < t.readUInt16LE(fin + 10); i += 1) {
    if (t.readUInt32LE(p) !== 0x02014b50) throw new Error(ILLISIBLE);
    const nom = t.toString('utf8', p + 46, p + 46 + t.readUInt16LE(p + 28));
    entrees.set(nom.toLowerCase(), { methode: t.readUInt16LE(p + 10), taille: t.readUInt32LE(p + 20), debut: t.readUInt32LE(p + 42) });
    p += 46 + t.readUInt16LE(p + 28) + t.readUInt16LE(p + 30) + t.readUInt16LE(p + 32);
  }
  // Le total déplié est borné : une archive piégée tiendrait en quelques Ko.
  let reste = MAX_DEPLIE;
  return (nom) => {
    const e = entrees.get(nom.toLowerCase().replace(/^\//, ''));
    if (!e) return '';
    const debut = e.debut + 30 + t.readUInt16LE(e.debut + 26) + t.readUInt16LE(e.debut + 28);
    const brut = t.subarray(debut, debut + e.taille);
    if (e.methode !== 0 && e.methode !== 8) throw new Error(ILLISIBLE);
    const contenu = e.methode === 0 ? brut : zlib.inflateRawSync(brut, { maxOutputLength: Math.max(reste, 1) });
    reste -= contenu.length;
    if (reste <= 0) throw new Error('Ce classeur est trop gros. Enregistrez la feuille utile en CSV.');
    // Certains logiciels préfixent chaque balise : <x:row>.
    return contenu.toString('utf8').replace(/<(\/?)[A-Za-z][\w.-]*:(?=[A-Za-z])/g, '<$1');
  };
}

// --- Le XML ------------------------------------------------------------------------------------

const ENTITES = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'" };
const texte = (s) => s.replace(/&(?:#x([0-9a-f]{1,6})|#(\d{1,7})|(\w+));/gi, (tout, hexa, dec, nom) => {
  if (nom) return ENTITES[nom] ?? tout;
  const n = hexa ? parseInt(hexa, 16) : Number(dec);
  return n > 0 && n <= 0x10ffff ? String.fromCodePoint(n) : '';
});
const attribut = (balise, nom) => texte(balise.match(new RegExp(`(?:^|\\s)(?:\\w+:)?${nom}="([^"]*)"`))?.[1] ?? '');
const balises = (xml, nom) => [...xml.matchAll(new RegExp(`<${nom}\\b[^>]*>`, 'g'))].map((m) => m[0]);
// Le texte d'une cellule peut être en morceaux ; la transcription phonétique n'en fait pas partie.
const morceaux = (xml) => [...xml.replace(/<rPh\b[\s\S]*?<\/rPh>/g, '').matchAll(/<t\b[^>]*?(?:\/>|>([\s\S]*?)<\/t>)/g)].map((m) => texte(m[1] ?? '')).join('');

// --- Les nombres : Excel range une date et un code à zéros comme des nombres --------------------

const DATES = new Set([14, 15, 16, 17, 18, 19, 20, 21, 22, 27, 28, 29, 30, 31, 34, 35, 36, 45, 46, 47, 50, 51, 52, 53, 54, 55, 56, 57, 58]);
function lireFormats(styles) {
  const codes = new Map(balises(styles, 'numFmt').map((b) => [Number(attribut(b, 'numFmtId')), attribut(b, 'formatCode')]));
  const cellXfs = styles.match(/<cellXfs\b[\s\S]*?<\/cellXfs>/)?.[0] ?? '';
  return balises(cellXfs, 'xf').map((b) => {
    const id = Number(attribut(b, 'numFmtId'));
    const code = (codes.get(id) ?? '').replace(/"[^"]*"|\[[^\]]*\]|\\./g, '').split(';')[0];
    if (/^0{2,}$/.test(code)) return { zeros: code.length };
    return { date: DATES.has(id) || (codes.has(id) && /[dmyjhs]/i.test(code) && !/general|standard/i.test(code)) };
  });
}
function nombre(v, format, depuis1904) {
  const n = Number(v);
  if (!Number.isFinite(n)) return v;
  if (format?.date && n >= 0 && n < 2958466) {
    const d = new Date(Math.round((n + (depuis1904 ? 1462 : 0) - 25569) * 86400) * 1000).toISOString();
    if (n < 1) return d.slice(11, 16);
    return d.slice(11, 16) === '00:00' ? d.slice(0, 10) : `${d.slice(0, 10)} ${d.slice(11, 16)}`;
  }
  const s = String(Number(n.toPrecision(15)));
  return format?.zeros && Number.isInteger(n) ? s.padStart(format.zeros, '0') : s;
}

const colonneDe = (ref) => [...(ref.match(/^[A-Z]+/)?.[0] ?? '')].reduce((n, c) => n * 26 + c.charCodeAt(0) - 64, 0) - 1;

function lireFeuille(xml, { communs, formats, depuis1904 }) {
  const lignes = [];
  for (const [, contenu] of xml.matchAll(/<row\b[^>]*\/>|<row\b[^>]*>([\s\S]*?)<\/row>/g)) {
    if (!contenu) continue;
    const ligne = [];
    for (const [, vide, tete, dedans] of contenu.matchAll(/<c\b([^>]*?)\/>|<c\b([^>]*)>([\s\S]*?)<\/c>/g)) {
      const balise = vide ?? tete;
      const place = colonneDe(attribut(balise, 'r'));
      const i = place >= 0 ? place : ligne.length;
      if (dedans === undefined || i >= MAX_COLONNES) continue;
      const type = attribut(balise, 't');
      const v = texte(dedans.match(/<v\b[^>]*>([\s\S]*?)<\/v>/)?.[1] ?? '');
      while (ligne.length < i) ligne.push('');
      ligne[i] = type === 's' ? communs[Number(v)] ?? '' : type === 'inlineStr' ? morceaux(dedans) : type === 'b' ? (v === '1' ? 'oui' : 'non')
        : type === 'e' ? '' : type === 'str' || v === '' ? v : type === 'd' ? v.slice(0, 10) : nombre(v, formats[Number(attribut(balise, 's')) || 0], depuis1904);
    }
    if (ligne.some((c) => String(c).trim() !== '')) lignes.push(ligne);
    if (lignes.length > MAX_LIGNES) throw new Error(`Plus de ${MAX_LIGNES} lignes : découpez le fichier.`);
  }
  return lignes;
}

// La première feuille visible qui contient un tableau.
function lireClasseur(tampon) {
  const lire = ouvrirZip(tampon);
  const classeur = lire('xl/workbook.xml');
  if (!classeur) throw new Error(ILLISIBLE);
  const liens = new Map(balises(lire('xl/_rels/workbook.xml.rels'), 'Relationship').map((b) => [attribut(b, 'Id'), attribut(b, 'Target')]));
  const contexte = {
    communs: [...lire('xl/sharedStrings.xml').matchAll(/<si\b[^>]*?(?:\/>|>([\s\S]*?)<\/si>)/g)].map((m) => morceaux(m[1] ?? '')),
    formats: lireFormats(lire('xl/styles.xml')), depuis1904: /<workbookPr\b[^>]*date1904="(1|true)"/.test(classeur),
  };
  let premiere = [];
  for (const b of balises(classeur, 'sheet')) {
    if (/hidden/i.test(attribut(b, 'state'))) continue;
    const cible = liens.get(attribut(b, 'id')) ?? '';
    const lignes = lireFeuille(lire(cible.startsWith('/') ? cible : `xl/${cible}`), contexte);
    if (lignes.length >= 2) return lignes;
    if (!premiere.length) premiere = lignes;
  }
  return premiere;
}

/** @param {Buffer} tampon @returns {string[][]} les lignes non vides, titres compris */
export function lireTableau(tampon) {
  const t = Buffer.from(tampon);
  if (t.length > 4 && t.readUInt32LE(0) === 0x04034b50) {
    try {
      return lireClasseur(t);
    } catch (e) {
      if (e.code === 'ERR_BUFFER_TOO_LARGE') throw new Error('Ce classeur est trop gros. Enregistrez la feuille utile en CSV.', { cause: e });
      if (e.code || e instanceof RangeError) throw new Error(ILLISIBLE, { cause: e });
      throw e;
    }
  }
  if (t.subarray(0, 8).toString('hex') === 'd0cf11e0a1b11ae1') throw new Error('Cet ancien format Excel (.xls) n’est pas lu, ni un classeur protégé par mot de passe. Enregistrez-le en .xlsx ou en CSV.');
  if (t.subarray(0, 4096).includes(0)) throw new Error('Ce fichier n’est pas un tableau : déposez un classeur Excel (.xlsx) ou un CSV.');
  return lireCsv(decoder(t)).lignes;
}
