// Lecture et écriture CSV partagées par les imports et les exports ; une cellule qui commence par un signe de calcul est neutralisée.

const DEBUT_DE_FORMULE = /^[=+\-@\t\r]/;

export function champCsv(valeur) {
  let s = String(valeur ?? '');
  if (DEBUT_DE_FORMULE.test(s)) s = `'${s}`;
  return /[";\n\r\t]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
}

export const ligneCsv = (cellules) => cellules.map(champCsv).join(';');

// BOM et CRLF : Excel ouvre alors le fichier sans étape d'import.
export const fichierCsv = (lignes) => `\ufeff${lignes.map(ligneCsv).join('\r\n')}\r\n`;

// --- Lecture ---

// UTF-8 strict, sinon Windows-1252 : les exports de logiciels Windows sont souvent en ANSI.
export function decoder(tampon) {
  let octets = Buffer.from(tampon);
  if (octets[0] === 0xef && octets[1] === 0xbb && octets[2] === 0xbf) octets = octets.subarray(3);
  try {
    return new TextDecoder('utf-8', { fatal: true }).decode(octets);
  } catch {
    return new TextDecoder('windows-1252').decode(octets);
  }
}

export function separateur(premiereLigne) {
  const compte = (c) => premiereLigne.split(c).length - 1;
  return [';', '\t', ',', '|'].reduce((meilleur, c) => (compte(c) > compte(meilleur) ? c : meilleur), ';');
}

// Lecteur CSV complet : guillemets, guillemets doublés, retours à la ligne dans une cellule.
export function lireCsv(texte) {
  const propre = texte.replace(/\r\n?/g, '\n');
  const sep = separateur(propre.split('\n', 1)[0] ?? '');
  const lignes = [];
  let ligne = [];
  let champ = '';
  let entreGuillemets = false;
  for (let i = 0; i < propre.length; i += 1) {
    const c = propre[i];
    if (entreGuillemets) {
      if (c === '"' && propre[i + 1] === '"') { champ += '"'; i += 1; }
      else if (c === '"') entreGuillemets = false;
      else champ += c;
    } else if (c === '"' && champ === '') entreGuillemets = true;
    else if (c === sep) { ligne.push(champ); champ = ''; }
    else if (c === '\n') { ligne.push(champ); lignes.push(ligne); ligne = []; champ = ''; }
    else champ += c;
  }
  if (champ !== '' || ligne.length) { ligne.push(champ); lignes.push(ligne); }
  return { separateur: sep, lignes: lignes.filter((l) => l.some((v) => v.trim() !== '')) };
}
