// Étiquettes à coller sur les appareils et les portes : planches A4 du commerce, rouleaux d'imprimante, ou mesures libres.

import { config } from './config.js';
import { matriceQr, qrSvg } from './qr.js';

const A4 = { l: 210, h: 297 };
export const MAX_ETIQUETTES = 1000;

// Mesures en millimètres. Les marges se déduisent : une planche du commerce est centrée sur sa feuille.
export const FORMATS = [
  { cle: 'a4-24', libelle: '24 par feuille, 70 x 37 mm', l: 70, h: 37, cols: 3, rangs: 8, gx: 0, gy: 0 },
  { cle: 'a4-21', libelle: '21 par feuille, 63,5 x 38,1 mm', l: 63.5, h: 38.1, cols: 3, rangs: 7, gx: 2.5, gy: 0 },
  { cle: 'a4-14', libelle: '14 par feuille, 99,1 x 38,1 mm', l: 99.1, h: 38.1, cols: 2, rangs: 7, gx: 2.5, gy: 0 },
  { cle: 'a4-40', libelle: '40 par feuille, 48,5 x 25,4 mm', l: 48.5, h: 25.4, cols: 4, rangs: 10, gx: 0, gy: 0 },
  { cle: 'a4-65', libelle: '65 par feuille, 38,1 x 21,2 mm', l: 38.1, h: 21.2, cols: 5, rangs: 13, gx: 2.5, gy: 0 },
  { cle: 'r-50', libelle: 'Rouleau, 50 x 25 mm', l: 50, h: 25 },
  { cle: 'r-57', libelle: 'Rouleau, 57 x 32 mm', l: 57, h: 32 },
  { cle: 'r-62', libelle: 'Rouleau, 62 x 29 mm', l: 62, h: 29 },
  { cle: 'r-89', libelle: 'Rouleau, 89 x 28 mm', l: 89, h: 28 },
];
export const LIBRES = { 'libre-a4': 'Autre planche A4, à mesurer', 'libre-r': 'Autre rouleau, à mesurer' };

const mesure = (v, nom, min, max) => {
  const n = Number(String(v ?? '').replace(',', '.').trim() || NaN);
  if (!Number.isFinite(n) || n < min || n > max) throw new Error(`${nom} : une mesure entre ${min} et ${max} mm.`);
  return n;
};
const combien = (v, nom, max) => {
  const n = Number(v);
  if (!Number.isInteger(n) || n < 1 || n > max) throw new Error(`${nom} : un nombre entre 1 et ${max}.`);
  return n;
};

/** Ce que l'écran a envoyé devient un réglage sûr, à garder pour la prochaine fois. @param {any} s */
export function lireReglage(s = {}) {
  const cle = String(s.format ?? FORMATS[0].cle);
  const connu = FORMATS.find((f) => f.cle === cle);
  if (!connu && !Object.hasOwn(LIBRES, cle)) throw new Error('Format inconnu.');
  const planche = connu ? Boolean(connu.cols) : cle === 'libre-a4';
  const f = connu ?? {
    l: mesure(s.l, "Largeur d'une étiquette", 15, 210), h: mesure(s.h, "Hauteur d'une étiquette", 10, 297),
    ...(planche ? { cols: combien(s.cols, 'Étiquettes par ligne', 12), rangs: combien(s.rangs, 'Lignes par feuille', 40), gx: mesure(s.gx || 0, 'Écart entre colonnes', 0, 50), gy: mesure(s.gy || 0, 'Écart entre lignes', 0, 50) } : {}),
  };
  if (planche && (f.cols * f.l + (f.cols - 1) * f.gx > A4.l + 0.5 || f.rangs * f.h + (f.rangs - 1) * f.gy > A4.h + 0.5)) throw new Error('Ces étiquettes ne tiennent pas sur une feuille A4.');
  const texte = String(s.texte ?? 'Un problème ? Scannez').replace(/\s+/g, ' ').trim().slice(0, 40);
  return { format: cle, l: f.l, h: f.h, cols: f.cols ?? 1, rangs: f.rangs ?? 1, gx: f.gx ?? 0, gy: f.gy ?? 0, planche, dx: mesure(s.dx || 0, 'Décalage à droite', -20, 20), dy: mesure(s.dy || 0, 'Décalage vers le bas', -20, 20),
    contenu: s.contenu === 'numero' ? 'numero' : 'adresse', texte };
}

export const adresseDe = (chemin) => `${config.urlPublique}${chemin}`;
// Un téléphone ne trouvera pas « localhost » : mieux vaut le dire avant d'avoir collé trois cents étiquettes.
export const adresseDouteuse = () => !config.urlPublique || /\/\/(localhost|127\.|\[::1\])/i.test(config.urlPublique);

const echapper = (s) => String(s ?? '').replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]);
const mm = (n) => `${Math.round(n * 100) / 100}mm`;

// La place du code et la marge intérieure : à côté du texte, ou au-dessus sur une étiquette en hauteur.
function gabarit(r) {
  const pad = Math.min(2.5, r.h * 0.09);
  const debout = r.h > r.l * 1.15;
  return { pad, debout, cote: debout ? Math.min(r.l - 2 * pad, r.h * 0.62) : Math.min(r.h - 2 * pad, r.l * 0.42) };
}

/** @param {{ code: string, numero: string, titre: string, detail?: string }} e @param {any} r */
function dessiner(e, r) {
  const { pad, debout, cote } = gabarit(r);
  const large = (debout ? r.l : r.l - cote - pad) - 2 * pad;
  // Le numéro se lit de loin et ne se coupe pas : sa taille suit la place. Un caractère fait 0,62 fois sa hauteur.
  const haut = debout ? (r.h - cote - 3 * pad) : r.h - 2 * pad;
  const corps = Math.max(1.6, Math.min(large / (Math.max(e.numero.length, 4) * 0.62), haut * 0.3, 7));
  // Le téléphone et la phrase tiennent sur une ligne entière : le texte rapetisse, et la phrase cède sa place en dernier recours.
  const phrase = r.contenu === 'adresse' ? r.texte : '';
  const tient = (t) => large / (Math.max(t.length, 1) * 0.52);
  const dite = phrase && tient(phrase) >= 1.5 ? phrase : '';
  const petit = Math.max(1.5, Math.min(haut * 0.125, 3.1, corps, tient(e.detail ?? ''), tient(dite)));
  const lignes = Math.max(1, Math.floor((haut - corps * 1.25) / (petit * 1.25)) - (e.detail ? 1 : 0) - (dite ? 1 : 0));
  return `<div class="dessin${debout ? ' debout' : ''}" style="padding:${mm(pad)};gap:${mm(pad)}"><div style="width:${mm(cote)};height:${mm(cote)};flex:none">${qrSvg(e.code, { marge: 2 })}</div>
    <div class="dit" style="font-size:${mm(petit)};width:${mm(large)}"><b style="font-size:${mm(corps)}">${echapper(e.numero)}</b><span style="-webkit-line-clamp:${Math.min(lignes, 3)}">${echapper(e.titre)}</span>
      ${e.detail ? `<i>${echapper(e.detail)}</i>` : ''}${dite ? `<i>${echapper(dite)}</i>` : ''}</div></div>`;
}

/** Le plus petit carré du code, en millimètres : sous 0,33, un téléphone moyen échoue. @param {string} code @param {any} r */
export const finesse = (code, r) => gabarit(r).cote / (matriceQr(code).length + 4);

/**
 * Le document à imprimer : rien d'autre que les étiquettes, à la taille exacte.
 * @param {{ code: string, numero: string, titre: string, detail?: string }[]} etiquettes @param {any} r
 * @param {{ debut?: number, nonce?: string, retour?: string }} [options]
 */
export function planche(etiquettes, r, { debut = 1, nonce = '', retour = '/' } = {}) {
  const parPage = r.cols * r.rangs;
  const passees = r.planche ? Math.min(Math.max(debut, 1), parPage) - 1 : 0;
  const page = r.planche ? A4 : { l: r.l, h: r.h };
  const mx = r.planche ? (A4.l - r.cols * r.l - (r.cols - 1) * r.gx) / 2 : 0;
  const my = r.planche ? (A4.h - r.rangs * r.h - (r.rangs - 1) * r.gy) / 2 : 0;
  const pages = [];
  etiquettes.forEach((e, k) => {
    const place = (k + passees) % parPage;
    const n = Math.floor((k + passees) / parPage);
    const x = mx + (place % r.cols) * (r.l + r.gx) + r.dx;
    const y = my + Math.floor(place / r.cols) * (r.h + r.gy) + r.dy;
    (pages[n] ??= []).push(`<div class="etiquette" style="left:${mm(x)};top:${mm(y)};width:${mm(r.l)};height:${mm(r.h)}">${dessiner(e, r)}</div>`);
  });
  return `<!doctype html><html lang="fr"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><title>Étiquettes</title><style>
@page{size:${mm(page.l)} ${mm(page.h)};margin:0}
*{box-sizing:border-box}
body{margin:0;background:#e9e5d8;color:#111;font-family:Arial,Helvetica,sans-serif;-webkit-print-color-adjust:exact;print-color-adjust:exact}
.outils{padding:18px 20px;font-size:17px;line-height:1.5;background:#fff}
.outils h1{font-size:22px;margin:0 0 6px}.outils p{margin:0 0 12px;max-width:70ch}
.outils button{font:600 17px Arial,sans-serif;padding:11px 20px;border:2px solid #111;border-radius:8px;background:#111;color:#fff;cursor:pointer;margin-right:14px}
.outils a{color:#111}
.feuille{position:relative;overflow:hidden;background:#fff;width:${mm(page.l)};height:${mm(page.h)};margin:16px auto}
.etiquette{position:absolute;overflow:hidden}
.dessin{display:flex;align-items:center;width:100%;height:100%}
.debout{flex-direction:column;justify-content:center;text-align:center}
.qr{display:block;width:100%;height:100%}
.dit{min-width:0;overflow:hidden;line-height:1.25}
.dit b{display:block;font-family:Consolas,"Liberation Mono",monospace;line-height:1.25;white-space:nowrap}
.dit span{display:-webkit-box;-webkit-box-orient:vertical;overflow:hidden;overflow-wrap:anywhere}
.dit i{display:block;font-style:normal;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
@media screen{.etiquette{outline:1px dashed #b9b29c}}
@media print{.outils{display:none}body{background:#fff}.feuille{margin:0;break-after:page}.feuille:last-child{break-after:auto}}
</style></head><body>
<div class="outils"><h1>${etiquettes.length} étiquette${etiquettes.length >= 2 ? 's' : ''}, ${pages.filter(Boolean).length} ${r.planche ? 'feuille' : 'page'}${pages.length >= 2 ? 's' : ''}</h1>
<p>Dans la fenêtre d'impression, choisissez l'échelle <b>100 %</b> (jamais « ajuster à la page »), aucune marge, et décochez les en-têtes et pieds de page. Essayez d'abord sur une feuille ordinaire, posée derrière une planche, devant une lampe.</p>
<button type="button" id="imprimer">Imprimer</button><a href="${echapper(retour)}">Changer les réglages</a></div>
${pages.filter(Boolean).map((p) => `<div class="feuille">${p.join('')}</div>`).join('\n')}
<script nonce="${nonce}">document.getElementById('imprimer').addEventListener('click',function(){window.print();});</script></body></html>`;
}
