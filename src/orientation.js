// Comprendre une phrase d'agent : panne ou besoin, et de quel domaine. Des mots-clés, rien d'autre, tous modifiables.

import { simplifier } from './lieux.js';

const PANNE = [
  /\bne? [a-z' ]{0,14}?(marche|fonctionne|allume|ouvre|ferme|demarre|repond|imprime|charge|connecte|affiche|chauffe|s eteint|coule|detecte|reconnait)/,
  /\b(marche|fonctionne|allume|ouvre|ferme|demarre|repond|imprime|chauffe|coule|charge) (plus|pas|mal)\b/,
  /\b(n (ai|a|avons|arrive|arrivons|y a)|y a) plus\b/, /\bplus (d|de|acces|aucun)\b/, /\barrive (plus|pas)\b/,
  /\b(panne|hs|casse|cassee|fuite|fuit|goutte|inonde|bouche|bouchee|bloque|bloquee|coince|coincee|erreur|plante|bug|bugue|lent|lente|rame|eteint|eteinte|coupe|coupee|grille|grillee|bruit|odeur|fumee|impossible|probleme|souci|depanner|depannage|reparer|reparation|oublie|expire|verrouille|perdu|perdue|vole|volee|disparu)\b/,
  /\becran (noir|bleu)\b/, /\btrop (froid|chaud)\b/,
];
const BESOIN = [
  /\b(je voudrais|j aimerais|nous voudrions|on voudrait|il (me|nous) faut|il (me|nous) faudrait|besoin d|demande d|serait il possible|peut on avoir)/,
  /\b(installer|installation|ajouter|ajout|commander|fournir|amenager|demenager|demenagement|deplacer|creer|creation|mettre en place|poser|obtenir|deuxieme|supplementaire|nouveau|nouvel|nouvelle)\b/,
];
const ACCES = /\b(acces (a|au|aux|sur|pour)|un acces|droits?|habilitation|profil|ouvrir un compte)\b/;
const DEPART = /\b(s en va|part en retraite|quitte (le|notre) (service|etablissement)|depart d)/;
const PERDU = /\b(perdu|perdue|vole|volee|vol d|disparu)\b/;

const compte = (regles, t) => regles.filter((r) => r.test(t)).length;
const motsDe = (v) => String(v ?? '').split(/[,;\n]/).map(simplifier).filter(Boolean);

// Un mot compte s'il commence un mot de la phrase ; le plus long l'emporte à égalité.
const poids = (mots, t) => mots.reduce((n, m) => (` ${t}`.includes(` ${m}`) ? n + 10 + m.length : n), 0);

/**
 * @param {string} texte
 * @param {{ domaines?: any[], applications?: any[] }} catalogue
 * @returns {{ genre: 'panne' | 'besoin' | null, domaine: any, application: any, vers: 'acces' | 'depart' | 'perte' | null }}
 */
export function orienter(texte, { domaines = [], applications = [] } = {}) {
  const t = simplifier(String(texte ?? '').replace(/[^\p{L}\p{N}'’ -]/gu, ' '));
  if (!t) return { genre: null, domaine: null, application: null, vers: null };
  const pannes = compte(PANNE, t);
  const genre = pannes ? 'panne' : compte(BESOIN, t) ? 'besoin' : null;
  const application = applications.find((a) => [a.code, a.libelle].map(simplifier).some((n) => n.length >= 3 && ` ${t} `.includes(` ${n} `))) ?? null;
  const notes = domaines
    .map((d) => ({ d, n: poids(motsDe(d.mots), t) + (d.logiciel && application ? 12 : 0) }))
    .filter((x) => x.n > 0)
    .sort((a, b) => b.n - a.n);
  const domaine = notes[0]?.d ?? null;
  const vers = DEPART.test(t) ? 'depart'
    : PERDU.test(t) && domaine?.appareil ? 'perte'
      : genre !== 'panne' && ACCES.test(t) ? 'acces' : null;
  return { genre, domaine, application, vers };
}
