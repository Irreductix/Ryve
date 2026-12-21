// Jeu de démonstration : données fictives, un compte par rôle, mot de passe commun demo-ryve.

import { ouvrirDb } from './db.js';
import { hacherMotDePasse } from './auth.js';
import { creerHabilitation, changerStatut, demanderRetrait, assigner, signalerDepart } from './habilitations.js';
import {
  ajouterTypesCourants, listerTypes, creerMateriel, attribuer, changerEtat, creerDemandeMateriel, honorerDemande, refuserDemandeMateriel, reglerType,
} from './materiel.js';
import { ajouterPreuve } from './preuves.js';
import { setRoutage } from './parametres.js';
import { ouvrirCampagne, decider } from './revues.js';
import { ajouterDomainesCourants, enregistrerEquipe, listerEquipes, listerDomaines } from './equipes.js';
import { enregistrerEquipement } from './equipements.js';
import { creerPlan, faireEntretiens, ajouterPeriode } from './preventif.js';
import { consigner, changerService, aujourdhui } from './registre.js';
import { enregistrerContrat, couvrir, enregistrerPiece, sortirPiece } from './contrats.js';
import { creerLieu } from './lieux.js';
import { enregistrerInventaire, posteParNom, situerPoste } from './postes.js';
import { creerIntervention, confier, mettreEnAttente, regler, noter } from './interventions.js';

export const MOT_DE_PASSE_DEMO = 'demo-ryve';

const CATEGORIES = [
  ['Dossier patient et soins', 1],
  ['Gestion administrative', 2],
  ['Ressources humaines et paie', 3],
  ['Plateaux techniques', 4],
  ['Collaboratif et infrastructure', 5],
];

// [code, libellé, catégorie]
const APPLICATIONS = [
  ['DPI', 'Dossier patient informatisé', 'Dossier patient et soins'],
  ['PRESCRIPTION', 'Prescription et circuit du médicament', 'Dossier patient et soins'],
  ['URGENCES', 'Logiciel des urgences', 'Dossier patient et soins'],
  ['GAM', 'Gestion administrative des malades (admissions, facturation)', 'Gestion administrative'],
  ['GEF', 'Gestion économique et financière', 'Gestion administrative'],
  ['ARCHIVES', 'Archives médicales', 'Gestion administrative'],
  ['RH', 'Gestion des ressources humaines', 'Ressources humaines et paie'],
  ['PAIE', 'Paie', 'Ressources humaines et paie'],
  ['GTA', 'Gestion des temps et plannings', 'Ressources humaines et paie'],
  ['PACS', 'Imagerie (PACS / RIS)', 'Plateaux techniques'],
  ['LABO', 'Système de gestion de laboratoire', 'Plateaux techniques'],
  ['PHARMACIE', 'Gestion de la pharmacie', 'Plateaux techniques'],
  ['MESSAGERIE', 'Messagerie professionnelle', 'Collaboratif et infrastructure'],
  ['PARTAGE', 'Partages réseau et lecteurs', 'Collaboratif et infrastructure'],
  ['VPN', 'Accès distant (VPN)', 'Collaboratif et infrastructure'],
];

// Profils proposés aux agents dans le formulaire de demande.
const PROFILS = {
  DPI: ['Soignant', 'Médecin', 'Secrétaire médicale', 'Consultation'],
  PRESCRIPTION: ['Prescripteur', 'Infirmier', 'Pharmacien'],
  GAM: ['Gestionnaire admissions', 'Facturation', 'Consultation'],
  GEF: ['Engagement des dépenses', 'Liquidation', 'Consultation'],
  PACS: ['Lecture des examens', 'Manipulateur', 'Radiologue'],
  VPN: ['Accès distant standard', 'Accès distant administrateur'],
  PAIE: ['Gestionnaire de paie', 'Consultation'],
};

const UFS = [
  ['1101', 'Médecine polyvalente'],
  ['1203', 'Chirurgie viscérale'],
  ['2401', 'Urgences'],
  ['3105', 'Réanimation'],
  ['5002', 'Laboratoire de biologie'],
  ['9001', 'Bureau des entrées'],
  ['9010', 'Direction des ressources humaines'],
  ['9020', 'Direction des systèmes d\'information'],
];

const SITES = ['Site principal', 'Hôpital Nord', 'EHPAD Les Tilleuls'];

const COMPTES = [
  // login, nom, rôle, matricule, email
  ['admin', 'Sophie Martin', 'admin', 'A0001', 'sophie.martin@exemple.fr'],
  ['referent', 'Pierre Durand', 'referent', 'R0001', 'pierre.durand@exemple.fr'],
  ['materiel', 'Hugo Lambert', 'materiel', 'M0001', 'hugo.lambert@exemple.fr'],
  ['technicien', 'Yanis Roche', 'utilisateur', 'T0001', 'yanis.roche@exemple.fr'],
  ['electricien', 'Marc Colin', 'utilisateur', 'T0002', 'marc.colin@exemple.fr'],
  ['biomedical', 'Inès Faure', 'utilisateur', 'T0003', 'ines.faure@exemple.fr'],
  ['controleur', 'Luc Bernard', 'controleur', 'C0001', 'luc.bernard@exemple.fr'],
  ['agent', 'Claire Petit', 'utilisateur', 'E45678', 'claire.petit@exemple.fr'],
];

const PACKS = [
  {
    nom: 'Secrétaire médicale',
    description: 'Accès type pour un secrétariat médical',
    elements: [['DPI', 'Secrétariat'], ['GAM', 'Consultation'], ['MESSAGERIE', 'Boîte nominative'], ['PARTAGE', 'Lecteur service']],
  },
  {
    nom: 'Infirmier / infirmière',
    description: 'Accès type soignant',
    elements: [['DPI', 'Soignant'], ['PRESCRIPTION', 'Administration'], ['MESSAGERIE', 'Boîte nominative']],
  },
  {
    nom: 'Agent du bureau des entrées',
    description: 'Accueil, admissions, facturation',
    elements: [['GAM', 'Gestionnaire admissions'], ['ARCHIVES', 'Consultation'], ['MESSAGERIE', 'Boîte nominative']],
  },
];

// PNG 1×1 pixel valide (signature + IHDR + IDAT + IEND), pour une capture factice.
const PNG_MINIMAL = Buffer.from(
  'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNkYPhfDwAChwGA60e6kgAAAABJRU5ErkJggg==',
  'base64',
);

const mailFactice = (objet, corps) =>
  Buffer.from(
    `From: cadre.service@exemple.fr\r\nTo: dsi@exemple.fr\r\nSubject: ${objet}\r\nDate: Mon, 02 Jun 2026 09:14:00 +0200\r\n\r\n${corps}\r\n\r\nCordialement,\r\nLe cadre de santé (données fictives de démonstration)\r\n`,
    'utf8',
  );

// [numéro, type, modèle, détenteur (matricule) ou UF]
const MATERIELS = [
  ['PC-01001', 'Ordinateur portable', 'Latitude 5400', 'E45678'],
  ['PC-01002', 'Ordinateur portable', 'Latitude 5400', 'E30112'],
  ['PC-01003', 'Ordinateur portable', 'ThinkPad T14', 'E20987'],
  ['PC-02001', 'Ordinateur portable', 'Latitude 5450', ''],
  ['PC-02002', 'Ordinateur portable', 'Latitude 5450', ''],
  ['UC-00310', 'Ordinateur fixe', 'OptiPlex 7010', 'uf:2401'],
  ['UC-00311', 'Ordinateur fixe', 'OptiPlex 7010', 'uf:9001'],
  ['EC-00540', 'Écran', 'P2422H 24 pouces', 'E45678'],
  ['EC-00541', 'Écran', 'P2422H 24 pouces', ''],
  ['EC-00542', 'Écran', 'P2422H 24 pouces', ''],
  ['TL-00077', 'Téléphone', 'Galaxy XCover 7', 'R0001'],
  ['TL-00078', 'Téléphone', 'Galaxy XCover 7', ''],
  ['IM-00021', 'Imprimante', 'LaserJet Pro 4002', 'uf:1101'],
  ['LC-00120', 'Lecteur de carte', 'Lecteur Vitale', 'uf:9001'],
];
const AGENTS = {
  E45678: ['Petit', 'Claire'], E30112: ['Moreau', 'Julien'], E20987: ['Lefevre', 'Anne'], R0001: ['Durand', 'Pierre'], E51230: ['Garcia', 'Nadia'],
};

function chargerMateriel(ufId, siteId) {
  ajouterTypesCourants('admin');
  const type = Object.fromEntries(listerTypes().map((t) => [t.libelle, t.id]));
  const agent = (matricule) => ({ matricule, nom: AGENTS[matricule][0], prenom: AGENTS[matricule][1] });
  const ids = {};
  for (const [inventaire, libelle, modele, a] of MATERIELS) {
    ids[inventaire] = creerMateriel('materiel', { inventaire, typeId: type[libelle], modele, siteId: siteId('Site principal') });
    if (a.startsWith('uf:')) attribuer('materiel', ids[inventaire], { ufId: ufId(a.slice(3)), motif: 'Poste partagé du service' });
    else if (a) attribuer('materiel', ids[inventaire], { agent: agent(a), motif: 'Prise de poste' });
  }
  changerEtat('materiel', ids['UC-00311'], { etat: 'reparation', motif: 'Alimentation en panne' });

  // Un remplacement déjà servi : l'ancien écran garde la trace du nouveau.
  const casse = creerDemandeMateriel('agent', { agent: agent('E45678'), materielId: ids['EC-00540'], raison: 'casse', commentaire: 'Dalle fendue pendant un déménagement de bureau.' });
  honorerDemande('materiel', casse.id, { inventaire: 'EC-00541' });

  creerDemandeMateriel('agent', { agent: agent('E45678'), materielId: ids['PC-01001'], raison: 'panne', commentaire: 'S\'éteint seul au bout de dix minutes, même branché.' });
  creerDemandeMateriel('referent', { agent: agent('E51230'), typeId: type['Téléphone'], commentaire: 'Astreintes du week-end en chirurgie.', ufId: ufId('1203') });
  const tablette = creerDemandeMateriel('referent', { agent: agent('R0001'), typeId: type.Tablette, commentaire: 'Réunions de service.' });
  refuserDemandeMateriel('materiel', tablette.id, { motif: 'Les tablettes sont réservées aux visites au lit du patient.' });

  signalerDepart('agent', { matricule: 'E20987', motif: 'Mutation vers un autre établissement', demandeur: 'E45678 Claire Petit' });
}

// [site, bâtiment, étage, porte, nom, UF, repère]
const LIEUX = [
  ['Site principal', 'A', '0', 'A012', 'Salle de soins des urgences', '2401', 'Derrière le poste infirmier'],
  ['Site principal', 'A', '0', 'A020', 'Accueil des urgences', '2401', ''],
  ['Site principal', 'A', '1', 'A118', 'Secrétariat de cardiologie', '1101', 'À gauche en sortant des ascenseurs'],
  ['Site principal', 'B', '0', 'B003', 'Local technique', '', 'Clé au poste de sécurité'],
  ['Site principal', 'B', '2', 'B214', 'Bureau des admissions', '9001', "Au fond du couloir, après l'accueil"],
  ['Site principal', 'B', '2', 'B216', 'Salle de réunion', '9001', ''],
  ['Hôpital Nord', 'C', '1', 'C104', 'Office du service', '1203', ''],
  ['EHPAD Les Tilleuls', '', '0', '', 'Salle à manger', '', 'Entrée par le jardin'],
];

// [nom, fabricant, modèle, série, adresse, mémoire, disque libre, jours depuis le démarrage, porte, serveur]
/** @type {[string, string, string, string, string, number, number, number, string, boolean][]} */
const POSTES = [
  ['PC-01001', 'Dell', 'Latitude 5400', 'DEMO-7K2QX', '10.20.14.31', 8, 9.4, 41, 'B214', false],
  ['PC-01002', 'Dell', 'Latitude 5400', 'DEMO-7K2QY', '10.20.14.32', 8, 122, 3, 'A118', false],
  ['UC-00310', 'Dell', 'OptiPlex 7010', 'DEMO-4M8RT', '10.20.11.12', 16, 301, 12, 'A020', false],
  ['UC-00311', 'Dell', 'OptiPlex 7010', 'DEMO-4M8RV', '10.20.14.40', 16, 288, 6, '', false],
  ['SRV-BUREAU1', 'VMware', 'Machine virtuelle', '', '10.20.2.15', 64, 410, 9, '', true],
];

// Un an de pannes déjà réglées, pour que les indicateurs aient quelque chose à dire.
// [domaine, ce qui est écrit, réponse, gravité, porte, appareil ou poste]
/** @type {[string, string, string, number, string, string][]} */
const PASSEES = [
  ['imprimante', 'Bourrage papier à chaque impression recto verso.', 'Rouleau d\'entraînement nettoyé.', 0, 'A118', 'IM-00021'],
  ['ordinateur', 'Le poste redémarre tout seul.', 'Barrette de mémoire changée.', 1, 'A020', 'UC-00310'],
  ['goutte', 'Le lavabo de la salle de soins est bouché.', 'Siphon démonté et nettoyé.', 1, 'A012', ''],
  ['medical', 'Le défibrillateur affiche un défaut de batterie.', 'Batterie remplacée, essai conforme.', 2, 'A020', 'BM-02001'],
  ['porte', 'La porte coupe-feu ne se referme pas seule.', 'Ferme-porte réglé.', 0, 'A118', ''],
  ['imprimante', 'Impression très pâle.', 'Toner remplacé.', 0, 'A118', 'IM-00021'],
  ['eclair', 'Le néon du couloir clignote.', 'Tube remplacé.', 0, 'A012', ''],
  ['ordinateur', 'Plus de réseau sur le poste du guichet.', 'Prise murale recâblée.', 1, 'B214', 'UC-00311'],
  ['medical', 'La pompe ne tient plus sur batterie.', 'Batterie changée, autonomie vérifiée.', 1, 'A012', 'BM-01001'],
  ['goutte', 'Fuite sous l\'évier de l\'office.', 'Joint remplacé.', 0, 'A012', ''],
];

function chargerPassees(lieux, domaine) {
  const db = ouvrirDb();
  const paul = Number(db.prepare("INSERT INTO agents (matricule, nom, prenom, email) VALUES ('E50012', 'Morel', 'Paul', 'paul.morel@exemple.fr')").run().lastInsertRowid);
  const equipier = { ordinateur: 'technicien', imprimante: 'technicien', medical: 'biomedical' };
  const inserer = db.prepare(
    `INSERT INTO interventions (genre, domaine_id, description, gene, agent_id, cree_par, telephone, lieu_id, appareil, materiel_id, poste_id, statut, assigne_a, reponse, traite_par,
       cree_le, pris_le, traite_le, maj_le, rouvertures) VALUES ('panne', ?, ?, ?, ?, 'e50012', '4630', ?, ?, ?, ?, 'resolue', ?, ?, ?, ?, ?, ?, ?, ?)`,
  );
  const heure = (il) => new Date(Date.now() - il * 3600000).toISOString().slice(0, 19).replace('T', ' ');
  for (let k = 0; k < 46; k += 1) {
    const [icone, description, reponse, gene, porte, appareil] = PASSEES[k % PASSEES.length];
    const ouverte = 24 * (352 - k * 7.4) + (k * 5) % 9;
    const prise = [0.4, 1.5, 4, 0.8, 20, 3][k % 6] / (gene + 1);
    const reglee = prise + [2, 7, 26, 3, 50, 120, 5][k % 7] / (gene + 1);
    const qui = equipier[icone] ?? 'electricien';
    inserer.run(domaine[icone], description, gene, paul, lieux[porte], appareil || null,
      db.prepare('SELECT id FROM materiels WHERE inventaire = ?').get(appareil)?.id ?? null, db.prepare('SELECT id FROM postes WHERE nom = ?').get(appareil)?.id ?? null,
      qui, reponse, qui, heure(ouverte), heure(ouverte - prise), heure(ouverte - reglee), heure(ouverte - reglee), k % 13 === 5 ? 1 : 0);
  }
}

function chargerInterventions(ufId, siteId) {
  ajouterDomainesCourants('admin');
  const equipe = Object.fromEntries(listerEquipes().map((e) => [e.libelle, e.id]));
  enregistrerEquipe('admin', { id: equipe.Informatique, libelle: 'Informatique', courriel: 'support@exemple.fr', telephone: '4444', voitPostes: true, membres: 'technicien' });
  enregistrerEquipe('admin', { id: equipe['Services techniques'], libelle: 'Services techniques', courriel: 'travaux@exemple.fr', telephone: '4555', membres: 'electricien' });
  enregistrerEquipe('admin', { id: equipe['Biomédical'], libelle: 'Biomédical', courriel: 'biomedical@exemple.fr', telephone: '4666', membres: 'biomedical' });
  const domaine = Object.fromEntries(listerDomaines().map((d) => [d.icone, d.id]));

  const lieux = {};
  for (const [site, batiment, etage, porte, libelle, uf, repere] of LIEUX) {
    lieux[porte] = creerLieu('admin', { siteId: siteId(site), batiment, etage, porte, libelle, ufId: uf ? ufId(uf) : null, repere });
  }
  for (const [nom, fabricant, modele, numero_serie, ip, memoire_go, libre_go, jours, porte, serveur] of POSTES) {
    enregistrerInventaire({
      nom, fabricant, modele, numero_serie, memoire_go, serveur,
      systeme: serveur ? 'Microsoft Windows Server 2022 Standard' : 'Microsoft Windows 11 Professionnel', processeur: 'Intel Core i5',
      disques: [{ nom: 'C:', taille_go: serveur ? 800 : 476, libre_go }], ecrans: serveur ? [] : [{ modele: 'DELL P2422H', numero_serie: `ECR-${nom.slice(-3)}` }],
      adresses: [{ ip, mac: `02:00:00:${ip.split('.').slice(1).map((n) => Number(n).toString(16).padStart(2, '0')).join(':')}` }],
      demarre_le: new Date(Date.now() - jours * 86400000).toISOString().slice(0, 16),
    });
    if (porte) situerPoste('technicien', posteParNom(nom).id, { lieuId: lieux[porte] });
  }

  chargerEquipements(equipe, ufId);
  chargerPassees(lieux, domaine);

  const claire = { matricule: 'E45678', nom: 'Petit', prenom: 'Claire', email: 'claire.petit@exemple.fr' };
  const pierre = { matricule: 'R0001', nom: 'Durand', prenom: 'Pierre', email: 'pierre.durand@exemple.fr' };
  const depuis = (nom) => {
    const poste = posteParNom(nom);
    return { ip: poste.adresses[0].ip, nom, poste, source: 'inventaire' };
  };
  const demande = (login, agent, icone, reste) => creerIntervention(login, { genre: 'panne', domaineId: domaine[icone], agent, origine: depuis(login === 'agent' ? 'PC-01001' : 'PC-01002'), ...reste });

  demande('agent', claire, 'ordinateur', { description: "L'écran reste noir une fois sur deux au démarrage.", gene: 1, telephone: '4512', surPlace: "La collègue du guichet 2, jusqu'à 19 h", lieu: 'B214' });
  demande('agent', claire, 'goutte', { description: "De l'eau coule du plafond juste au-dessus du chariot.", gene: 2, telephone: '4512', surPlace: "L'infirmière de coordination", lieu: 'A012' });
  demande('referent', pierre, 'imprimante', { description: "L'imprimante fait des traces noires sur chaque feuille.", telephone: '4620', lieu: 'Couloir de cardiologie, face à la salle 3', appareil: 'IM-00021' });
  const prise = demande('referent', pierre, 'eclair', { genre: 'besoin', description: 'Une prise de plus derrière le bureau, pour un second écran.', telephone: '4620', lieu: 'A118' });
  confier('electricien', prise.id, 'electricien');
  mettreEnAttente('electricien', prise.id, { motif: 'Passage du câble prévu quand le bureau sera libre.' });
  const porteBloquee = demande('agent', claire, 'porte', { description: 'La porte de la salle de réunion ne ferme plus.', telephone: '4512', lieu: 'B216' });
  confier('electricien', porteBloquee.id, 'electricien');
  noter('electricien', porteBloquee.id, { texte: 'Gâche usée, pièce en stock au local B003.', interne: true });
  regler('electricien', porteBloquee.id, { motif: 'Gâche remplacée, la porte ferme de nouveau.' });

  demande('agent', claire, 'medical', { description: "Le pousse-seringue sonne batterie faible alors qu'il est branché.", gene: 1, telephone: '4512', surPlace: "L'infirmière de coordination", lieu: 'A012', appareil: 'BM-01002' });
}

// [numéro, type, marque, modèle, équipe, porte, UF, mise en service (mois écoulés), criticité, obligation, prix]
/** @type {[string, string, string, string, string, string, string, number, number, boolean, number][]} */
const EQUIPEMENTS = [
  ['BM-01001', 'Pousse-seringue', 'Médiflux', 'PS 50', 'Biomédical', 'A012', '2401', 40, 2, true, 1450],
  ['BM-01002', 'Pousse-seringue', 'Médiflux', 'PS 50', 'Biomédical', 'A012', '2401', 40, 2, true, 1450],
  ['BM-01003', 'Pousse-seringue', 'Médiflux', 'PS 50', 'Biomédical', '', '3105', 10, 2, true, 1520],
  ['BM-02001', 'Défibrillateur', 'Cardiane', 'D3', 'Biomédical', 'A020', '2401', 61, 2, true, 3900],
  ['BM-03001', 'Moniteur multiparamétrique', 'Vitalis', 'M12', 'Biomédical', '', '3105', 28, 2, true, 5200],
  ['BM-04001', 'Lit médicalisé', 'Reposa', 'L200', 'Biomédical', '', '1101', 75, 0, false, 1900],
  ['BM-05001', 'Échographe', 'Sonalis', 'E7', 'Biomédical', 'A118', '1101', 14, 1, true, 48000],
  ['ST-00001', 'Groupe électrogène', 'Énergis', 'GE 400', 'Services techniques', 'B003', '', 110, 2, true, 86000],
  ['ST-00010', 'Ascenseur', 'Monteo', 'Charge 1600', 'Services techniques', '', '', 180, 1, true, 74000],
  ['ST-00020', "Centrale de traitement d'air", 'Aerolis', 'CTA 12', 'Services techniques', 'B003', '', 90, 1, false, 32000],
];

function chargerEquipements(equipe, ufId) {
  const jour = aujourdhui();
  const il = (mois) => ajouterPeriode(jour, -mois, 'mois');
  const dans = (jours) => ajouterPeriode(jour, jours, 'jour');
  const ids = {};
  for (const [inventaire, type, marque, modele, eq, porte, uf, mois, criticite, obligation, prix] of EQUIPEMENTS) {
    const biomed = eq === 'Biomédical';
    ids[inventaire] = enregistrerEquipement(biomed ? 'biomedical' : 'electricien', {
      inventaire, type, marque, modele, equipeId: equipe[eq], numeroSerie: `DEMO-${inventaire.slice(-5)}`, criticite, obligation, prix, fournisseur: marque,
      lieu: inventaire === 'ST-00010' ? 'Hall principal, face à l\'accueil' : porte, ufId: uf ? ufId(uf) : 0, miseEnService: il(mois), garantieFin: ajouterPeriode(il(mois), 24, 'mois'),
    });
  }
  const typeDe = (inventaire) => ouvrirDb().prepare('SELECT type_id FROM materiels WHERE id = ?').get(ids[inventaire]).type_id;
  const prevoir = (login, inventaire, plan) => creerPlan(login, { typeId: typeDe(inventaire), ...plan });
  const controle = prevoir('biomedical', 'BM-01001', { libelle: 'Contrôle qualité annuel', nature: 'controle', tousLes: 12, unite: 'mois', reglementaire: true, premiere: dans(18), consignes: '1. État général et propreté.\n2. Autonomie de la batterie.\n3. Débit à 5 et 50 ml/h.\n4. Alarmes : occlusion, fin de seringue, batterie.' });
  prevoir('biomedical', 'BM-02001', { libelle: 'Contrôle qualité annuel', nature: 'controle', tousLes: 12, unite: 'mois', reglementaire: true, premiere: dans(-12) });
  prevoir('biomedical', 'BM-03001', { libelle: 'Entretien préventif', tousLes: 24, unite: 'mois', reglementaire: true, premiere: dans(75) });
  prevoir('biomedical', 'BM-04001', { libelle: 'Contrôle des freins et des barrières', tousLes: 12, unite: 'mois', premiere: dans(24) });
  const essai = prevoir('electricien', 'ST-00001', { libelle: 'Essai en charge', nature: 'controle', tousLes: 1, unite: 'mois', reglementaire: true, premiere: dans(-3), consignes: '1. Niveaux et fuites.\n2. Démarrage sur coupure.\n3. Trente minutes en charge.\n4. Relever le compteur.' });
  const visite = prevoir('electricien', 'ST-00010', { libelle: 'Visite de la société', tousLes: 6, unite: 'semaine', reglementaire: true, premiere: dans(9) });
  const filtres = prevoir('electricien', 'ST-00020', { libelle: 'Changement des filtres', tousLes: 3, unite: 'mois', premiere: dans(20) });

  faireEntretiens('biomedical', [`${controle}-${ids['BM-01001']}`, `${controle}-${ids['BM-01002']}`], { faitLe: ajouterPeriode(jour, -345, 'jour'), resultat: 'conforme', texte: 'Débit et alarmes vérifiés, batterie correcte.', piece: { tampon: PNG_MINIMAL, nom: 'rapport-controle.png' } });
  faireEntretiens('electricien', [`${essai}-${ids['ST-00001']}`], { faitLe: ajouterPeriode(jour, -34, 'jour'), resultat: 'reserve', texte: 'Démarrage en 8 secondes. Durite d\'eau à surveiller.' });
  // Une année d'entretiens faits, presque tous à temps.
  const passe = (inventaire, planId, ilYA, retard, ligne) => consigner('electricien', ids[inventaire], {
    planId, faitLe: ajouterPeriode(jour, -ilYA, 'jour'), prevuLe: ajouterPeriode(jour, -ilYA - retard, 'jour'), trace: false, ...ligne,
  });
  for (let k = 2; k <= 11; k += 1) passe('ST-00001', essai, 4 + 30 * k, k === 6 ? 9 : 0, { nature: 'controle', resultat: 'conforme', texte: 'Démarrage sur coupure, trente minutes en charge.', minutes: 50 });
  for (let k = 1; k <= 8; k += 1) passe('ST-00010', visite, 33 + 42 * (k - 1), k % 4 === 0 ? 5 : 0, { intervenant: 'Monteo', texte: 'Visite périodique, câbles et freins contrôlés.' });
  for (let k = 1; k <= 3; k += 1) passe('ST-00020', filtres, 71 + 91 * (k - 1), k === 2 ? 12 : -2, { texte: 'Filtres remplacés.', minutes: 90, cout: '76' });
  consigner('electricien', ids['ST-00001'], { nature: 'reparation', faitLe: il(4), texte: 'Batterie de démarrage remplacée.', cout: '310', minutes: 75 });
  consigner('biomedical', ids['BM-02001'], { nature: 'reparation', faitLe: il(2), texte: 'Batterie remplacée, essai conforme.', cout: '189,50', minutes: 40 });
  consigner('biomedical', ids['BM-04001'], { nature: 'reparation', faitLe: il(5), texte: 'Télécommande remplacée.', cout: '64', minutes: 30 });
  changerService('biomedical', ids['BM-04001'], { etat: 'reparation', motif: 'Barrière droite qui ne se verrouille plus.' });

  const contrat = (login, e) => enregistrerContrat(login, { preavisJours: 90, ...e });
  const ascenseurs = contrat('electricien', { equipeId: equipe['Services techniques'], libelle: 'Maintenance des ascenseurs', prestataire: 'Monteo', numero: 'ASC-2024-118', telephone: '01 00 00 00 10', debut: il(33), fin: dans(95), montant: '6400', couverture: 'Pièces et main-d\'œuvre, dépannage sous une heure si quelqu\'un est bloqué.' });
  couvrir('electricien', ascenseurs, 'ST-00010');
  const imagerie = contrat('biomedical', { equipeId: equipe['Biomédical'], libelle: 'Contrat tous risques défibrillateurs', prestataire: 'Cardiane', numero: 'C-7781', telephone: '01 00 00 00 20', debut: il(8), fin: dans(480), montant: '1180', couverture: 'Pièces, main-d\'œuvre et prêt d\'un appareil.' });
  couvrir('biomedical', imagerie, 'BM-02001');
  // Les imprimantes sont confiées aux services et entretenues par l'informatique : un seul parc, deux regards.
  reglerType('admin', ouvrirDb().prepare("SELECT id FROM types_materiel WHERE libelle = 'Imprimante'").get().id, { equipeId: equipe.Informatique, attribuable: true });

  const batterie = enregistrerPiece('biomedical', { equipeId: equipe['Biomédical'], reference: 'BAT-PS50', libelle: 'Batterie de pousse-seringue PS 50', quantite: '4', seuil: '2', emplacement: 'Atelier, étagère 1', prix: '38,50' });
  sortirPiece('biomedical', batterie, { quantite: 2, equipes: [equipe['Biomédical']], materielId: ids['BM-01001'] });
  enregistrerPiece('electricien', { equipeId: equipe['Services techniques'], reference: 'GACHE-12V', libelle: 'Gâche électrique 12 V', quantite: '6', seuil: '2', emplacement: 'B003, étagère 2', prix: '24,90' });
  enregistrerPiece('electricien', { equipeId: equipe['Services techniques'], reference: 'FILTRE-F7', libelle: 'Filtre à air F7', quantite: '1', seuil: '4', emplacement: 'B003, au sol', prix: '19' });
}

export function chargerDemo() {
  const db = ouvrirDb();
  if (db.prepare('SELECT COUNT(*) n FROM utilisateurs').get().n > 0) {
    console.log('La base contient déjà des comptes : démonstration non chargée.');
    return;
  }

  const insCat = db.prepare('INSERT OR IGNORE INTO categories (libelle, ordre) VALUES (?, ?)');
  for (const [libelle, ordre] of CATEGORIES) insCat.run(libelle, ordre);
  const catId = (l) => db.prepare('SELECT id FROM categories WHERE libelle = ?').get(l).id;

  const insApp = db.prepare('INSERT OR IGNORE INTO applications (code, libelle, categorie_id, profils) VALUES (?, ?, ?, ?)');
  for (const [code, libelle, cat] of APPLICATIONS) insApp.run(code, libelle, catId(cat), PROFILS[code]?.join('\n') ?? null);
  const appId = (code) => db.prepare('SELECT id FROM applications WHERE code = ?').get(code).id;

  const insUf = db.prepare('INSERT OR IGNORE INTO ufs (code, libelle) VALUES (?, ?)');
  for (const [code, libelle] of UFS) insUf.run(code, libelle);
  const ufId = (code) => db.prepare('SELECT id FROM ufs WHERE code = ?').get(code).id;

  const insSite = db.prepare('INSERT OR IGNORE INTO sites (nom) VALUES (?)');
  for (const s of SITES) insSite.run(s);
  const siteId = (nom) => db.prepare('SELECT id FROM sites WHERE nom = ?').get(nom).id;

  const insU = db.prepare(
    'INSERT INTO utilisateurs (login, nom, role, sel, hash_mdp, matricule, email) VALUES (?, ?, ?, ?, ?, ?, ?)',
  );
  for (const [login, nom, role, matricule, email] of COMPTES) {
    const { sel, hash } = hacherMotDePasse(MOT_DE_PASSE_DEMO);
    insU.run(login, nom, role, sel, hash, matricule, email);
  }
  // Le référent de démonstration couvre la GAM et les archives.
  const insRef = db.prepare('INSERT OR IGNORE INTO referent_applications (login, application_id) VALUES (?, ?)');
  insRef.run('referent', appId('GAM'));
  insRef.run('referent', appId('ARCHIVES'));

  const insPack = db.prepare('INSERT INTO packs (nom, description, destinataire) VALUES (?, ?, ?)');
  const insPE = db.prepare('INSERT OR IGNORE INTO pack_elements (pack_id, application_id, role) VALUES (?, ?, ?)');
  for (const p of PACKS) {
    const pid = Number(insPack.run(p.nom, p.description, 'dsi@exemple.fr').lastInsertRowid);
    for (const [code, role] of p.elements) insPE.run(pid, appId(code), role);
  }

  setRoutage('admin', catId('Gestion administrative'), 'support.gam@exemple.fr');
  setRoutage('admin', catId('Dossier patient et soins'), 'support.dpi@exemple.fr');

  // Quelques habilitations à différents stades, avec des preuves factices.
  const h1 = creerHabilitation('agent', {
    agent: { matricule: 'E45678', nom: 'Petit', prenom: 'Claire', email: 'claire.petit@exemple.fr' },
    applicationId: appId('GAM'), role: 'Gestionnaire admissions', ufIds: [ufId('9001')],
    siteId: siteId('Site principal'), demandeur: 'E45678 Claire Petit', commentaire: 'Prise de poste au bureau des entrées.',
  });
  ajouterPreuve('agent', h1.id, { tampon: mailFactice('Demande accès GAM pour Claire Petit', 'Bonjour, merci d\'ouvrir un profil gestionnaire admissions à Claire Petit (E45678), qui prend son poste au bureau des entrées le 2 juin.'), nom: 'demande-acces-gam.eml' });
  changerStatut('referent', h1.id, 'valider');
  ajouterPreuve('referent', h1.id, { tampon: PNG_MINIMAL, nom: 'validation-responsable.png' });
  changerStatut('referent', h1.id, 'executer');

  const h2 = creerHabilitation('agent', {
    agent: { matricule: 'E45678', nom: 'Petit', prenom: 'Claire', email: 'claire.petit@exemple.fr' },
    applicationId: appId('ARCHIVES'), role: 'Consultation', ufIds: [ufId('9001')], demandeur: 'E45678 Claire Petit',
  });
  changerStatut('referent', h2.id, 'valider');

  const h3 = creerHabilitation('referent', {
    agent: { matricule: 'E30112', nom: 'Moreau', prenom: 'Julien', email: 'julien.moreau@exemple.fr' },
    applicationId: appId('DPI'), role: 'Soignant', ufIds: [ufId('2401')], siteId: siteId('Site principal'),
    demandeur: 'R0001 Pierre Durand', pourAutrui: true, commentaire: 'Infirmier arrivant aux urgences.',
  });
  ajouterPreuve('referent', h3.id, { tampon: mailFactice('Arrivée Julien Moreau aux urgences', 'Merci d\'ouvrir le DPI en profil soignant sur l\'UF 2401 pour Julien Moreau (E30112).'), nom: 'demande-dpi-moreau.eml' });
  changerStatut('admin', h3.id, 'valider');
  changerStatut('admin', h3.id, 'executer');

  const h4 = creerHabilitation('referent', {
    agent: { matricule: 'E30112', nom: 'Moreau', prenom: 'Julien' },
    applicationId: appId('PRESCRIPTION'), role: 'Administration', ufIds: [ufId('2401')], demandeur: 'R0001 Pierre Durand', pourAutrui: true,
  });
  changerStatut('admin', h4.id, 'executer');

  const h5 = creerHabilitation('admin', {
    agent: { matricule: 'E20987', nom: 'Lefevre', prenom: 'Anne', email: 'anne.lefevre@exemple.fr' },
    applicationId: appId('GEF'), role: 'Engagement des dépenses', ufLibre: 'Direction des achats',
    demandeur: 'A0001 Sophie Martin', pourAutrui: true, dateDemande: '2025-11-03',
  });
  changerStatut('admin', h5.id, 'valider');
  changerStatut('admin', h5.id, 'executer');
  changerStatut('admin', h5.id, 'revoquer', { motif: 'Mutation vers un autre établissement le 31/03/2026' });

  creerHabilitation('agent', {
    agent: { matricule: 'E51230', nom: 'Garcia', prenom: 'Nadia' },
    applicationId: appId('PACS'), role: 'Lecture des examens', ufIds: [ufId('1203')], demandeur: 'E45678 Claire Petit', pourAutrui: true,
  });
  creerHabilitation('agent', {
    agent: { matricule: 'E51230', nom: 'Garcia', prenom: 'Nadia' },
    applicationId: appId('VPN'), role: 'Accès distant standard', demandeur: 'E45678 Claire Petit', pourAutrui: true,
    commentaire: 'Télétravail un jour par semaine.',
  });

  // Une fermeture demandée par un cadre : l'accès reste ouvert tant qu'un
  // référent n'a pas agi, et la demande attend dans la file de traitement.
  demanderRetrait('agent', h1.id, {
    motif: 'Mutation de l\'agent au service des admissions programmées le 30/06.',
    demandeur: 'R0001 Pierre Durand',
  });
  assigner('admin', h1.id, 'referent');

  // Une demande refusée : elle quitte la file sans jamais devenir un accès.
  const h6 = creerHabilitation('agent', {
    agent: { matricule: 'E51230', nom: 'Garcia', prenom: 'Nadia' },
    applicationId: appId('GEF'), role: 'Engagement des dépenses',
    demandeur: 'E45678 Claire Petit', pourAutrui: true,
  });
  changerStatut('admin', h6.id, 'refuser', { motif: 'Profil réservé à la direction des achats.' });

  // Une campagne en cours : c'est ce qu'un auditeur demande après le registre.
  const campagne = ouvrirCampagne('admin', {
    libelle: `Revue annuelle des accès ${new Date().getFullYear()}`,
    echeance: new Date(Date.now() + 30 * 86400000).toISOString().slice(0, 10),
  });
  // Le référent ne couvre pas le dossier patient : l'administratrice y statue.
  decider('admin', campagne.id, h3.id, 'maintenue');

  chargerMateriel(ufId, siteId);
  chargerInterventions(ufId, siteId);

  console.log('Démonstration chargée. Comptes : admin, referent, materiel, technicien, electricien, biomedical, controleur, agent');
  console.log(`Mot de passe commun : ${MOT_DE_PASSE_DEMO}`);
}
