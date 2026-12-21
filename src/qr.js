// Code QR en SVG (ISO/IEC 18004), octets, correction moyenne, versions 1 à 15 : de quoi loger une adresse sur une étiquette.

const CORRECTION = [10, 16, 26, 18, 24, 16, 18, 22, 22, 26, 30, 22, 22, 24, 24];
const BLOCS = [1, 1, 1, 2, 2, 4, 4, 4, 5, 5, 5, 8, 9, 9, 10];

function modulesUtiles(version) {
  let n = (16 * version + 128) * version + 64;
  if (version >= 2) {
    const a = Math.floor(version / 7) + 2;
    n -= (25 * a - 10) * a - 55;
    if (version >= 7) n -= 36;
  }
  return n;
}
const octetsDe = (version) => Math.floor(modulesUtiles(version) / 8);
const capacite = (version) => octetsDe(version) - CORRECTION[version - 1] * BLOCS[version - 1];

// --- Reed-Solomon sur GF(256), polynôme 0x11d ---
function fois(x, y) {
  let z = 0;
  for (let i = 7; i >= 0; i -= 1) {
    z = (z << 1) ^ ((z >>> 7) * 0x11d);
    z ^= ((y >>> i) & 1) * x;
  }
  return z;
}
function diviseur(degre) {
  const r = Array(degre).fill(0);
  r[degre - 1] = 1;
  let racine = 1;
  for (let i = 0; i < degre; i += 1) {
    for (let j = 0; j < degre; j += 1) {
      r[j] = fois(r[j], racine);
      if (j + 1 < degre) r[j] ^= r[j + 1];
    }
    racine = fois(racine, 2);
  }
  return r;
}
function reste(donnees, div) {
  const r = div.map(() => 0);
  for (const o of donnees) {
    const f = o ^ r.shift();
    r.push(0);
    div.forEach((c, i) => { r[i] ^= fois(c, f); });
  }
  return r;
}

function motsDeCode(octets, version) {
  const bits = [];
  const ajouter = (v, n) => { for (let i = n - 1; i >= 0; i -= 1) bits.push((v >>> i) & 1); };
  ajouter(4, 4);
  ajouter(octets.length, version < 10 ? 8 : 16);
  for (const o of octets) ajouter(o, 8);
  const max = capacite(version) * 8;
  ajouter(0, Math.min(4, max - bits.length));
  ajouter(0, (8 - (bits.length % 8)) % 8);
  for (let p = 0xec; bits.length < max; p ^= 0xec ^ 0x11) ajouter(p, 8);
  const donnees = [];
  for (let i = 0; i < bits.length; i += 8) donnees.push(bits.slice(i, i + 8).reduce((a, b) => (a << 1) | b, 0));

  const nb = BLOCS[version - 1];
  const ecc = CORRECTION[version - 1];
  const total = octetsDe(version);
  const courts = nb - (total % nb);
  const long = Math.floor(total / nb);
  const div = diviseur(ecc);
  const blocs = [];
  for (let i = 0, k = 0; i < nb; i += 1) {
    const dat = donnees.slice(k, k + long - ecc + (i < courts ? 0 : 1));
    k += dat.length;
    blocs.push({ dat, cor: reste(dat, div) });
  }
  const sortie = [];
  for (let i = 0; i <= long - ecc; i += 1) for (const b of blocs) if (i < b.dat.length) sortie.push(b.dat[i]);
  for (let i = 0; i < ecc; i += 1) for (const b of blocs) sortie.push(b.cor[i]);
  return sortie;
}

function positionsAlignement(version, cote) {
  if (version === 1) return [];
  const n = Math.floor(version / 7) + 2;
  const pas = Math.ceil((cote - 13) / (n * 2 - 2)) * 2;
  const r = [6];
  for (let p = cote - 7; r.length < n; p -= pas) r.splice(1, 0, p);
  return r;
}

const MASQUES = [
  (x, y) => (x + y) % 2 === 0, (x, y) => y % 2 === 0, (x) => x % 3 === 0, (x, y) => (x + y) % 3 === 0,
  (x, y) => (Math.floor(x / 3) + Math.floor(y / 2)) % 2 === 0, (x, y) => ((x * y) % 2) + ((x * y) % 3) === 0,
  (x, y) => (((x * y) % 2) + ((x * y) % 3)) % 2 === 0, (x, y) => (((x + y) % 2) + ((x * y) % 3)) % 2 === 0,
];

// Les pénalités de la norme : suites, pavés, faux repères, déséquilibre.
function penalite(m) {
  const n = m.length;
  let p = 0;
  for (const lire of [(a, b) => m[a][b], (a, b) => m[b][a]]) {
    for (let a = 0; a < n; a += 1) {
      let suite = 1;
      let ligne = lire(a, 0) ? '1' : '0';
      for (let b = 1; b < n; b += 1) {
        ligne += lire(a, b) ? '1' : '0';
        if (lire(a, b) === lire(a, b - 1)) suite += 1;
        else { if (suite >= 5) p += suite - 2; suite = 1; }
      }
      if (suite >= 5) p += suite - 2;
      for (const motif of ['10111010000', '00001011101']) for (let i = ligne.indexOf(motif); i >= 0; i = ligne.indexOf(motif, i + 1)) p += 40;
    }
  }
  let noirs = 0;
  for (let y = 0; y < n; y += 1) {
    for (let x = 0; x < n; x += 1) {
      if (m[y][x]) noirs += 1;
      if (x && y && m[y][x] === m[y][x - 1] && m[y][x] === m[y - 1][x] && m[y][x] === m[y - 1][x - 1]) p += 3;
    }
  }
  return p + Math.floor(Math.abs((noirs * 20) / (n * n) - 10)) * 10;
}

export function matriceQr(texte) {
  const octets = Buffer.from(String(texte), 'utf8');
  let version = 1;
  while (version <= 15 && 4 + (version < 10 ? 8 : 16) + octets.length * 8 > capacite(version) * 8) version += 1;
  if (version > 15) throw new Error('Texte trop long pour un code QR.');
  const cote = version * 4 + 17;
  const base = Array.from({ length: cote }, () => Array(cote).fill(false));
  const fixe = Array.from({ length: cote }, () => Array(cote).fill(false));
  const poser = (m, x, y, v) => { m[y][x] = Boolean(v); fixe[y][x] = true; };

  for (let i = 0; i < cote; i += 1) { poser(base, 6, i, i % 2 === 0); poser(base, i, 6, i % 2 === 0); }
  for (const [cx, cy] of [[3, 3], [cote - 4, 3], [3, cote - 4]]) {
    for (let dy = -4; dy <= 4; dy += 1) {
      for (let dx = -4; dx <= 4; dx += 1) {
        const d = Math.max(Math.abs(dx), Math.abs(dy));
        const [x, y] = [cx + dx, cy + dy];
        if (x >= 0 && x < cote && y >= 0 && y < cote) poser(base, x, y, d !== 2 && d !== 4);
      }
    }
  }
  const al = positionsAlignement(version, cote);
  al.forEach((ax, i) => al.forEach((ay, j) => {
    if ((i === 0 && j === 0) || (i === 0 && j === al.length - 1) || (i === al.length - 1 && j === 0)) return;
    for (let dy = -2; dy <= 2; dy += 1) for (let dx = -2; dx <= 2; dx += 1) poser(base, ax + dx, ay + dy, Math.max(Math.abs(dx), Math.abs(dy)) !== 1);
  }));

  const ecrireFormat = (m, masque) => {
    let r = masque;
    for (let i = 0; i < 10; i += 1) r = (r << 1) ^ ((r >>> 9) * 0x537);
    const bits = ((masque << 10) | r) ^ 0x5412;
    const bit = (i) => (bits >>> i) & 1;
    for (let i = 0; i <= 5; i += 1) poser(m, 8, i, bit(i));
    poser(m, 8, 7, bit(6)); poser(m, 8, 8, bit(7)); poser(m, 7, 8, bit(8));
    for (let i = 9; i < 15; i += 1) poser(m, 14 - i, 8, bit(i));
    for (let i = 0; i < 8; i += 1) poser(m, cote - 1 - i, 8, bit(i));
    for (let i = 8; i < 15; i += 1) poser(m, 8, cote - 15 + i, bit(i));
    poser(m, 8, cote - 8, true);
  };
  ecrireFormat(base, 0);
  if (version >= 7) {
    let r = version;
    for (let i = 0; i < 12; i += 1) r = (r << 1) ^ ((r >>> 11) * 0x1f25);
    const bits = (version << 12) | r;
    for (let i = 0; i < 18; i += 1) {
      const a = cote - 11 + (i % 3);
      const b = Math.floor(i / 3);
      poser(base, a, b, (bits >>> i) & 1);
      poser(base, b, a, (bits >>> i) & 1);
    }
  }

  const code = motsDeCode(octets, version);
  let i = 0;
  for (let droite = cote - 1; droite >= 1; droite -= 2) {
    if (droite === 6) droite = 5;
    for (let v = 0; v < cote; v += 1) {
      for (let j = 0; j < 2; j += 1) {
        const x = droite - j;
        const y = ((droite + 1) & 2) === 0 ? cote - 1 - v : v;
        if (!fixe[y][x] && i < code.length * 8) { base[y][x] = Boolean((code[i >>> 3] >>> (7 - (i & 7))) & 1); i += 1; }
      }
    }
  }

  const libre = fixe.map((l) => l.map((f) => !f));
  let meilleur = null;
  MASQUES.forEach((masque, k) => {
    const m = base.map((l, y) => l.map((v, x) => (libre[y][x] && masque(x, y) ? !v : v)));
    ecrireFormat(m, k);
    const p = penalite(m);
    if (!meilleur || p < meilleur.p) meilleur = { m, p };
  });
  return meilleur.m;
}

// La marge blanche de quatre modules fait partie du code : sans elle, un téléphone hésite.
export function qrSvg(texte, { marge = 4, titre = '' } = {}) {
  const m = matriceQr(texte);
  const cote = m.length + marge * 2;
  let d = '';
  m.forEach((l, y) => {
    for (let x = 0; x < l.length; x += 1) {
      if (!l[x]) continue;
      let n = 1;
      while (l[x + n]) n += 1;
      d += `M${x + marge} ${y + marge}h${n}v1h-${n}z`;
      x += n;
    }
  });
  const nom = titre ? `role="img" aria-label="${titre.replace(/[&<>"]/g, ' ')}"` : 'aria-hidden="true"';
  return `<svg class="qr" viewBox="0 0 ${cote} ${cote}" shape-rendering="crispEdges" ${nom}><path fill="#fff" d="M0 0h${cote}v${cote}H0z"/><path fill="#000" d="${d}"/></svg>`;
}
