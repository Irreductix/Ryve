# Architecture

- **Node.js + Express**, rendu HTML côté serveur, aucun framework front, aucun
  script tiers chargé depuis Internet. Les polices de l'interface
  (Outfit, Barlow et Atkinson Hyperlegible Mono, licence SIL Open Font) sont
  servies depuis le dépôt : aucune requête sortante. La dernière sert aux
  matricules et aux empreintes, car ses caractères ne se confondent pas.
- **SQLite** via le module natif `node:sqlite` : un seul fichier `data/*.db` à
  sauvegarder, sur un disque local (jamais sur un partage réseau).
- **Pièces de preuve** stockées sur disque sous un nom neutre, validées par
  extension et par signature binaire, empreintées SHA-256.
- **Journal chaîné** : table `journal_audit`, chaque ligne contient le hash de
  la précédente ; `ryve verifier` recalcule toute la chaîne.
- Dépendances : `express`, `express-session`, `multer` (téléversement),
  `archiver` (ZIP), `ldap-authentication` (AD), `ldapts` (annuaire : groupes
  imbriqués, recherche d'agents), `nodemailer` (SMTP). Aucune dépendance
  native.

```
src/
  config.js          configuration (.env), garde-fous de production
  db.js              SQLite, schéma, migrations, transactions
  auth.js            connexion locale (scrypt) ou LDAP
  annuaire.js        accès direct à l'annuaire : groupes imbriqués, recherche d'agents
  roles.js           rôles, permissions, périmètre des référents
  sessions.js        sessions web en base SQLite, fermées après un temps sans geste
  audit.js           journal chaîné, contrôle complet et point de reprise
  habilitations.js   cœur métier : agents, demandes, cycle de vie, départs
  revues.js          revue périodique des accès
  materiel.js        parc, attributions et demandes de matériel
  retours.js         matériel à récupérer après un départ ou un prêt échu
  interventions.js   pannes et travaux, de la demande à la réponse
  equipes.js         équipes techniques et domaines, qui voit quoi
  orientation.js     d'une phrase à la bonne équipe, par mots-clés
  lieux.js           plan des locaux, reconnaissance d'une porte
  postes.js          inventaire reçu, et poste d'où part une demande
  equipements.js     parc entretenu par les équipes
  reprise.js         import depuis un autre outil : parc, historique, contrats, pièces
  reprise-suivi.js   imports en arrière-plan, un à la fois, et leur avancement
  reprise-atelier.js fil séparé qui lit le fichier et essaie l'import sur une copie
  tableur.js         lecture d'un classeur .xlsx ou d'un CSV, sans dépendance
  qr.js              dessin d'un code QR, sans dépendance
  etiquettes.js      planches et rouleaux d'étiquettes, au millimètre
  preventif.js       entretiens périodiques, échéances, tournées
  registre.js        registre de maintenance, en ajout seul, et ses documents
  contrats.js        contrats d'entretien et pièces détachées
  rappels.js         point de la semaine envoyé à chaque équipe
  relances.js        relance des demandes en attente
  indicateurs.js     délais d'ouverture et de fermeture des accès, volumes
  indicateurs-techniques.js  délais des pannes, tenue et coût de l'entretien
  rapprochements.js  lecture des extractions, constats, suites données aux écarts
  preuves.js         coffre à preuves (validation, empreintes)
  export-audit.js    dossier de preuves ZIP
  administration.js  catalogue, bibliothèque, référentiels, comptes, packs
  logiciels.js       bibliothèque des logiciels, séparée du code pour se corriger seule
  serveur.js         socle web : en-têtes, session, jeton CSRF, montage des routes
  routes/            une page ou une famille d'actions par fichier
  ui.js              gabarit et composants HTML
  style.js           feuille de style commune
  cli.js             ligne de commande
tests/               tests (node:test), dont des tests HTTP de bout en bout
installation/        installateur Windows (assistant et script), script Linux, exemple Docker Compose
site/                page de présentation publiée sur GitHub Pages
Dockerfile           image publiée sur ghcr.io à chaque release
```

`serveur.js` ne contient plus de route : il pose la sécurité commune puis monte
les modules de `routes/` dans un ordre qui compte. Express essaie les routes dans
l'ordre où elles sont déclarées : `/habilitations/nouvelle` doit donc passer avant
`/habilitations/:id`, et chaque action nommée avant l'action générique.

## Sécurité

En-têtes de sécurité (CSP, X-Frame-Options, nosniff), cookies de session
`httpOnly` et `sameSite`, sessions en base, jeton CSRF sur chaque formulaire,
blocage temporaire après cinq échecs de connexion, contrôle des droits sur
chaque route, validation des fichiers téléversés. Sans `SESSION_SECRET`, un
secret de session est généré au premier démarrage et conservé à côté de la
base ; le démarrage n'est refusé que sur une configuration inutilisable
(certificat ou clé TLS introuvable, autorité de l'annuaire introuvable,
annuaire incomplet, mode d'authentification inconnu, ou, en production, secret
impossible à conserver).
Le chiffrement TLS est porté par l'application (certificat PEM ou PFX,
auto-signé par défaut avec les installateurs Windows et Linux, à remplacer par
celui de l'établissement) ou par un reverse-proxy, recommandé pour une
exposition large : voir [DEPLOIEMENT.md](DEPLOIEMENT.md).
Signalement d'une faille : voir [SECURITY.md](../SECURITY.md). Questions avant
d'installer : [RSSI.md](RSSI.md), ou <contact@irreductix.fr>.

## Aux couleurs de l'établissement

Trois réglages, sans toucher au code :

| Réglage | Où | Effet |
|---|---|---|
| `NOM_ETABLISSEMENT` | `.env` | nom affiché dans la barre haute, sur la page de connexion et dans les exports |
| `COULEUR_ACCENT` | `.env` | couleur des boutons principaux, des liens, de l'onglet actif et du logo |
| `marque.svg`, `logo.png`, `favicon.ico` | dossier `public/` | la marque de l'établissement remplace celle de Ryve |

Trois nuances sont calculées depuis `COULEUR_ACCENT` : une vive pour l'en-tête
noir et les boutons, une pour la tranche des boutons, une assez foncée pour les
liens. Aucune teinte ne rend donc un texte illisible. Les couleurs de statut, elles, ne changent pas d'un
établissement à l'autre : attente, active, close, et le rouge réservé aux
anomalies (chaîne rompue, pièce altérée). Détails dans
[public/README.md](../public/README.md).
