// Couche de présentation : style, icônes, gabarit et composants, rendus côté serveur.

import fs from 'node:fs';
import path from 'node:path';

import { config } from './config.js';
import { STYLE } from './style.js';
import { peut, LIBELLES_ROLE } from './roles.js';
import { LIB_STATUT } from './habilitations.js';

export { STYLE };

export const echap = (s) =>
  String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

// Sans l'échappement du `<`, une donnée contenant </script> fermerait la balise.
export const jsonInline = (v) => JSON.stringify(v).replace(/</g, '\\u003c');

const svg = (d) =>
  `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7"
     stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${d}</svg>`;

export const ICONES = {
  cle: svg('<circle cx="8.5" cy="14.5" r="4.5"/><path d="M11.5 11.5 20 3"/><path d="M16.5 6.5l2.5 2.5"/><path d="M14 9l2.5 2.5"/>'),
  boite: svg('<path d="M3 12h5l2 3h4l2-3h5"/><path d="M5 5h14l2 7v5a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-5z"/>'),
  loupe: svg('<circle cx="11" cy="11" r="7"/><path d="M21 21l-4.35-4.35"/>'),
  plus: svg('<path d="M12 5v14M5 12h14"/>'),
  coffre: svg('<path d="M4 14v5a1 1 0 0 0 1 1h14a1 1 0 0 0 1-1v-5"/><path d="M12 3v11"/><path d="M8 10l4 4 4-4"/>'),
  users: svg('<circle cx="9" cy="8" r="3.2"/><path d="M3.6 19c0-3 2.4-5 5.4-5s5.4 2 5.4 5"/><path d="M16.2 5.6a3 3 0 0 1 0 5.8"/><path d="M20.4 19c0-2.2-1.3-3.9-3.2-4.6"/>'),
  routage: svg('<rect x="3" y="5" width="18" height="14" rx="2"/><path d="M3 7.5l9 6 9-6"/>'),
  pack: svg('<path d="M12 3l8.5 4.5v9L12 21l-8.5-4.5v-9z"/><path d="M3.5 7.5 12 12l8.5-4.5"/><path d="M12 12v9"/>'),
  bouclier: svg('<path d="M12 3l7 3v5.5c0 4.3-2.9 8.1-7 9.5-4.1-1.4-7-5.2-7-9.5V6z"/><path d="M9 12l2 2 4-4"/>'),
  uf: svg('<path d="M4 20V9l8-5 8 5v11"/><path d="M4 20h16"/><path d="M9 20v-6h6v6"/>'),
  alerte: svg('<path d="M12 8.5v5"/><circle cx="12" cy="16.8" r=".9" fill="currentColor"/><path d="M10.3 3.9 2.6 17.4A2 2 0 0 0 4.3 20.4h15.4a2 2 0 0 0 1.7-3L13.7 3.9a2 2 0 0 0-3.4 0z"/>'),
  revue: svg('<path d="M9 4.5h6a1 1 0 0 1 1 1v1H8v-1a1 1 0 0 1 1-1z"/><path d="M8 6H6.5A1.5 1.5 0 0 0 5 7.5v12A1.5 1.5 0 0 0 6.5 21h11a1.5 1.5 0 0 0 1.5-1.5v-12A1.5 1.5 0 0 0 17.5 6H16"/><path d="m8.8 13.4 2 2 4.4-4.6"/>'),
  televerser: svg('<path d="M12 16V4"/><path d="M8 8l4-4 4 4"/><path d="M4 16v3a1 1 0 0 0 1 1h14a1 1 0 0 0 1-1v-3"/>'),
  ordinateur: svg('<rect x="4.5" y="4.5" width="15" height="10.5" rx="1.6"/><path d="M2.5 19h19"/>'),
  outil: svg('<path d="M14.5 6.5a4 4 0 0 1 5-3.9L17 5.2l.4 2 2 .4 2.6-2.5a4 4 0 0 1-5.4 4.8L8.4 18a2.1 2.1 0 0 1-3-3l8.2-8.2"/>'),
  fenetre: svg('<rect x="3" y="5" width="18" height="14" rx="1.6"/><path d="M3 9.2h18"/><path d="M6 7.1h.01M8.4 7.1h.01"/>'),
  imprimante: svg('<path d="M7 9V4h10v5"/><path d="M7 17H4.5A1.5 1.5 0 0 1 3 15.5v-5A1.5 1.5 0 0 1 4.5 9h15a1.5 1.5 0 0 1 1.5 1.5v5a1.5 1.5 0 0 1-1.5 1.5H17"/><path d="M7 14h10v6H7z"/>'),
  telephone: svg('<path d="M6.5 3.5h3l1.5 4-2 1.5a12 12 0 0 0 6 6l1.5-2 4 1.5v3a2 2 0 0 1-2.2 2A17 17 0 0 1 4.5 5.7a2 2 0 0 1 2-2.2z"/>'),
  reseau: svg('<path d="M3 9.5a13 13 0 0 1 18 0"/><path d="M6.2 13a8.5 8.5 0 0 1 11.6 0"/><path d="M9.3 16.4a4 4 0 0 1 5.4 0"/><circle cx="12" cy="19.5" r=".9" fill="currentColor"/>'),
  eclair: svg('<path d="M13 3 5 13.5h6L10 21l8.5-11h-6.2z"/>'),
  goutte: svg('<path d="M12 3.5c3.3 4 5.8 6.9 5.8 10.2a5.8 5.8 0 0 1-11.6 0C6.2 10.4 8.7 7.5 12 3.5z"/>'),
  porte: svg('<path d="M6 20.5V4.5A1 1 0 0 1 7 3.5h10a1 1 0 0 1 1 1v16"/><path d="M3.5 20.5h17"/><path d="M14.5 12.2h.01"/>'),
  chaleur: svg('<path d="M14 14.3V5.5a2 2 0 0 0-4 0v8.8a4 4 0 1 0 4 0z"/><path d="M12 9v8"/><path d="M17 6h3M17 9.5h2"/>'),
  medical: svg('<path d="M3 12.5h4l2.2-6 4 11.5 2.6-7.5 1.2 2H21"/>'),
  question: svg('<circle cx="12" cy="12" r="8.5"/><path d="M9.6 9.6a2.5 2.5 0 1 1 3.5 2.6c-.8.4-1.1.9-1.1 1.8"/><circle cx="12" cy="16.7" r=".9" fill="currentColor"/>'),
  lieu: svg('<path d="M12 21c4.2-4.6 6.5-8 6.5-11a6.5 6.5 0 0 0-13 0c0 3 2.3 6.4 6.5 11z"/><circle cx="12" cy="10" r="2.3"/>'),
  sortie: svg('<path d="M14 4h4a1 1 0 0 1 1 1v14a1 1 0 0 1-1 1h-4"/><path d="M10 8l-4 4 4 4"/><path d="M6 12h9"/>'),
};

// --- Couleur de l'établissement ---------------------------------------------------

const HEX = /^#([0-9a-f]{3}|[0-9a-f]{6})$/i;
const composantes = (hex) => {
  const h = hex.length === 4 ? `#${hex[1]}${hex[1]}${hex[2]}${hex[2]}${hex[3]}${hex[3]}` : hex;
  return [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16));
};
// Teinte, saturation, clarté : on ne joue que sur la clarté, la couleur choisie reste reconnaissable.
const enTsl = (hex) => {
  const [r, v, b] = composantes(hex).map((c) => c / 255);
  const haut = Math.max(r, v, b);
  const ecart = haut - Math.min(r, v, b);
  const clarte = haut - ecart / 2;
  if (!ecart) return [0, 0, clarte];
  const teinte = haut === r ? ((v - b) / ecart + 6) % 6 : haut === v ? (b - r) / ecart + 2 : (r - v) / ecart + 4;
  return [teinte * 60, ecart / (1 - Math.abs(2 * clarte - 1)), clarte];
};
const enHex = ([t, s, l]) => {
  const canal = (n) => {
    const k = (n + t / 30) % 12;
    const x = l - s * Math.min(l, 1 - l) * Math.max(-1, Math.min(k - 3, 9 - k, 1));
    return Math.round(255 * x).toString(16).padStart(2, '0');
  };
  return `#${canal(0)}${canal(8)}${canal(4)}`;
};

// Luminance relative au sens WCAG.
export function luminance(hex) {
  const [r, v, b] = composantes(hex).map((c) => {
    const x = c / 255;
    return x <= 0.03928 ? x / 12.92 : ((x + 0.055) / 1.055) ** 2.4;
  });
  return 0.2126 * r + 0.7152 * v + 0.0722 * b;
}

// Rapport de contraste, de 1 à 21.
export const contraste = (a, b) => {
  const [x, y] = [luminance(a), luminance(b)].sort((p, q) => q - p);
  return (x + 0.05) / (y + 0.05);
};

const NOIR = '#0c0d0f';
const SABLE = '#ebe5d3';

// Trois nuances tirées de la seule couleur configurée : vive sur noir, tranche des touches, lisible sur crème.
export function couleursEtablissement(couleur = config.couleurAccent) {
  const [t, s, depart] = enTsl(HEX.test(couleur) ? couleur : '#12558f');
  const regler = (l, pas, suffit) => {
    let clarte = l;
    while (!suffit(enHex([t, s, clarte])) && clarte + pas > 0 && clarte + pas < 1) clarte += pas;
    return clarte;
  };
  const vive = regler(depart, 0.005, (c) => contraste(c, NOIR) >= 6.5);
  const lisible = regler(depart, -0.005, (c) => contraste(c, SABLE) >= 4.6);
  const signal = enHex([t, s, vive]);
  const chant = regler(Math.min(vive, lisible), -0.005, (c) => contraste(c, signal) >= 2);
  return { signal, chant: enHex([t, s, chant]), accent: enHex([t, s, lisible]) };
}

const variablesCouleur = () => {
  const c = couleursEtablissement();
  return `:root{--signal:${c.signal};--signal-chant:${c.chant};--accent:${c.accent}}`;
};

// --- Ressources de marque ---------------------------------------------------------

const trouverAsset = (noms) => {
  for (const n of noms) {
    try {
      if (fs.existsSync(path.join(config.publicDir, n))) return n;
    } catch {
      /* ignore */
    }
  }
  return null;
};
const versionAsset = (nom) => {
  try {
    return nom ? `?v=${Math.floor(fs.statSync(path.join(config.publicDir, nom)).mtimeMs)}` : '';
  } catch {
    return '';
  }
};

// Le mot Ryve, découpé en barres comme les lignes d'un registre, une touche par lettre dans la couleur de l'établissement.
const MOT = '<svg viewBox="8 6 186.76 70" aria-hidden="true"><path fill="currentColor" d="M8 6h38l10 10v4H8zM8 25h48v4L46 39H8zM8 44h14v14H8zM61 20L75.5 20L81.01 34.5L66.51 34.5zM89.38 20L103.88 20L98.37 34.5L83.87 34.5zM68.22 39L96.66 39L89.44 58L75.44 58zM107.88 20L122.38 20L127.89 34.5L113.39 34.5zM115.1 39L143.54 39L136.32 58L122.32 58zM164.76 20L185.76 20L194.76 29L194.76 29.8L155.76 29.8L155.76 29zM155.76 34.1L194.76 34.1L194.76 43.9L155.76 43.9z"/><path fill="var(--signal)" d="M28 44h14l14 14H42zM73.23 62.5L87.73 62.5L82.6 76L68.1 76zM136.26 20L150.76 20L145.25 34.5L130.75 34.5zM155.76 48.2L188.76 48.2L188.76 58L164.76 58L155.76 49z"/></svg>';

const imageMarque = (noms) => {
  const nom = trouverAsset(noms);
  return nom ? `<img src="/${nom}${versionAsset(nom)}" alt="">` : '';
};

// Un logo déposé dans public/ remplace celui de Ryve. `marque.svg` prime en petit : un logo chargé y devient illisible.
export const glyphe = () => imageMarque(['logo.svg', 'logo.png', 'logo.webp', 'marque.svg', 'marque.png']);
export const marqueBarre = () => imageMarque(['marque.svg', 'marque.png', 'logo.svg', 'logo.png', 'logo.webp']);

function liensTete() {
  const favicon = trouverAsset(['favicon.ico', 'favicon.png', 'marque.svg', 'logo.png']);
  const apple = trouverAsset(['apple-touch-icon.png', 'logo.png']);
  let h = `<meta name="theme-color" content="${NOIR}">`;
  if (favicon) {
    const t = favicon.endsWith('.svg') ? ' type="image/svg+xml"' : '';
    h += `<link rel="icon"${t} href="/${favicon}${versionAsset(favicon)}">`;
  }
  if (apple) h += `<link rel="apple-touch-icon" href="/${apple}${versionAsset(apple)}">`;
  return h;
}

// --- Navigation -------------------------------------------------------------------

const SECTIONS = [
  { cle: 'accueil', href: '/', libelle: 'Accueil' },
  {
    cle: 'traiter', href: '/traiter', libelle: 'À traiter', compteur: 'aTraiter',
    visible: (role, c) => peut(role, 'habilitation:suivre') || peut(role, 'materiel:gerer') || Boolean(c.equipes?.length),
  },
  { cle: 'registre', href: '/suivi', libelle: 'Accès', droit: 'habilitation:suivre', compteur: 'aVerifier' },
  { cle: 'interventions', href: '/interventions', libelle: 'Interventions', visible: (role, c) => Boolean(c.equipes?.length) },
  { cle: 'equipements', href: '/equipements', libelle: 'Équipements', compteur: 'entretiens', visible: (role, c, section) => Boolean(c.equipements) || section === 'equipements' },
  {
    cle: 'materiel', href: '/materiel', libelle: 'Matériel', droit: 'materiel:lire',
    visible: (role, c, section) => Boolean(c.materiel) || section === 'materiel',
  },
  { cle: 'miennes', href: '/mes-demandes', libelle: 'Mes demandes' },
  {
    cle: 'approbations', href: '/approbations', libelle: 'Accords à donner', compteur: 'approbations',
    visible: (role, c, section) => (c.approbations ?? 0) > 0 || section === 'approbations',
  },
  { cle: 'depart', href: '/depart', libelle: 'Signaler un départ', droit: 'habilitation:creer', visible: (role) => !peut(role, 'habilitation:suivre') },
  { cle: 'audit', href: '/export', libelle: 'Preuves et audit', droit: 'audit:lire' },
  { cle: 'admin', href: '/admin/applications', libelle: 'Administration', droit: 'admin:gerer' },
];

const SOUS_SECTIONS = {
  registre: [
    { href: '/suivi', libelle: 'Registre', droit: 'habilitation:suivre' },
    { href: '/recherche', libelle: 'Agents', droit: 'habilitation:lire' },
    // Visible pour qui pilote ou contrôle, sinon seulement quand une campagne attend l'utilisateur.
    { href: '/revues', libelle: 'Revue périodique', compteur: 'revue', visible: (role, c) => peut(role, 'audit:lire') || (c.revue ?? 0) > 0 },
    { href: '/departs', libelle: 'Départs détectés', compteur: 'departs', visible: (role, c, chemin) => (c.departs ?? 0) > 0 || chemin.startsWith('/departs') },
    { href: '/depart', libelle: 'Signaler un départ', droit: 'habilitation:creer' },
  ],
  materiel: [
    { href: '/materiel', libelle: 'Parc', droit: 'materiel:lire' },
    { href: '/postes', libelle: 'Postes', visible: (role, c, chemin) => Boolean(c.postes) || chemin.startsWith('/postes') },
  ],
  interventions: [
    { href: '/interventions', libelle: 'Interventions' },
    { href: '/postes', libelle: 'Postes', visible: (role, c, chemin) => !peut(role, 'materiel:lire') && (Boolean(c.postes) || chemin.startsWith('/postes')) },
    { href: '/indicateurs/pannes', libelle: 'Indicateurs', visible: (role) => !peut(role, 'audit:lire') },
  ],
  equipements: [
    { href: '/equipements', libelle: 'Parc entretenu' },
    { href: '/entretiens', libelle: 'Entretiens', compteur: 'entretiens' },
    { href: '/contrats', libelle: 'Contrats' },
    { href: '/pieces', libelle: 'Pièces' },
    { href: '/indicateurs/entretiens', libelle: 'Indicateurs', visible: (role) => !peut(role, 'audit:lire') },
  ],
  audit: [
    { href: '/export', libelle: 'Dossier de preuves', droit: 'export:audit' },
    { href: '/coffre', libelle: 'Intégrité du coffre', droit: 'audit:lire' },
    { href: '/audit', libelle: "Journal d'audit", droit: 'audit:lire' },
    { href: '/indicateurs', libelle: 'Indicateurs', droit: 'audit:lire' },
    { href: '/rapprochements', libelle: 'Rapprochements', droit: 'habilitation:suivre' },
  ],
  admin: [
    { href: '/admin/applications', libelle: 'Applications' },
    { href: '/admin/import', libelle: 'Importer un tableur' },
    { href: '/admin/bibliotheque', libelle: 'Bibliothèque' },
    { href: '/admin/categories', libelle: 'Catégories' },
    { href: '/admin/interventions', libelle: 'Pannes et travaux' },
    { href: '/admin/lieux', libelle: 'Lieux' },
    { href: '/admin/postes', libelle: 'Inventaire des postes' },
    { href: '/admin/materiel', libelle: 'Matériel' },
    { href: '/admin/packs', libelle: 'Packs nouvel arrivant' },
    { href: '/admin/ufs', libelle: 'Unités fonctionnelles' },
    { href: '/admin/sites', libelle: 'Sites' },
    { href: '/admin/utilisateurs', libelle: 'Comptes et référents' },
    { href: '/admin/routage', libelle: 'Notifications' },
    { href: '/admin/api', libelle: 'API' },
    { href: '/admin/configuration', libelle: 'Configuration' },
  ],
};

export function sectionCourante(chemin, vue = '') {
  if (chemin === '/') return 'accueil';
  if (chemin === '/traiter' || chemin.startsWith('/traiter/')) return 'traiter';
  if (chemin === '/materiel' || chemin.startsWith('/materiel/')) return /^\/materiel\/(signaler|demandes)/.test(chemin) ? 'miennes' : 'materiel';
  if (chemin === '/postes' || chemin.startsWith('/postes/')) return 'postes';
  if (chemin === '/interventions' || chemin.startsWith('/interventions/')) return 'interventions';
  if (chemin === '/etiquettes/materiel') return 'materiel';
  if (/^\/(equipements|entretiens|contrats|pieces|etiquettes|l)(\/|$)/.test(chemin)) return 'equipements';
  if (/^\/(demande|panne|besoin|intervention)(\/|$)/.test(chemin)) return 'nouvelle';
  if (chemin.startsWith('/revues')) return 'registre';
  if (chemin.startsWith('/admin')) return 'admin';
  if (['/export', '/coffre', '/audit', '/indicateurs', '/rapprochements'].some((p) => chemin === p || chemin.startsWith(`${p}/`))) return 'audit';
  if (chemin === '/suivi') return vue === 'a-traiter' ? 'traiter' : 'registre';
  if (chemin.startsWith('/habilitations/nouvelle')) return 'nouvelle';
  if (chemin.startsWith('/habilitations') || chemin.startsWith('/packs')) return 'registre';
  if (chemin === '/mes-demandes') return 'miennes';
  if (chemin === '/depart') return 'depart';
  if (chemin.startsWith('/departs')) return 'registre';
  if (chemin.startsWith('/approbations')) return 'approbations';
  if (chemin.startsWith('/recherche')) return 'registre';
  return '';
}

function navigation(role, section, compteurs = {}) {
  return SECTIONS.filter((s) => (!s.droit || peut(role, s.droit)) && (!s.visible || s.visible(role, compteurs, section)))
    .map((s) => {
      const n = s.compteur ? compteurs[s.compteur] : null;
      const badge = n ? `<span class="n">${n}</span>` : '';
      return `<a href="${s.href}"${section === s.cle ? ' class="actif" aria-current="page"' : ''}>${s.libelle}${badge}</a>`;
    })
    .join('');
}

function sousNavigation(role, section, chemin, compteurs = {}) {
  const liens = SOUS_SECTIONS[section];
  if (!liens) return '';
  const visibles = liens
    .filter((l) => (!l.droit || peut(role, l.droit)) && (!l.visible || l.visible(role, compteurs, chemin)));
  if (visibles.length < 2) return '';
  const html = visibles
    .map((l) => `<a href="${l.href}"${chemin === l.href || chemin.startsWith(`${l.href}/`) ? ' class="actif" aria-current="page"' : ''}>${l.libelle}${compteurs[l.compteur] ? `<span class="n">${compteurs[l.compteur]}</span>` : ''}</a>`)
    .join('');
  return `<nav class="sous-nav" aria-label="Dans cette rubrique">${html}</nav>`;
}

// --- Gabarit ----------------------------------------------------------------------

// `opts.large` : pleine largeur. `opts.sous` : ligne de contexte sous le titre. `opts.h1` : titre affiché s'il diffère de l'onglet.
export function page(req, titre, corps, actions = '', opts = {}) {
  const u = req.session?.utilisateur;
  const role = u?.role;
  const trouvee = sectionCourante(req.path, String(req.query?.vue ?? ''));
  // « Signaler un départ » est un onglet pour l'agent, un sous-onglet des accès pour qui les suit.
  const suit = peut(role, 'habilitation:suivre');
  const compteurs = req.compteurs ?? {};
  const rubrique = suit && trouvee === 'depart' ? 'registre' : !suit && trouvee === 'registre' ? 'miennes'
    : req.path.startsWith('/indicateurs/') && !peut(role, 'audit:lire') ? (req.path.startsWith('/indicateurs/entretiens') ? 'equipements' : 'interventions') : trouvee;
  // Une intervention vue par celui qui l'a demandée reste dans « Mes demandes ».
  const section = rubrique === 'postes' ? (peut(role, 'materiel:lire') && compteurs.materiel ? 'materiel' : 'interventions')
    : rubrique === 'interventions' && !compteurs.equipes?.length ? 'miennes' : rubrique;
  const recherche = peut(role, 'habilitation:lire')
    ? `<form class="rech" method="get" action="/recherche" role="search">
         <label class="sr" for="q-global">Rechercher un agent</label>
         <input id="q-global" type="search" name="q" placeholder="Agent, matricule, application" value="${echap(req.query?.q ?? '')}">
         ${ICONES.loupe}
       </form>`
    : '';
  const nouvelle = peut(role, 'habilitation:creer')
    ? `<a class="btn btn-primary" href="${compteurs.interventions ? '/demande' : '/habilitations/nouvelle'}"${section === 'nouvelle' ? ' aria-current="page"' : ''}>${ICONES.plus}Nouvelle demande</a>`
    : '';
  return `<!doctype html><html lang="fr"><head><meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<meta name="color-scheme" content="light">
${liensTete()}
<title>${echap(titre)} · ${echap(config.nom)}</title>
<style>${STYLE}${variablesCouleur()}</style></head>
<body>
<a class="evitement" href="#contenu">Aller au contenu</a>
<header class="haut">
  <div class="r1">
    <a class="logo" href="/">
      ${marqueBarre() ? `<span class="chip">${marqueBarre()}</span><span class="marque-nom">${echap(config.nom)}</span>` : `<span class="mot">${MOT}<span class="sr">${echap(config.nom)}</span></span>`}
      ${config.etablissement ? `<span class="et">${echap(config.etablissement)}</span>` : ''}
    </a>
    ${recherche}
    <div class="droite">
      ${nouvelle}
      <div class="qui"><b>${echap(u?.nom ?? '')}</b><span>${role === 'utilisateur' && compteurs.equipes?.length ? 'Technicien' : LIBELLES_ROLE[role] ?? ''}</span></div>
      ${peut(role, 'habilitation:valider') ? `<a class="aide-lien" href="/absences"${req.path === '/absences' ? ' aria-current="page"' : ''}>Absences</a>` : ''}
      <a class="aide-lien" href="/aide"${req.path === '/aide' ? ' aria-current="page"' : ''}>Aide</a>
      <a class="sortie" href="/deconnexion">Déconnexion</a>
    </div>
  </div>
  <nav class="r2" aria-label="Navigation principale">${navigation(role, section, compteurs)}</nav>
</header>
${sousNavigation(role, section, req.path, compteurs)}
<main id="contenu" class="page${opts.large ? ' large' : ''}${opts.plein ? ' plein' : ''}">
  ${u?.secours ? `<div class="bandeau b-warn">${ICONES.alerte}<span>Connecté avec un compte local de secours : l'annuaire était injoignable.</span></div>` : ''}
  ${opts.plein ? '' : `<div class="page-tete">
    <div><h1>${echap(opts.h1 ?? titre)}</h1>${opts.sous ? `<div class="sous">${opts.sous}</div>` : ''}</div>
    ${actions ? `<div class="a">${actions}</div>` : ''}
  </div>`}
  ${corps}
</main>
<script nonce="${echap(req.nonce ?? '')}">document.addEventListener('submit',function(e){var f=e.target;if(f&&f.dataset&&f.dataset.confirmer&&!window.confirm(f.dataset.confirmer)){e.preventDefault();}});</script>
${scriptInactivite(req)}
</body></html>`;
}

// Un poste de service se partage : la page se ferme seule, prévient une minute avant, et compte les gestes de tous ses onglets.
const scriptInactivite = (req) => {
  const duree = req.session?.utilisateur ? req.session.inactivite : 0;
  return !duree ? '' : `<div id="inactivite" class="bandeau b-warn inactivite" role="alert" hidden></div>
<script nonce="${echap(req.nonce ?? '')}">(function(){var D=${Number(duree)},A=Math.min(60000,D/3),vu=Date.now(),dit=vu,b=document.getElementById('inactivite');
function noter(){vu=Date.now();try{localStorage.setItem('ryve-vu',vu);}catch(e){}if(!b.hidden)b.hidden=true;
if(vu-dit>Math.min(60000,D/4)){dit=vu;fetch('/session',{cache:'no-store'}).then(function(r){if(r.status===401)location.replace('/connexion?fin=inactivite');}).catch(function(){});}}
['pointerdown','keydown','input','scroll'].forEach(function(n){document.addEventListener(n,noter,{passive:true});});
try{localStorage.setItem('ryve-vu',vu);}catch(e){}
setInterval(function(){var d=vu;try{d=Math.max(d,Number(localStorage.getItem('ryve-vu'))||0);}catch(e){}
var reste=D-(Date.now()-d);if(reste<=0)location.replace('/deconnexion?fin=inactivite');
else if(reste>A)b.hidden=true;else if(b.hidden){b.textContent='Toujours là ? Sans un geste, vous serez déconnecté dans une minute.';b.hidden=false;}},Math.min(5000,D/10));})();</script>`;
};

// Avant d'envoyer : au nom de qui ? La session d'un collègue est peut-être restée ouverte.
export const identite = (req) => `<p class="identite">Vous êtes connecté au nom de <b>${echap(req.session.utilisateur.nom)}</b>. <a href="/deconnexion">Ce n'est pas vous ?</a></p>`;

export function pageConnexion(req, { erreur = '', info = '' } = {}) {
  const bandeau = erreur
    ? `<div class="bandeau b-err" role="alert">${ICONES.alerte}<span>${echap(erreur)}</span></div>`
    : info ? `<div class="bandeau" role="status"><span>${echap(info)}</span></div>` : '';
  return `<!doctype html><html lang="fr"><head><meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<meta name="color-scheme" content="light">
${liensTete()}
<title>Connexion · ${echap(config.nom)}</title>
<style>${STYLE}${variablesCouleur()}</style></head>
<body class="connexion"><div class="boite-connexion">
  <div class="tete">${glyphe() ? `<span class="mk">${glyphe()}</span>
    <h1>${echap(config.nom)}</h1>` : `<h1 class="mot">${MOT}<span class="sr">${echap(config.nom)}</span></h1>`}
    <p>${echap(config.etablissement || "Demandes, pannes, matériel et preuves d'audit")}</p></div>
  <div class="panneau">${bandeau}
    <form method="post" action="/connexion">
      <label for="login">Identifiant${config.authMode === 'ldap' ? ' (compte Windows)' : ''}</label>
      <input id="login" name="login" autocomplete="username" autofocus required>
      <label for="mdp">Mot de passe</label>
      <input id="mdp" name="motDePasse" type="password" autocomplete="current-password" required>
      <button class="btn btn-primary" type="submit">Se connecter</button>
    </form>
    <div class="mode">Authentification : <b>${echap(config.authMode === 'ldap' ? 'annuaire (LDAP)' : 'comptes locaux')}</b></div>
  </div>
</div></body></html>`;
}

// --- Petits composants ------------------------------------------------------------

export const pluriel = (n, singulier, terminaison = 's') =>
  `${n} ${singulier}${Math.abs(Number(n)) >= 2 ? terminaison : ''}`;

export function joursDepuis(dateIso, maintenant = new Date()) {
  const d = String(dateIso ?? '').slice(0, 10);
  if (!/^\d{4}-\d{2}-\d{2}$/.test(d)) return 0;
  return Math.floor((Date.parse(`${maintenant.toISOString().slice(0, 10)}T00:00:00Z`) - Date.parse(`${d}T00:00:00Z`)) / 86400000);
}

// Dans une file de traitement, ce qui compte n'est pas la date mais l'attente.
export function depuis(dateIso, maintenant = new Date()) {
  const d = String(dateIso ?? '').slice(0, 10);
  if (!/^\d{4}-\d{2}-\d{2}$/.test(d)) return '';
  const jours = Math.floor((Date.parse(`${maintenant.toISOString().slice(0, 10)}T00:00:00Z`) - Date.parse(`${d}T00:00:00Z`)) / 86400000);
  if (jours <= 0) return "aujourd'hui";
  if (jours === 1) return 'hier';
  if (jours < 31) return `il y a ${pluriel(jours, 'jour')}`;
  if (jours < 365) return `il y a ${pluriel(Math.round(jours / 30), 'mois', '')}`;
  return `il y a ${pluriel(Math.round(jours / 365), 'an')}`;
}

// Une panne se compte en minutes, puis en heures ; les dates de la base sont en temps universel.
export function quand(utc, maintenant = new Date()) {
  const t = Date.parse(`${String(utc ?? '').replace(' ', 'T')}Z`);
  if (!Number.isFinite(t)) return '';
  const minutes = Math.floor((maintenant.getTime() - t) / 60000);
  if (minutes < 1) return "à l'instant";
  if (minutes < 60) return `il y a ${minutes} min`;
  if (minutes < 60 * 12) return `il y a ${Math.floor(minutes / 60)} h`;
  return depuis(utc, maintenant);
}

// Le journal stocke des codes ; un auditeur doit lire une phrase.
export const LIB_ACTION = {
  'habilitation:creer': 'a déposé une demande',
  'habilitation:valider': 'a validé la demande',
  'habilitation:executer': "a ouvert l'accès dans l'application",
  'habilitation:revoquer': "a révoqué l'accès",
  'habilitation:refuser': 'a refusé la demande',
  'habilitation:assigner': 'a confié la demande',
  'habilitation:profil': 'a précisé le profil demandé',
  'habilitation:echeance': 'a modifié la date de fin de l’accès',
  'entretien:echeances': 'a demandé la fermeture des accès temporaires échus',
  'habilitation:desassigner': 'a rendu la demande à la file',
  'retrait:demander': 'a demandé la fermeture de l’accès',
  'retrait:refuser': 'a refusé la fermeture',
  'preuve:ajouter': 'a joint une pièce justificative',
  'preuve:consulter': 'a téléchargé une pièce',
  'export:audit': 'a exporté un dossier de preuves',
  'audit:controler': 'a lancé un contrôle complet de la chaîne',
  'relance:envoyer': 'a relancé les demandes en attente',
  'registre:exporter': 'a exporté le registre',
  'indicateurs:exporter': 'a exporté les indicateurs',
  'rapprochement:deposer': "a déposé l'extraction d'une application",
  'rapprochement:analyser': "a rapproché l'extraction du registre",
  'rapprochement:suite': 'a traité un écart de rapprochement',
  'rapprochement:reprise': "a régularisé d'un coup les comptes non déclarés d'un rapprochement",
  'rapprochement:exporter': 'a exporté un rapprochement',
  'rapprochement:telecharger': "a téléchargé l'extraction d'un rapprochement",
  'revue:ouvrir': 'a ouvert une campagne de revue',
  'revue:maintenir': 'a maintenu l’accès après revue',
  'revue:retirer': 'a retiré l’accès après revue',
  'revue:cloturer': 'a clôturé la campagne de revue',
  'revue:exporter': 'a exporté le rapport de revue',
  'depart:signaler': "a signalé le départ d'un agent",
  'materiel:creer': 'a ajouté un matériel au parc',
  'materiel:remettre': 'a remis le matériel',
  'materiel:reprendre': 'a repris le matériel',
  'materiel:etat': "a changé l'état du matériel",
  'materiel:retour-demander': 'a demandé le retour du matériel',
  'materiel:exporter': 'a exporté la liste du matériel',
  'materiel:type-creer': 'a ajouté un type de matériel',
  'materiel:type-modifier': 'a modifié un type de matériel',
  'materiel:demander': 'a déposé une demande de matériel',
  'materiel:demande-prendre': 'a pris en charge une demande de matériel',
  'materiel:demande-rendre': 'a rendu une demande de matériel à la file',
  'materiel:demande-servir': 'a servi une demande de matériel',
  'materiel:demande-refuser': 'a refusé une demande de matériel',
  'materiel:demande-regler': 'a réglé un problème de matériel',
  'equipement:creer': 'a ajouté un équipement',
  'equipement:modifier': "a modifié la fiche de l'équipement",
  'equipement:deplacer': "a déplacé l'équipement",
  'equipement:etat': "a changé l'état de l'équipement",
  'equipement:consigner': 'a écrit au registre',
  'equipement:joindre': 'a joint une pièce au registre',
  'equipement:exporter': 'a exporté des équipements',
  'entretien:planifier': 'a prévu un entretien périodique',
  'entretien:modifier': 'a modifié un entretien périodique',
  'entretien:dater': "a fixé la date d'un entretien",
  'entretien:retirer': "a retiré un entretien de l'équipement",
  'contrat:enregistrer': 'a enregistré un contrat',
  'contrat:couvrir': 'a rattaché des équipements au contrat',
  'contrat:retirer': 'a retiré un équipement du contrat',
  'piece:enregistrer': 'a enregistré une pièce détachée',
  'piece:approvisionner': 'a mis à jour le stock',
  'piece:sortir': 'a utilisé une pièce',
  'import:equipements': "a importé un parc d'équipements",
  'import:historique': "a importé l'historique des équipements",
  'import:contrats': 'a importé des contrats',
  'import:pieces': 'a importé des pièces détachées',
  'etiquettes:imprimer': 'a préparé des étiquettes',
  'contrats:exporter': 'a exporté les contrats',
  'pieces:exporter': 'a exporté les pièces détachées',
  'intervention:creer': 'a signalé une panne ou un besoin',
  'intervention:confier': 'a pris ou confié la demande',
  'intervention:rendre': 'a rendu la demande à la file',
  'intervention:reclasser': 'a reclassé la demande',
  'intervention:attendre': 'a mis la demande en attente',
  'intervention:reprendre': 'a repris la demande',
  'intervention:repondre': 'a écrit un message',
  'intervention:noter': 'a ajouté une note interne',
  'intervention:regler': 'a réglé la demande',
  'intervention:sans-suite': 'a classé la demande sans suite',
  'intervention:rouvrir': "a rouvert la demande : ce n'était pas réglé",
  'intervention:remplacer': "a demandé le remplacement de l'appareil",
  'intervention:materiel': 'a rattaché un matériel à la demande',
  'intervention:exporter': 'a exporté les interventions',
  'equipe:enregistrer': 'a enregistré une équipe',
  'equipe:supprimer': 'a supprimé une équipe',
  'domaine:enregistrer': 'a enregistré un domaine de panne ou de travaux',
  'lieu:creer': 'a ajouté un lieu',
  'lieu:rattacher': 'a rattaché un lieu écrit à la main',
  'lieu:modifier': "a modifié le repère d'un lieu",
  'lieu:retirer': 'a retiré ou remis un lieu',
  'import:lieux': 'a importé des lieux',
  'poste:situer': "a indiqué où se trouve un poste",
  'poste:supprimer': "a retiré un poste de l'inventaire",
  'pack:appliquer': 'a appliqué un pack nouvel arrivant',
  'pack:creer': 'a créé un pack',
  'pack:modifier': 'a modifié un pack',
  'pack:supprimer': 'a supprimé un pack',
  'pack:element-ajouter': 'a ajouté un accès à un pack',
  'pack:element-retirer': "a retiré un accès d'un pack",
  'application:creer': 'a ajouté une application',
  'application:modifier': 'a modifié une application',
  'application:supprimer': 'a supprimé une application',
  'categorie:creer': 'a créé une catégorie',
  'categorie:supprimer': 'a supprimé une catégorie',
  'uf:creer': 'a créé une unité fonctionnelle',
  'uf:supprimer': 'a supprimé une unité fonctionnelle',
  'site:creer': 'a créé un site',
  'site:supprimer': 'a supprimé un site',
  'utilisateur:creer': 'a créé un compte',
  'utilisateur:modifier': 'a modifié un compte',
  'utilisateur:supprimer': 'a supprimé un compte',
  'referent:perimetre': "a modifié le périmètre d'un référent",
  'parametre:maj': 'a modifié un paramètre',
  'sauvegarde:creee': 'a créé une sauvegarde',
  'import:applications': 'a importé des applications',
  'depart:detecter': 'a recherché les départs non signalés',
  'depart:confirmer': 'a confirmé un départ détecté',
  'depart:ecarter': 'a écarté un départ détecté',
  'accord:donner': 'a donné son accord de cadre',
  'accord:refuser': 'a refusé son accord de cadre',
  'accord:hors-outil': "a enregistré l'accord du cadre obtenu hors de l'outil",
  'uf:responsables': "a désigné les responsables d'une UF",
  'suppleance:creer': 'a organisé une suppléance',
  'suppleance:supprimer': 'a annulé une suppléance',
  'api:jeton-creer': "a créé un jeton d'API",
  'api:jeton-revoquer': "a révoqué un jeton d'API",
  'conservation:purger': 'a appliqué les durées de conservation',
  'application:accord-cadre': "a changé l'exigence d'accord du cadre",
  'import:ufs': 'a importé des unités fonctionnelles',
  'auth:succes': "s'est connecté",
  'auth:echec': 'a échoué à se connecter',
  'auth:bloque': 'a été bloqué après plusieurs échecs',
  'auth:sans-role': "s'est authentifié sans rôle attribué",
  'auth:annuaire-injoignable': "n'a pas pu être vérifié, annuaire injoignable",
  'auth:deconnexion': "s'est déconnecté",
};

export const libelleAction = (action) =>
  `<span title="${echap(action)}">${echap(LIB_ACTION[action] ?? action)}</span>`;

export const tag = (statut) => `<span class="tag t-${echap(statut)}">${echap(LIB_STATUT[statut] ?? statut)}</span>`;

// 2026-09-25 devient 25/09/2026 : la forme que tout le monde lit sans effort.
export const dateFr = (iso) => {
  const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(String(iso ?? ''));
  return m ? `${m[3]}/${m[2]}/${m[1]}` : '';
};

// Où en est la demande, dit comme on le dirait au guichet.
export function etapeLisible(h, { motifRefus = '', nomDe = (l) => l } = {}) {
  const app = h.app_libelle ?? "l'application";
  if (h.statut === 'demandee') {
    return h.assigne_a ? `En cours d'examen par ${nomDe(h.assigne_a)}` : `En attente de validation par le référent ${app}`;
  }
  if (h.statut === 'validee') return `Validée, en attente d'ouverture dans ${app}`;
  if (h.statut === 'executee') return h.retrait_demande_le ? 'Accès ouvert, fermeture demandée' : 'Accès ouvert';
  if (h.statut === 'revoquee') return 'Accès fermé';
  if (h.statut === 'refusee') return motifRefus ? `Refusée : ${motifRefus}` : 'Refusée';
  return LIB_STATUT[h.statut] ?? h.statut;
}
export const tagRole = (role) => `<span class="tag r-${echap(role)}">${echap(LIBELLES_ROLE[role] ?? role)}</span>`;
// Faute de logo, un monogramme dont la teinte est tirée du code.
export const teinteCode = (code) => {
  const s = String(code ?? '');
  let h = 0;
  for (let i = 0; i < s.length; i += 1) h = (h * 31 + s.charCodeAt(i)) % 360;
  return h;
};

export const logoApp = (a) =>
  a.logo
    ? `<img src="/logos/${encodeURIComponent(a.logo)}" alt="">`
    : `<span class="ph" style="--t:${teinteCode(a.code)}">${echap(String(a.code ?? '?').slice(0, 3))}</span>`;
export const initiales = (nom) =>
  String(nom ?? '').trim().split(/\s+/).slice(0, 2).map((m) => m[0]?.toUpperCase() ?? '').join('') || '?';
export const item = (label, val) => `<div class="item"><span class="micro">${label}</span><span class="val">${val}</span></div>`;
export const bandeauErreur = (msg) => `<div class="bandeau b-err" role="alert">${ICONES.alerte}<span>${echap(msg)}</span></div>`;
export const bandeauOk = (msg) => `<div class="bandeau b-ok">${ICONES.bouclier}<span>${echap(msg)}</span></div>`;
export const bandeauAlerte = (msg, lien = '') =>
  `<div class="bandeau b-warn">${ICONES.alerte}<span>${echap(msg)}</span>${lien ? `<span class="r">${lien}</span>` : ''}</div>`;

// items = [{ label, n }]
export const barres = (items) => {
  const max = Math.max(1, ...items.map((x) => x.n));
  return `<div class="barres">${
    items
      .map(
        (x) => `<div class="bl"><div class="bl-l" title="${echap(x.label)}">${echap(x.label)}</div>
        <div class="bl-t"><div class="bl-f" style="width:${Math.round((x.n / max) * 100)}%"></div></div>
        <div class="bl-n">${x.n}</div></div>`,
      )
      .join('') || '<span style="color:var(--encre-3)">Aucune donnée.</span>'
  }</div>`;
};

export function pageErreur(req, titre, message, retour = '/') {
  return page(req, titre, `${bandeauErreur(message)}<a class="btn btn-ghost" href="${echap(retour)}">Retour</a>`);
}
