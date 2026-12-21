// Aide : une fiche par rôle, lisible à l'écran et imprimable pour les cadres.

import { config } from '../config.js';
import { exigerAuth, LIBELLES_ROLE } from '../roles.js';
import { equipesDe, interventionsActives } from '../equipes.js';
import { echap, page } from '../ui.js';

const FICHES = [
  {
    role: 'utilisateur',
    titre: 'Agent',
    pour: "Tout agent qui demande un accès, pour lui ou pour un collègue.",
    // La fiche change dès que pannes et travaux passent aussi par Ryve.
    avecInterventions: [
      "Cliquez sur « Nouvelle demande », puis dites ce qui se passe avec vos mots. Ryve trouve la bonne équipe.",
      "Vous préférez choisir ? « Quelque chose ne marche pas » pour une panne, « J'ai besoin de quelque chose » pour le reste.",
      "Votre ordinateur est reconnu tout seul. Si le problème est sur un autre appareil, donnez le numéro de son étiquette.",
      "L'appareil ou la porte porte un code QR ? Scannez-le avec un téléphone : l'appareil et l'endroit sont déjà remplis.",
      "Indiquez l'endroit : bâtiment, étage, porte. Si vous finissez bientôt, dites qui demander sur place.",
      "En cas de danger, téléphonez aussi : le numéro s'affiche quand vous choisissez « Danger ».",
      "« Mes demandes » dit où en est chacune. Si la panne revient, rouvrez la demande au lieu d'en refaire une.",
      "Un accès à un logiciel se demande au même endroit, pour vous ou pour un collègue.",
      "Le poste est partagé ? Vérifiez le nom affiché avant d'envoyer, et déconnectez-vous en partant.",
      "Un collègue quitte le service ? « Signaler un départ » fait fermer tous ses accès et liste le matériel à rendre.",
    ],
    etapes: [
      "Cliquez sur « Nouvelle demande », en haut à droite.",
      "Cochez une ou plusieurs applications. La recherche retrouve une application par son nom.",
      "Cliquez sur « Continuer », puis choisissez le profil voulu. Si vous ne le connaissez pas, choisissez « Je ne sais pas » : le référent choisira.",
      "Pour un collègue, choisissez « Pour un autre agent » et tapez son nom.",
      "Envoyez. Vous êtes prévenu par courriel à chaque étape, et « Mes demandes » dit où en est chacune.",
      "Besoin d'un ordinateur ou d'un écran ? Cochez-le dans l'onglet « Matériel » de la même demande.",
      "Un matériel en panne, perdu ou volé se signale depuis l'accueil, en deux clics.",
      "Un collègue quitte le service ? « Signaler un départ » fait fermer tous ses accès et liste le matériel à rendre.",
    ],
  },
  {
    role: 'technicien',
    titre: 'Technicien',
    pour: "Les membres d'une équipe : informatique, services techniques, biomédical.",
    interventions: true,
    etapes: [
      "« À traiter » montre les demandes de votre équipe. Un danger passe devant, puis ce qui empêche de travailler, puis l'ancienneté.",
      "Cliquez sur « Je m'en occupe » : vos collègues voient que la demande est prise.",
      "Le dossier dit où aller, qui demander sur place si l'agent est parti, et sur quel poste cela se passe.",
      "Pour l'informatique, il donne aussi le nom du poste, son adresse IP et son inventaire.",
      "Une pièce à commander ? Mettez la demande en attente avec le motif : l'agent le lira.",
      "Ce n'est pas pour vous ? Changez le domaine : la demande part à la bonne équipe, sans que l'agent recommence.",
      "Réglé ? Dites en une phrase ce que vous avez fait. L'agent peut rouvrir sa demande si la panne revient.",
      "« Équipements » réunit ce que votre équipe entretient. Chaque fiche dit où est l'appareil, qui appeler, et garde son registre.",
      "« Entretiens » liste ce qui arrive à échéance. Cochez ce qui est fait, joignez le rapport une fois : chaque registre est rempli et la date suivante calculée.",
      "« Contrats » et « Pièces » préviennent avant la fin d'un contrat et quand une pièce va manquer.",
      "Sous la liste des équipements, « Imprimer les étiquettes » prépare les codes QR. En scanner un ouvre la fiche de l'appareil.",
      "« Indicateurs » dit combien de temps les agents attendent, ce qui retombe en panne et ce qui a été tenu à la date prévue.",
    ],
  },
  {
    role: 'referent',
    titre: 'Référent applicatif',
    pour: "La personne qui ouvre et ferme les droits dans une application.",
    etapes: [
      "« À traiter » liste les demandes qui vous attendent, les plus anciennes d'abord.",
      "Ouvrez une demande. Si le profil est « à préciser », choisissez-le d'abord.",
      "Validez, ou refusez avec un motif : l'agent le lira.",
      "Ouvrez l'accès dans l'application, puis cliquez sur « Marquer l'accès ouvert ».",
      "Joignez le mail de demande ou la validation du cadre : c'est la preuve présentée en audit.",
      "Une fermeture est demandée ? Fermez le compte dans l'application, puis cliquez sur « Fermer l'accès ».",
      "« Départs détectés » liste les agents partis qui gardent des accès : confirmez, ou écartez avec un motif.",
      "Avant un congé, déclarez votre absence en haut de page : votre suppléant reçoit vos demandes.",
    ],
  },
  {
    role: 'materiel',
    titre: 'Gestionnaire du matériel',
    pour: "La personne qui remet, remplace et récupère les ordinateurs, écrans et téléphones.",
    etapes: [
      "« À traiter » réunit les demandes, les pannes signalées et le matériel à récupérer.",
      "Pour remettre un matériel, scannez ou tapez son numéro d'inventaire. S'il n'est pas encore au parc, donnez son modèle : il y entre au passage.",
      "Pour un remplacement, l'ancien matériel est repris dans le même geste, avec la raison.",
      "« Matériel » dit ce qui existe, qui le détient et depuis quand. Chaque fiche garde la liste de ses détenteurs.",
      "« Imprimer les étiquettes », sous la liste, prépare les codes à coller, sur planche ou sur rouleau.",
      "Un agent s'en va ? Son matériel arrive dans la file, à récupérer.",
    ],
  },
  {
    role: 'cadre',
    titre: 'Cadre de service',
    pour: "Le responsable d'une unité fonctionnelle, quand certaines applications exigent son accord.",
    etapes: [
      "Une demande qui concerne votre UF apparaît dans « Accords à donner », et un bandeau vous le signale à l'accueil.",
      "Lisez qui demande quoi, puis donnez votre accord, ou refusez avec un motif que l'agent lira.",
      "Une demande que vous déposez vous-même pour votre équipe porte déjà votre accord.",
      "Un accès temporaire ? Indiquez la date de fin dans la demande : la fermeture sera demandée d'elle-même.",
    ],
  },
  {
    role: 'controleur',
    titre: 'Contrôleur, auditeur',
    pour: "Contrôle interne, commissaire aux comptes, DPO : lecture seule.",
    etapes: [
      "« Registre » liste tous les accès, filtrables et exportables en tableur.",
      "« Preuves et audit » produit le dossier de preuves en une archive, avec un manifeste d'empreintes.",
      "« Journal d'audit » montre qui a fait quoi et quand. Toute modification après coup y serait signalée.",
      "« Indicateurs » donne les délais des accès, des pannes et la tenue des entretiens, exportables en tableur.",
      "« Revue périodique » suit la campagne où chaque référent confirme ou retire les accès.",
    ],
  },
  {
    role: 'admin',
    titre: 'Administrateur',
    pour: "La DSI ou la personne qui paramètre l'outil.",
    etapes: [
      "Suivez la « Mise en route » de l'accueil : elle ne montre que ce qui manque aux modules que vous ouvrez.",
      "« Importer un tableur » déclare d'un coup les applications, leurs référents, leurs profils, les unités fonctionnelles et les lieux, depuis Excel ou un CSV.",
      "Dans chaque application, listez les profils proposés aux agents, et cochez « Accord du cadre » si elle l'exige.",
      "« Matériel » ouvre les demandes de matériel : tant qu'aucun type n'est déclaré, rien n'apparaît.",
      "« Pannes et travaux » déclare les équipes et ce que les agents peuvent leur signaler ; « Lieux », les portes à choisir.",
      "« Inventaire des postes » explique comment chaque ordinateur envoie son nom, son adresse et son matériel.",
      "Dans « Unités fonctionnelles », désignez les cadres qui donnent leur accord.",
      "« Départs détectés » compare les accès à un fichier RH ; l'annuaire est interrogé chaque jour.",
      "« API » crée un jeton par outil (GLPI, supervision) qui lit le registre sans pouvoir le modifier.",
      "« Comptes et référents » rattache chaque référent à ses applications.",
      "Les sauvegardes, l'ancrage et les relances se planifient côté serveur : voir le guide de déploiement.",
    ],
  },
];

export function monter(app) {
  app.get('/aide', exigerAuth, (req, res) => {
    const actif = interventionsActives();
    const role = req.session.utilisateur.role === 'utilisateur' && equipesDe(req.session.utilisateur).length ? 'technicien' : req.session.utilisateur.role;
    const fiches = FICHES.filter((f) => !f.interventions || actif).map((f) => (actif && f.avecInterventions ? { ...f, etapes: f.avecInterventions } : f)).sort((a, b) => Number(b.role === role) - Number(a.role === role));
    res.send(
      page(req, 'Aide',
        `<div class="impr"><div class="t">${echap(config.nom)}${config.etablissement ? ` · ${echap(config.etablissement)}` : ''}</div>
          <div class="d">Fiches d'aide par rôle</div></div>
        <p class="aide">Votre rôle : <b>${echap(role === 'technicien' ? 'Technicien' : LIBELLES_ROLE[role] ?? role)}</b>. Votre fiche est la première. Chaque fiche tient sur une page à l'impression.</p>
        <div class="aide-roles">${fiches.map((f) => `<section class="carte${f.role === role ? ' moi' : ''}" aria-labelledby="aide-${f.role}" style="margin:0">
            <h2 id="aide-${f.role}">${echap(f.titre)}</h2>
            <p class="pour">${echap(f.pour)}</p>
            <ol>${f.etapes.map((e) => `<li>${echap(e)}</li>`).join('')}</ol>
          </section>`).join('')}</div>`,
        '<button class="btn btn-ghost" type="button" id="imprimer">Imprimer</button>'
          + `<script nonce="${req.nonce}">document.getElementById('imprimer').addEventListener('click',function(){window.print();});</script>`),
    );
  });
}
