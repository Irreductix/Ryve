// SQLite via node:sqlite (Node >= 22). Le fichier doit rester sur un disque local, jamais sur un partage réseau.

import fs from 'node:fs';
import path from 'node:path';
import { DatabaseSync } from 'node:sqlite';

import { config } from './config.js';

let db;

export function ouvrirDb() {
  if (db) return db;
  fs.mkdirSync(path.dirname(config.dbPath), { recursive: true });
  db = new DatabaseSync(config.dbPath);
  db.exec('PRAGMA journal_mode = WAL');
  db.exec('PRAGMA foreign_keys = ON');
  // Une commande lancée à côté du serveur attend son tour au lieu d'échouer.
  db.exec('PRAGMA busy_timeout = 5000');
  return db;
}

export function fermerDb() {
  if (db) {
    db.close();
    db = undefined;
  }
}

let profondeur = 0;

// Réentrante : un appel imbriqué rejoint la transaction en cours. IMMEDIATE : ce qu'on y lit ne change plus avant d'écrire.
export function transaction(fn) {
  const base = ouvrirDb();
  if (profondeur > 0) {
    profondeur += 1;
    try {
      return fn();
    } finally {
      profondeur -= 1;
    }
  }
  base.exec('BEGIN IMMEDIATE');
  profondeur = 1;
  try {
    const r = fn();
    base.exec('COMMIT');
    return r;
  } catch (e) {
    base.exec('ROLLBACK');
    throw e;
  } finally {
    profondeur = 0;
  }
}

export function ajouterColonneSiAbsente(table, colonne, definition) {
  const base = ouvrirDb();
  const existe = base
    .prepare(`PRAGMA table_info(${table})`)
    .all()
    .some((c) => c.name === colonne);
  if (!existe) base.exec(`ALTER TABLE ${table} ADD COLUMN ${colonne} ${definition}`);
}

// SQLite ne modifie pas une contrainte CHECK : la table est reconstruite pour accepter « refusée ».
function elargirStatuts(base) {
  const t = base
    .prepare("SELECT sql FROM sqlite_master WHERE type = 'table' AND name = 'habilitations'")
    .get();
  if (!t || t.sql.includes("'refusee'")) return;

  const anciennes = base.prepare('PRAGMA table_info(habilitations)').all().map((c) => c.name);
  base.exec('PRAGMA foreign_keys = OFF');
  base.exec('PRAGMA legacy_alter_table = ON');
  try {
    transaction(() => {
      base.exec(`
        CREATE TABLE habilitations_nouvelle (
          id               INTEGER PRIMARY KEY AUTOINCREMENT,
          agent_id         INTEGER NOT NULL REFERENCES agents(id),
          application_id   INTEGER NOT NULL REFERENCES applications(id),
          role             TEXT NOT NULL,
          statut           TEXT NOT NULL DEFAULT 'demandee'
                             CHECK (statut IN ('demandee','validee','executee','revoquee','refusee')),
          demandeur        TEXT,
          cree_par         TEXT,
          pour_autrui      INTEGER NOT NULL DEFAULT 0,
          site_id          INTEGER REFERENCES sites(id),
          uf_libre         TEXT,
          commentaire      TEXT,
          date_demande     TEXT,
          date_validation  TEXT,
          date_realisation TEXT,
          date_revocation  TEXT,
          date_refus       TEXT,
          assigne_a        TEXT,
          assigne_le       TEXT,
          retrait_demande_le  TEXT,
          retrait_demande_par TEXT,
          retrait_motif       TEXT,
          relance_le       TEXT,
          relances         INTEGER NOT NULL DEFAULT 0,
          cree_le          TEXT NOT NULL DEFAULT (datetime('now')),
          maj_le           TEXT NOT NULL DEFAULT (datetime('now'))
        )`);
      const cibles = base.prepare('PRAGMA table_info(habilitations_nouvelle)').all().map((c) => c.name);
      const communes = anciennes.filter((c) => cibles.includes(c)).join(', ');
      base.exec(`INSERT INTO habilitations_nouvelle (${communes}) SELECT ${communes} FROM habilitations`);
      base.exec('DROP TABLE habilitations');
      base.exec('ALTER TABLE habilitations_nouvelle RENAME TO habilitations');
    });
  } finally {
    base.exec('PRAGMA legacy_alter_table = OFF');
    base.exec('PRAGMA foreign_keys = ON');
  }
}

// Idempotent, appelé à chaque démarrage. Les évolutions passent par ajouterColonneSiAbsente.
export function initialiserSchema() {
  const base = ouvrirDb();
  elargirStatuts(base);
  base.exec(`
    -- Agents de l'établissement (bénéficiaires d'habilitations). Données RH internes.
    CREATE TABLE IF NOT EXISTS agents (
      id         INTEGER PRIMARY KEY AUTOINCREMENT,
      matricule  TEXT NOT NULL UNIQUE,
      nom        TEXT NOT NULL,
      prenom     TEXT NOT NULL DEFAULT '',
      email      TEXT,
      actif      INTEGER NOT NULL DEFAULT 1
    );

    -- Unités fonctionnelles.
    CREATE TABLE IF NOT EXISTS ufs (
      id       INTEGER PRIMARY KEY AUTOINCREMENT,
      code     TEXT NOT NULL UNIQUE,
      libelle  TEXT NOT NULL
    );

    -- Sites géographiques.
    CREATE TABLE IF NOT EXISTS sites (
      id     INTEGER PRIMARY KEY AUTOINCREMENT,
      nom    TEXT NOT NULL UNIQUE,
      actif  INTEGER NOT NULL DEFAULT 1
    );

    -- Comptes applicatifs (mode AUTH_MODE=local). En mode LDAP, l'annuaire fait foi.
    CREATE TABLE IF NOT EXISTS utilisateurs (
      id         INTEGER PRIMARY KEY AUTOINCREMENT,
      login      TEXT NOT NULL UNIQUE,
      nom        TEXT NOT NULL,
      role       TEXT NOT NULL,
      sel        TEXT NOT NULL,
      hash_mdp   TEXT NOT NULL,
      matricule  TEXT,
      email      TEXT,
      actif      INTEGER NOT NULL DEFAULT 1
    );

    -- Catégories du catalogue d'applications (onglets de l'écran « nouvelle demande »).
    CREATE TABLE IF NOT EXISTS categories (
      id       INTEGER PRIMARY KEY AUTOINCREMENT,
      libelle  TEXT NOT NULL UNIQUE,
      ordre    INTEGER NOT NULL DEFAULT 0,
      actif    INTEGER NOT NULL DEFAULT 1
    );

    -- Applications / logiciels sur lesquels on ouvre des droits.
    CREATE TABLE IF NOT EXISTS applications (
      id            INTEGER PRIMARY KEY AUTOINCREMENT,
      code          TEXT NOT NULL UNIQUE,
      libelle       TEXT NOT NULL,
      categorie_id  INTEGER REFERENCES categories(id),
      logo          TEXT,
      actif         INTEGER NOT NULL DEFAULT 1
    );

    -- Une habilitation = un agent, une application, un profil, avec son cycle de vie
    -- (demandée -> validée -> exécutée -> révoquée) et ses dates.
    CREATE TABLE IF NOT EXISTS habilitations (
      id               INTEGER PRIMARY KEY AUTOINCREMENT,
      agent_id         INTEGER NOT NULL REFERENCES agents(id),
      application_id   INTEGER NOT NULL REFERENCES applications(id),
      role             TEXT NOT NULL,
      statut           TEXT NOT NULL DEFAULT 'demandee'
                         CHECK (statut IN ('demandee','validee','executee','revoquee','refusee')),
      demandeur        TEXT,
      cree_par         TEXT,
      pour_autrui      INTEGER NOT NULL DEFAULT 0,
      site_id          INTEGER REFERENCES sites(id),
      uf_libre         TEXT,
      commentaire      TEXT,
      date_demande     TEXT,
      date_validation  TEXT,
      date_realisation TEXT,
      date_revocation  TEXT,
      date_refus       TEXT,
      -- Qui tient la demande. Une file partagée sans nom dessus n'est traitée par personne.
      assigne_a        TEXT,
      assigne_le       TEXT,
      -- Demande de fermeture : l'accès reste ouvert tant que le référent n'a pas exécuté.
      retrait_demande_le  TEXT,
      retrait_demande_par TEXT,
      retrait_motif       TEXT,
      relance_le       TEXT,
      relances         INTEGER NOT NULL DEFAULT 0,
      cree_le          TEXT NOT NULL DEFAULT (datetime('now')),
      maj_le           TEXT NOT NULL DEFAULT (datetime('now'))
    );

    -- Une habilitation peut couvrir plusieurs UF du référentiel.
    CREATE TABLE IF NOT EXISTS habilitation_ufs (
      habilitation_id  INTEGER NOT NULL REFERENCES habilitations(id) ON DELETE CASCADE,
      uf_id            INTEGER NOT NULL REFERENCES ufs(id),
      PRIMARY KEY (habilitation_id, uf_id)
    );

    -- Coffre à preuves : fichier sur disque + empreinte SHA-256 calculée au dépôt.
    CREATE TABLE IF NOT EXISTS preuves (
      id               INTEGER PRIMARY KEY AUTOINCREMENT,
      habilitation_id  INTEGER NOT NULL REFERENCES habilitations(id) ON DELETE CASCADE,
      type             TEXT NOT NULL CHECK (type IN ('mail','capture','pdf','autre')),
      nom_origine      TEXT NOT NULL,
      fichier          TEXT NOT NULL,
      sha256           TEXT NOT NULL,
      taille           INTEGER NOT NULL,
      ajoutee_par      TEXT,
      cree_le          TEXT NOT NULL DEFAULT (datetime('now'))
    );

    -- Périmètre d'un référent : les applications qu'il valide / exécute.
    CREATE TABLE IF NOT EXISTS referent_applications (
      login           TEXT NOT NULL,
      application_id  INTEGER NOT NULL REFERENCES applications(id) ON DELETE CASCADE,
      PRIMARY KEY (login, application_id)
    );

    -- Packs « nouvel arrivant » : bouquets d'habilitations ouverts en une fois.
    CREATE TABLE IF NOT EXISTS packs (
      id            INTEGER PRIMARY KEY AUTOINCREMENT,
      nom           TEXT NOT NULL UNIQUE,
      description   TEXT,
      destinataire  TEXT,
      actif         INTEGER NOT NULL DEFAULT 1
    );
    CREATE TABLE IF NOT EXISTS pack_elements (
      pack_id         INTEGER NOT NULL REFERENCES packs(id) ON DELETE CASCADE,
      application_id  INTEGER NOT NULL REFERENCES applications(id) ON DELETE CASCADE,
      role            TEXT NOT NULL DEFAULT '',
      PRIMARY KEY (pack_id, application_id)
    );

    -- Paramètres clé/valeur (routage des notifications par catégorie…).
    CREATE TABLE IF NOT EXISTS parametres (
      cle    TEXT PRIMARY KEY,
      valeur TEXT
    );

    -- Journal d'audit chaîné : chaque entrée porte le hash de la précédente. Toute
    -- altération a posteriori casse la chaîne, détectable par verifierChaine().
    CREATE TABLE IF NOT EXISTS journal_audit (
      id             INTEGER PRIMARY KEY AUTOINCREMENT,
      horodatage     TEXT NOT NULL,
      acteur         TEXT NOT NULL,
      action         TEXT NOT NULL,
      entite         TEXT,
      entite_id      INTEGER,
      details        TEXT,
      hash_precedent TEXT,
      hash           TEXT NOT NULL
    );

    -- Échecs de connexion par IP et identifiant (anti-force-brute persistant).
    CREATE TABLE IF NOT EXISTS tentatives_connexion (
      cle     TEXT PRIMARY KEY,
      n       INTEGER NOT NULL,
      depuis  TEXT NOT NULL
    );

    -- Sessions web, pour survivre à un redémarrage.
    CREATE TABLE IF NOT EXISTS sessions (
      sid      TEXT PRIMARY KEY,
      expire   INTEGER NOT NULL,
      donnees  TEXT NOT NULL
    );

    -- Comptes de l'annuaire vus à la connexion : identifiant canonique, nom, courriel, rôle.
    CREATE TABLE IF NOT EXISTS comptes_annuaire (
      login      TEXT PRIMARY KEY,
      nom        TEXT NOT NULL,
      email      TEXT,
      matricule  TEXT,
      role       TEXT NOT NULL,
      vu_le      TEXT NOT NULL
    );

    -- Extraction des comptes d'une application, conservée telle quelle avec son empreinte.
    CREATE TABLE IF NOT EXISTS rapprochements (
      id              INTEGER PRIMARY KEY AUTOINCREMENT,
      application_id  INTEGER NOT NULL REFERENCES applications(id),
      fichier         TEXT NOT NULL,
      empreinte       TEXT NOT NULL,
      contenu         BLOB NOT NULL,
      colonnes        TEXT,
      statut          TEXT NOT NULL DEFAULT 'a_configurer' CHECK (statut IN ('a_configurer','termine')),
      comptes         INTEGER,
      cree_le         TEXT NOT NULL DEFAULT (datetime('now')),
      cree_par        TEXT NOT NULL,
      analyse_le      TEXT
    );

    CREATE TABLE IF NOT EXISTS rapprochement_lignes (
      id                 INTEGER PRIMARY KEY AUTOINCREMENT,
      rapprochement_id   INTEGER NOT NULL REFERENCES rapprochements(id) ON DELETE CASCADE,
      categorie          TEXT NOT NULL CHECK (categorie IN
                           ('revoque_present','non_declare','introuvable','en_cours_present','concordant')),
      matricule          TEXT NOT NULL,
      nom                TEXT,
      profil_application TEXT,
      habilitation_id    INTEGER REFERENCES habilitations(id),
      suite              TEXT CHECK (suite IN ('regularise','revoque','execute','ferme_dans_app')),
      suite_par          TEXT,
      suite_le           TEXT
    );

    -- Contrôles complets de la chaîne ; le dernier sert de point de reprise aux pages.
    CREATE TABLE IF NOT EXISTS controles_chaine (
      id          INTEGER PRIMARY KEY AUTOINCREMENT,
      verifie_le  TEXT NOT NULL DEFAULT (datetime('now')),
      verifie_par TEXT NOT NULL,
      dernier_id  INTEGER NOT NULL,
      hash_tete   TEXT NOT NULL,
      entrees     INTEGER NOT NULL,
      valide      INTEGER NOT NULL DEFAULT 1
    );

    -- Tête de chaîne déposée hors de la base, pour détecter une base remplacée.
    CREATE TABLE IF NOT EXISTS ancrages (
      id          INTEGER PRIMARY KEY AUTOINCREMENT,
      horodatage  TEXT NOT NULL,
      dernier_id  INTEGER NOT NULL,
      hash_tete   TEXT NOT NULL,
      entrees     INTEGER NOT NULL,
      empreinte   TEXT NOT NULL,
      fichier     TEXT,
      acteur      TEXT
    );

    -- Revue périodique : une campagne fige les accès actifs à son ouverture.
    CREATE TABLE IF NOT EXISTS campagnes (
      id           INTEGER PRIMARY KEY AUTOINCREMENT,
      libelle      TEXT NOT NULL,
      echeance     TEXT,
      perimetre_application_id INTEGER REFERENCES applications(id),
      ouverte_le   TEXT NOT NULL DEFAULT (datetime('now')),
      ouverte_par  TEXT NOT NULL,
      cloturee_le  TEXT,
      cloturee_par TEXT
    );

    -- Une ligne par habilitation de la campagne ; décision NULL tant que rien n'est statué.
    CREATE TABLE IF NOT EXISTS revues (
      id               INTEGER PRIMARY KEY AUTOINCREMENT,
      campagne_id      INTEGER NOT NULL REFERENCES campagnes(id) ON DELETE CASCADE,
      habilitation_id  INTEGER NOT NULL REFERENCES habilitations(id),
      application_id   INTEGER NOT NULL REFERENCES applications(id),
      decision         TEXT CHECK (decision IN ('maintenue','retiree')),
      decide_par       TEXT,
      decide_le        TEXT,
      motif            TEXT,
      UNIQUE (campagne_id, habilitation_id)
    );

    -- Départs présumés, détectés par l'annuaire ou un fichier RH, en attente de confirmation.
    CREATE TABLE IF NOT EXISTS departs_detectes (
      id          INTEGER PRIMARY KEY AUTOINCREMENT,
      agent_id    INTEGER NOT NULL REFERENCES agents(id),
      source      TEXT NOT NULL,
      motif       TEXT NOT NULL,
      statut      TEXT NOT NULL DEFAULT 'a_confirmer' CHECK (statut IN ('a_confirmer', 'confirme', 'ecarte')),
      detecte_le  TEXT NOT NULL DEFAULT (datetime('now')),
      traite_par  TEXT,
      traite_le   TEXT,
      motif_ecart TEXT
    );

    -- Cadres qui donnent leur accord aux demandes concernant une UF.
    CREATE TABLE IF NOT EXISTS uf_responsables (
      uf_id  INTEGER NOT NULL REFERENCES ufs(id) ON DELETE CASCADE,
      login  TEXT NOT NULL,
      PRIMARY KEY (uf_id, login)
    );

    -- Un référent absent confie son périmètre à un suppléant pour une période.
    CREATE TABLE IF NOT EXISTS suppleances (
      id         INTEGER PRIMARY KEY AUTOINCREMENT,
      titulaire  TEXT NOT NULL,
      suppleant  TEXT NOT NULL,
      du         TEXT NOT NULL,
      au         TEXT NOT NULL,
      cree_par   TEXT NOT NULL,
      cree_le    TEXT NOT NULL DEFAULT (datetime('now'))
    );

    -- Jetons de l'API en lecture : seule l'empreinte est conservée.
    CREATE TABLE IF NOT EXISTS jetons_api (
      id             INTEGER PRIMARY KEY AUTOINCREMENT,
      nom            TEXT NOT NULL,
      prefixe        TEXT NOT NULL,
      empreinte      TEXT NOT NULL UNIQUE,
      cree_par       TEXT NOT NULL,
      cree_le        TEXT NOT NULL DEFAULT (datetime('now')),
      dernier_usage  TEXT,
      usages         INTEGER NOT NULL DEFAULT 0,
      actif          INTEGER NOT NULL DEFAULT 1
    );

    -- Matériel : un type, un numéro d'inventaire, un état.
    CREATE TABLE IF NOT EXISTS types_materiel (
      id       INTEGER PRIMARY KEY AUTOINCREMENT,
      libelle  TEXT NOT NULL UNIQUE,
      ordre    INTEGER NOT NULL DEFAULT 0,
      actif    INTEGER NOT NULL DEFAULT 1
    );
    CREATE TABLE IF NOT EXISTS materiels (
      id            INTEGER PRIMARY KEY AUTOINCREMENT,
      inventaire    TEXT NOT NULL UNIQUE COLLATE NOCASE,
      type_id       INTEGER NOT NULL REFERENCES types_materiel(id),
      modele        TEXT NOT NULL DEFAULT '',
      numero_serie  TEXT NOT NULL DEFAULT '',
      site_id       INTEGER REFERENCES sites(id),
      etat          TEXT NOT NULL DEFAULT 'stock' CHECK (etat IN ('stock','attribue','reparation','sorti')),
      motif_sortie  TEXT,
      cree_le       TEXT NOT NULL DEFAULT (datetime('now')),
      maj_le        TEXT NOT NULL DEFAULT (datetime('now'))
    );

    -- Qui détient quoi, depuis quand, en remplacement de quoi. « au » vide : encore en sa possession.
    CREATE TABLE IF NOT EXISTS attributions (
      id                 INTEGER PRIMARY KEY AUTOINCREMENT,
      materiel_id        INTEGER NOT NULL REFERENCES materiels(id),
      agent_id           INTEGER REFERENCES agents(id),
      uf_id              INTEGER REFERENCES ufs(id),
      du                 TEXT NOT NULL,
      date_fin           TEXT,
      au                 TEXT,
      motif              TEXT,
      demande_id         INTEGER REFERENCES demandes_materiel(id),
      remplace_id        INTEGER REFERENCES materiels(id),
      remis_par          TEXT NOT NULL,
      retour_demande_le  TEXT,
      retour_motif       TEXT,
      repris_par         TEXT,
      motif_retour       TEXT,
      CHECK ((agent_id IS NULL) <> (uf_id IS NULL))
    );

    CREATE TABLE IF NOT EXISTS demandes_materiel (
      id                 INTEGER PRIMARY KEY AUTOINCREMENT,
      agent_id           INTEGER NOT NULL REFERENCES agents(id),
      type_id            INTEGER NOT NULL REFERENCES types_materiel(id),
      materiel_id        INTEGER REFERENCES materiels(id),
      raison             TEXT,
      commentaire        TEXT,
      uf_id              INTEGER REFERENCES ufs(id),
      site_id            INTEGER REFERENCES sites(id),
      date_fin           TEXT,
      statut             TEXT NOT NULL DEFAULT 'demandee' CHECK (statut IN ('demandee','remise','resolue','refusee')),
      demandeur          TEXT,
      cree_par           TEXT NOT NULL,
      date_demande       TEXT NOT NULL,
      cree_le            TEXT NOT NULL DEFAULT (datetime('now')),
      assigne_a          TEXT,
      reponse            TEXT,
      materiel_remis_id  INTEGER REFERENCES materiels(id),
      traite_par         TEXT,
      traite_le          TEXT
    );

    -- Pannes et travaux : une équipe reçoit, un domaine oriente, un lieu dit où aller.
    CREATE TABLE IF NOT EXISTS equipes (
      id           INTEGER PRIMARY KEY AUTOINCREMENT,
      libelle      TEXT NOT NULL UNIQUE COLLATE NOCASE,
      courriel     TEXT,
      telephone    TEXT,
      groupe       TEXT,
      voit_postes  INTEGER NOT NULL DEFAULT 0
    );
    CREATE TABLE IF NOT EXISTS equipe_membres (
      equipe_id  INTEGER NOT NULL REFERENCES equipes(id) ON DELETE CASCADE,
      login      TEXT NOT NULL COLLATE NOCASE,
      PRIMARY KEY (equipe_id, login)
    );
    -- « panne » et « besoin » : les exemples montrés à l'agent ; vide, le domaine n'est pas proposé sous cette porte.
    CREATE TABLE IF NOT EXISTS domaines (
      id         INTEGER PRIMARY KEY AUTOINCREMENT,
      libelle    TEXT NOT NULL UNIQUE COLLATE NOCASE,
      icone      TEXT NOT NULL DEFAULT 'outil',
      equipe_id  INTEGER NOT NULL REFERENCES equipes(id),
      panne      TEXT,
      besoin     TEXT,
      mots       TEXT,
      appareil   TEXT NOT NULL DEFAULT '' CHECK (appareil IN ('','poste','autre')),
      logiciel   INTEGER NOT NULL DEFAULT 0,
      ordre      INTEGER NOT NULL DEFAULT 0,
      actif      INTEGER NOT NULL DEFAULT 1
    );
    CREATE TABLE IF NOT EXISTS lieux (
      id        INTEGER PRIMARY KEY AUTOINCREMENT,
      nom       TEXT NOT NULL UNIQUE COLLATE NOCASE,
      site_id   INTEGER REFERENCES sites(id),
      batiment  TEXT NOT NULL DEFAULT '',
      etage     TEXT NOT NULL DEFAULT '',
      porte     TEXT NOT NULL DEFAULT '',
      libelle   TEXT NOT NULL DEFAULT '',
      uf_id     INTEGER REFERENCES ufs(id),
      repere    TEXT,
      cherche   TEXT NOT NULL,
      actif     INTEGER NOT NULL DEFAULT 1
    );
    -- Postes de travail, tels que leur inventaire les décrit. Jamais qui s'y connecte.
    CREATE TABLE IF NOT EXISTS postes (
      id            INTEGER PRIMARY KEY AUTOINCREMENT,
      nom           TEXT NOT NULL UNIQUE COLLATE NOCASE,
      fabricant     TEXT NOT NULL DEFAULT '',
      modele        TEXT NOT NULL DEFAULT '',
      numero_serie  TEXT NOT NULL DEFAULT '',
      systeme       TEXT NOT NULL DEFAULT '',
      processeur    TEXT NOT NULL DEFAULT '',
      memoire_go    REAL,
      disques       TEXT NOT NULL DEFAULT '[]',
      ecrans        TEXT NOT NULL DEFAULT '[]',
      demarre_le    TEXT,
      partage       INTEGER NOT NULL DEFAULT 0,
      lieu_id       INTEGER REFERENCES lieux(id),
      lieu_libre    TEXT,
      source        TEXT NOT NULL DEFAULT 'inventaire',
      vu_le         TEXT,
      cree_le       TEXT NOT NULL DEFAULT (datetime('now'))
    );
    CREATE TABLE IF NOT EXISTS poste_adresses (
      ip        TEXT PRIMARY KEY,
      poste_id  INTEGER NOT NULL REFERENCES postes(id) ON DELETE CASCADE,
      mac       TEXT
    );
    CREATE TABLE IF NOT EXISTS interventions (
      id              INTEGER PRIMARY KEY AUTOINCREMENT,
      genre           TEXT NOT NULL CHECK (genre IN ('panne','besoin')),
      domaine_id      INTEGER NOT NULL REFERENCES domaines(id),
      description     TEXT NOT NULL,
      gene            INTEGER NOT NULL DEFAULT 0,
      agent_id        INTEGER NOT NULL REFERENCES agents(id),
      cree_par        TEXT NOT NULL,
      telephone       TEXT,
      sur_place       TEXT,
      lieu_id         INTEGER REFERENCES lieux(id),
      lieu_libre      TEXT,
      poste_id        INTEGER REFERENCES postes(id) ON DELETE SET NULL,
      poste_nom       TEXT,
      poste_source    TEXT,
      ip              TEXT,
      appareil        TEXT,
      materiel_id     INTEGER REFERENCES materiels(id),
      application_id  INTEGER REFERENCES applications(id),
      remplacement_id INTEGER REFERENCES demandes_materiel(id),
      statut          TEXT NOT NULL DEFAULT 'ouverte' CHECK (statut IN ('ouverte','attente','resolue','annulee')),
      assigne_a       TEXT,
      reponse         TEXT,
      traite_par      TEXT,
      traite_le       TEXT,
      cree_le         TEXT NOT NULL DEFAULT (datetime('now')),
      maj_le          TEXT NOT NULL DEFAULT (datetime('now'))
    );
    CREATE TABLE IF NOT EXISTS intervention_notes (
      id               INTEGER PRIMARY KEY AUTOINCREMENT,
      intervention_id  INTEGER NOT NULL REFERENCES interventions(id) ON DELETE CASCADE,
      auteur           TEXT NOT NULL,
      texte            TEXT NOT NULL,
      interne          INTEGER NOT NULL DEFAULT 0,
      cree_le          TEXT NOT NULL DEFAULT (datetime('now'))
    );

    -- Équipements : contrats, entretiens qui reviennent, registre de ce qui a été fait, pièces détachées.
    CREATE TABLE IF NOT EXISTS contrats (
      id             INTEGER PRIMARY KEY AUTOINCREMENT,
      equipe_id      INTEGER NOT NULL REFERENCES equipes(id),
      prestataire    TEXT NOT NULL,
      libelle        TEXT NOT NULL,
      numero         TEXT,
      telephone      TEXT,
      courriel       TEXT,
      debut          TEXT,
      fin            TEXT,
      preavis_jours  INTEGER NOT NULL DEFAULT 90,
      montant        REAL,
      couverture     TEXT,
      clos           INTEGER NOT NULL DEFAULT 0
    );
    CREATE TABLE IF NOT EXISTS plans_entretien (
      id             INTEGER PRIMARY KEY AUTOINCREMENT,
      libelle        TEXT NOT NULL,
      nature         TEXT NOT NULL DEFAULT 'entretien' CHECK (nature IN ('entretien','controle')),
      type_id        INTEGER NOT NULL REFERENCES types_materiel(id),
      tout_le_type   INTEGER NOT NULL DEFAULT 1,
      tous_les       INTEGER NOT NULL,
      unite          TEXT NOT NULL CHECK (unite IN ('jour','semaine','mois','an')),
      reglementaire  INTEGER NOT NULL DEFAULT 0,
      consignes      TEXT,
      actif          INTEGER NOT NULL DEFAULT 1
    );
    CREATE TABLE IF NOT EXISTS echeances (
      plan_id      INTEGER NOT NULL REFERENCES plans_entretien(id) ON DELETE CASCADE,
      materiel_id  INTEGER NOT NULL REFERENCES materiels(id) ON DELETE CASCADE,
      prochaine    TEXT NOT NULL,
      PRIMARY KEY (plan_id, materiel_id)
    );
    CREATE TABLE IF NOT EXISTS operations (
      id               INTEGER PRIMARY KEY AUTOINCREMENT,
      materiel_id      INTEGER NOT NULL REFERENCES materiels(id),
      intervention_id  INTEGER REFERENCES interventions(id) ON DELETE SET NULL,
      plan_id          INTEGER REFERENCES plans_entretien(id) ON DELETE SET NULL,
      nature           TEXT NOT NULL CHECK (nature IN ('entretien','controle','reparation','etat','autre')),
      fait_le          TEXT NOT NULL,
      intervenant      TEXT NOT NULL,
      texte            TEXT NOT NULL,
      resultat         TEXT CHECK (resultat IN ('conforme','reserve','non_conforme')),
      minutes          INTEGER,
      cout             REAL,
      saisi_par        TEXT NOT NULL,
      cree_le          TEXT NOT NULL DEFAULT (datetime('now'))
    );
    CREATE TABLE IF NOT EXISTS documents (
      id            INTEGER PRIMARY KEY AUTOINCREMENT,
      materiel_id   INTEGER NOT NULL REFERENCES materiels(id),
      operation_id  INTEGER NOT NULL REFERENCES operations(id),
      nom_origine   TEXT NOT NULL,
      fichier       TEXT NOT NULL,
      sha256        TEXT NOT NULL,
      taille        INTEGER NOT NULL,
      ajoute_par    TEXT NOT NULL,
      cree_le       TEXT NOT NULL DEFAULT (datetime('now'))
    );
    CREATE TABLE IF NOT EXISTS pieces (
      id           INTEGER PRIMARY KEY AUTOINCREMENT,
      equipe_id    INTEGER NOT NULL REFERENCES equipes(id),
      reference    TEXT NOT NULL COLLATE NOCASE,
      libelle      TEXT NOT NULL,
      quantite     INTEGER NOT NULL DEFAULT 0 CHECK (quantite >= 0),
      seuil        INTEGER NOT NULL DEFAULT 0,
      emplacement  TEXT,
      fournisseur  TEXT,
      prix         REAL,
      actif        INTEGER NOT NULL DEFAULT 1,
      UNIQUE (equipe_id, reference)
    );
    CREATE TABLE IF NOT EXISTS piece_mouvements (
      id               INTEGER PRIMARY KEY AUTOINCREMENT,
      piece_id         INTEGER NOT NULL REFERENCES pieces(id),
      quantite         INTEGER NOT NULL,
      motif            TEXT,
      intervention_id  INTEGER REFERENCES interventions(id) ON DELETE SET NULL,
      materiel_id      INTEGER REFERENCES materiels(id),
      auteur           TEXT NOT NULL,
      cree_le          TEXT NOT NULL DEFAULT (datetime('now'))
    );
    -- Fichier déposé par un technicien, gardé le temps de choisir les colonnes ; effacé après l'import ou au bout d'un jour.
    CREATE TABLE IF NOT EXISTS reprises (
      id         INTEGER PRIMARY KEY AUTOINCREMENT,
      login      TEXT NOT NULL,
      quoi       TEXT NOT NULL,
      equipe_id  INTEGER NOT NULL REFERENCES equipes(id) ON DELETE CASCADE,
      nom        TEXT NOT NULL,
      contenu    BLOB NOT NULL,
      cree_le    TEXT NOT NULL DEFAULT (datetime('now'))
    );
    CREATE INDEX IF NOT EXISTS idx_echeances_date ON echeances(prochaine);
    CREATE INDEX IF NOT EXISTS idx_echeances_materiel ON echeances(materiel_id);
    CREATE INDEX IF NOT EXISTS idx_operations_materiel ON operations(materiel_id, fait_le);
    CREATE INDEX IF NOT EXISTS idx_operations_plan ON operations(plan_id, materiel_id);
    CREATE INDEX IF NOT EXISTS idx_documents_materiel ON documents(materiel_id);
    CREATE INDEX IF NOT EXISTS idx_mouvements_piece ON piece_mouvements(piece_id);
    CREATE INDEX IF NOT EXISTS idx_mouvements_materiel ON piece_mouvements(materiel_id);

    CREATE INDEX IF NOT EXISTS idx_interventions_materiel ON interventions(materiel_id);
    CREATE INDEX IF NOT EXISTS idx_interventions_statut ON interventions(statut, domaine_id);
    CREATE INDEX IF NOT EXISTS idx_interventions_agent ON interventions(agent_id, id);
    CREATE INDEX IF NOT EXISTS idx_interventions_auteur ON interventions(cree_par COLLATE NOCASE);
    CREATE INDEX IF NOT EXISTS idx_interventions_lieu ON interventions(lieu_id);
    CREATE INDEX IF NOT EXISTS idx_interventions_poste ON interventions(poste_id);
    CREATE INDEX IF NOT EXISTS idx_notes_intervention ON intervention_notes(intervention_id);
    CREATE INDEX IF NOT EXISTS idx_equipe_membres_login ON equipe_membres(login);
    CREATE INDEX IF NOT EXISTS idx_poste_adresses_poste ON poste_adresses(poste_id);

    CREATE UNIQUE INDEX IF NOT EXISTS idx_attribution_en_cours ON attributions(materiel_id) WHERE au IS NULL;
    CREATE INDEX IF NOT EXISTS idx_attributions_agent ON attributions(agent_id, au);
    CREATE INDEX IF NOT EXISTS idx_attributions_remplace ON attributions(remplace_id);
    CREATE INDEX IF NOT EXISTS idx_materiels_etat ON materiels(etat, type_id);
    CREATE INDEX IF NOT EXISTS idx_demandes_materiel_statut ON demandes_materiel(statut, date_demande);
    CREATE INDEX IF NOT EXISTS idx_demandes_materiel_auteur ON demandes_materiel(cree_par);
    CREATE INDEX IF NOT EXISTS idx_departs_statut ON departs_detectes(statut, agent_id);
    CREATE INDEX IF NOT EXISTS idx_suppleances_periode ON suppleances(suppleant, du, au);
    CREATE INDEX IF NOT EXISTS idx_uf_responsables_login ON uf_responsables(login);
    CREATE INDEX IF NOT EXISTS idx_agents_matricule ON agents(matricule);
    CREATE INDEX IF NOT EXISTS idx_hab_agent ON habilitations(agent_id);
    CREATE INDEX IF NOT EXISTS idx_hab_statut ON habilitations(statut);
    CREATE INDEX IF NOT EXISTS idx_hab_assigne ON habilitations(assigne_a);
    CREATE INDEX IF NOT EXISTS idx_hab_retrait ON habilitations(retrait_demande_le);
    CREATE INDEX IF NOT EXISTS idx_preuves_hab ON preuves(habilitation_id);
    CREATE INDEX IF NOT EXISTS idx_journal_entite ON journal_audit(entite, entite_id);
    CREATE INDEX IF NOT EXISTS idx_journal_action ON journal_audit(action);
    CREATE INDEX IF NOT EXISTS idx_rapp_lignes ON rapprochement_lignes(rapprochement_id, categorie);
    CREATE INDEX IF NOT EXISTS idx_rapp_application ON rapprochements(application_id);
    CREATE INDEX IF NOT EXISTS idx_revues_campagne ON revues(campagne_id, decision);
    CREATE INDEX IF NOT EXISTS idx_revues_application ON revues(campagne_id, application_id);
    CREATE INDEX IF NOT EXISTS idx_sessions_expire ON sessions(expire);
  `);
  ajouterColonneSiAbsente('habilitations', 'relance_le', 'TEXT');
  ajouterColonneSiAbsente('habilitations', 'relances', 'INTEGER NOT NULL DEFAULT 0');
  ajouterColonneSiAbsente('applications', 'profils', 'TEXT');
  ajouterColonneSiAbsente('habilitations', 'date_fin', 'TEXT');
  ajouterColonneSiAbsente('applications', 'accord_cadre', 'INTEGER NOT NULL DEFAULT 0');
  ajouterColonneSiAbsente('habilitations', 'accord_cadre', 'TEXT');
  ajouterColonneSiAbsente('habilitations', 'accord_par', 'TEXT');
  ajouterColonneSiAbsente('habilitations', 'accord_le', 'TEXT');
  ajouterColonneSiAbsente('preuves', 'purgee_le', 'TEXT');
  ajouterColonneSiAbsente('habilitations', 'origine', 'TEXT');
  ajouterColonneSiAbsente('jetons_api', 'usage', "TEXT NOT NULL DEFAULT 'lecture'");
  // Pour les délais : quand l'équipe s'est saisie de la demande, et la date à laquelle un entretien était attendu.
  ajouterColonneSiAbsente('interventions', 'pris_le', 'TEXT');
  ajouterColonneSiAbsente('interventions', 'rouvertures', 'INTEGER NOT NULL DEFAULT 0');
  ajouterColonneSiAbsente('operations', 'prevu_le', 'TEXT');
  ajouterColonneSiAbsente('reprises', 'commence_le', 'TEXT');
  // Un même parc : ce qui est confié aux agents, et ce qu'une équipe entretient.
  ajouterColonneSiAbsente('types_materiel', 'equipe_id', 'INTEGER REFERENCES equipes(id)');
  ajouterColonneSiAbsente('types_materiel', 'attribuable', 'INTEGER NOT NULL DEFAULT 1');
  for (const [colonne, definition] of [
    ['marque', "TEXT NOT NULL DEFAULT ''"], ['fournisseur', 'TEXT'], ['uf_id', 'INTEGER REFERENCES ufs(id)'], ['lieu_id', 'INTEGER REFERENCES lieux(id)'], ['lieu_libre', 'TEXT'],
    ['mise_en_service', 'TEXT'], ['garantie_fin', 'TEXT'], ['prix', 'REAL'], ['criticite', 'INTEGER NOT NULL DEFAULT 0'], ['obligation', 'INTEGER NOT NULL DEFAULT 0'],
    ['contrat_id', 'INTEGER REFERENCES contrats(id)'], ['note', 'TEXT'], ['sorti_le', 'TEXT'],
  ]) ajouterColonneSiAbsente('materiels', colonne, definition);
  base.exec(`
    CREATE INDEX IF NOT EXISTS idx_materiels_type ON materiels(type_id, etat);
    CREATE INDEX IF NOT EXISTS idx_materiels_contrat ON materiels(contrat_id);
    CREATE INDEX IF NOT EXISTS idx_hab_date_fin ON habilitations(date_fin);
    CREATE INDEX IF NOT EXISTS idx_hab_accord ON habilitations(accord_cadre);
    CREATE INDEX IF NOT EXISTS idx_hab_application ON habilitations(application_id, statut);
    CREATE INDEX IF NOT EXISTS idx_hab_maj ON habilitations(maj_le);
    CREATE INDEX IF NOT EXISTS idx_hab_cree ON habilitations(cree_le, id);
    CREATE INDEX IF NOT EXISTS idx_hab_statut_preuves ON habilitations(statut, id);
  `);
  return base;
}
