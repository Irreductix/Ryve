# Ryve

![Ryve : accès, matériel, pannes et maintenance au même endroit, pour les établissements publics de santé](site/captures/banniere.png)

**Le guichet des demandes d'un hôpital, et le registre qui va avec.** Un accès à
un logiciel, un écran, une fuite au plafond, un pousse-seringue qui sonne :
l'agent le dit une fois, au même endroit, et la bonne équipe le reçoit. Tout ce
qui a été fait reste écrit, avec la preuve, pour le jour où un auditeur ou un
inspecteur le demande.

Logiciel libre (EUPL-1.2), installé sur votre réseau, sans aucun service
extérieur ni aucune donnée patient. Présentation en ligne :
<https://ryve.irreductix.fr/>.

> **Version 0.8, avant la 1.0.** Ryve se teste et s'installe, mais aucun
> établissement ne l'utilise encore en production à notre connaissance.
> Commencez par une équipe, à côté de l'outil actuel, et dites-nous ce qui coince.

## Pour l'agent : une phrase suffit

Il écrit ce qui se passe avec ses mots, ou choisit entre deux portes : quelque
chose ne marche pas, ou j'ai besoin de quelque chose. Pas de catégorie à deviner,
pas de service à connaître.

![Accueil d'un agent : une phrase à écrire, deux portes, et l'avancement de ses demandes](site/captures/agent.png)

Le nom du poste, son adresse et l'endroit sont remplis d'avance quand Ryve les
connaît. Un appareil ou une porte qui porte un code QR se signale en le scannant,
avec n'importe quel téléphone relié au réseau, ou au clavier avec son numéro.

![Signaler une panne : l'ordinateur est reconnu, le lieu et le téléphone sont déjà remplis](site/captures/panne.png)

## Pour les équipes : où aller, qui demander, sur quoi

Informatique, services techniques, biomédical : chaque équipe a sa file et ne
voit que la sienne. Le danger passe devant. L'agent est prévenu à chaque étape et
peut rouvrir pendant trente jours.

![Une panne à traiter : l'endroit, la personne à demander sur place et le poste, puis les gestes possibles](site/captures/traitement.png)

Chaque appareil a sa fiche : où il est, qui appeler, son prochain entretien, et
un registre de maintenance où rien ne s'efface. Contrats, pièces détachées et
étiquettes sont au même endroit.

![Fiche d'un pousse-seringue : sa place, qui appeler, la date du prochain contrôle et le registre](site/captures/equipement.png)

Vous venez d'un autre outil ? Son export Excel ou CSV se dépose tel quel. Ryve
montre ce qu'il a compris et rien ne s'écrit avant votre accord. L'import avance
en arrière-plan, pendant que les autres travaillent.

![Vérifier avant d'importer : ce qui sera ajouté, ce qui est refusé, et la colonne lue pour chaque information](site/captures/import.png)

## Pour qui pilote : ce qui attend, et ce qui revient

Délai de prise en charge et de réparation, appareils qui retombent en panne,
entretiens tenus à la date prévue, coût par type d'équipement, durée pendant
laquelle l'accès d'un agent parti est resté ouvert. Chaque équipe lit ses
chiffres, la direction lit tout, et chaque tableau s'exporte.

![Indicateurs des pannes : ce qui est en cours, délais médians et délais selon la gravité](site/captures/indicateurs.png)

## Pour l'audit : la preuve, sans la chercher

Qui a obtenu quel accès, quand, à la demande de qui, sur la base de quelle pièce.
L'auditeur transmet ses matricules, le dossier sort en une archive. Le journal
est chaîné, toute retouche s'y voit. Une revue périodique fait confirmer ou
retirer chaque accès par son référent.

![Revue périodique : avancement par application et accès à confirmer ou à retirer](site/captures/revue.png)

## Ce que fait Ryve

| | |
|---|---|
| **Demander** | accès et matériel en une saisie, pour soi ou un collègue, accès temporaires, packs « nouvel arrivant » |
| **Signaler** | une panne, des travaux, une perte, un vol ou un départ |
| **Traiter** | une file par équipe, validation par le référent de l'application, accord du cadre en option, suppléance, relances |
| **Équiper** | qui détient quel matériel, depuis quand, ce qu'il remplace, ce qui est à récupérer |
| **Entretenir** | parc biomédical et technique, contrôles périodiques, registre de maintenance, contrats, pièces, étiquettes à code QR |
| **Fermer** | un départ signalé, ou détecté par l'annuaire ou un fichier RH, demande la fermeture de chaque accès et le retour du matériel |
| **Mesurer** | délais, retards, pannes à répétition, coûts, sur trois, six ou douze mois |
| **Prouver** | pièces empreintées en SHA-256, journal chaîné et ancré hors de la base, rapprochement avec les comptes réels, dossier d'audit |

Rien n'oblige à tout ouvrir : ce qui n'est pas configuré n'apparaît pas. Un
établissement peut commencer par les accès, un autre par la maintenance. Chaque
fonction est décrite dans [docs/FONCTIONS.md](docs/FONCTIONS.md).

## Ce qu'il ne fait pas

- **Pas de connexion automatique avec la session Windows, et c'est voulu.** Dans
  un service, un poste reste souvent ouvert au nom de quelqu'un d'autre. Ryve
  demande le mot de passe, rappelle au nom de qui part la demande, et se
  déconnecte seul après un quart d'heure sans un geste.
- Il ne crée pas les comptes dans vos logiciels métier : il trace les décisions,
  l'exécution reste à la DSI.
- Il ne dit pas à quelles règles un appareil est soumis. C'est l'ingénieur
  biomédical ou le responsable technique qui le déclare, avec la fréquence.
- Il ne passe pas les commandes, ne suit pas les factures et ne prend pas la main
  sur les postes à distance.
- Il traite des données d'agents (matricule, nom, courriel professionnel), à
  inscrire au registre des traitements : la fiche est prête dans
  [docs/RGPD.md](docs/RGPD.md).

## Essayer en cinq minutes

Il faut [Node.js](https://nodejs.org) 22.13 ou plus récent (24 LTS conseillé).
Ni base de données à installer, ni compilateur.

```bash
git clone https://github.com/Irreductix/Ryve.git
cd Ryve
npm install
npm run demo      # un hôpital fictif, avec un an d'historique
npm start         # http://127.0.0.1:3000
```

Huit comptes, mot de passe commun `demo-ryve` :

| Identifiant | Rôle | À regarder |
|---|---|---|
| `agent` | Agent d'un service | l'accueil, une panne, une demande d'accès |
| `technicien` | Équipe informatique | les pannes, avec le poste, son adresse et son inventaire |
| `biomedical` | Équipe biomédicale | le parc, un contrôle en retard, un contrat, une pièce, l'import |
| `electricien` | Services techniques | les mêmes écrans, sans rien voir des ordinateurs |
| `materiel` | Gestionnaire du matériel | remettre, remplacer, récupérer |
| `referent` | Référent applicatif | sa file, limitée à ses applications |
| `controleur` | Contrôleur | le registre, le journal, les indicateurs, le dossier de preuves, sans rien modifier |
| `admin` | Administrateur | tout, y compris le catalogue et les comptes |

## Installer pour de vrai

Chaque [version publiée](https://github.com/Irreductix/Ryve/releases) fournit un
installateur Windows, une archive Linux avec service systemd et une image Docker.
L'installateur et l'archive n'ont besoin ni d'internet ni de `npm` sur le
serveur. Un seul serveur suffit : la base est un fichier SQLite, sauvegardé en une
commande. L'identification se fait par l'Active Directory ou par des comptes
locaux. Nom, couleur et logo de l'établissement se règlent sans toucher au code
([public/README.md](public/README.md)).

| Vous cherchez | Lisez |
|---|---|
| à installer | [INSTALLATION](docs/INSTALLATION.md), puis [DEPLOIEMENT](docs/DEPLOIEMENT.md) (HTTPS, Active Directory, courriels, sauvegardes) |
| à remplacer votre outil de maintenance | [DEPLOIEMENT](docs/DEPLOIEMENT.md#remplacer-loutil-de-maintenance) |
| les réponses pour un RSSI | [RSSI](docs/RSSI.md) et [SECURITY](SECURITY.md) |
| à préparer un audit | [AUDIT](docs/AUDIT.md) |
| la fiche pour le DPO | [RGPD](docs/RGPD.md) |
| à reconnaître et inventorier les postes | [POSTES](docs/POSTES.md) |
| à relier GLPI ou la supervision | [API](docs/API.md) |
| les commandes du serveur | [COMMANDES](docs/COMMANDES.md) |
| comment c'est fait | [ARCHITECTURE](docs/ARCHITECTURE.md) |
| l'accessibilité | [ACCESSIBILITE](docs/ACCESSIBILITE.md) |

Ryve s'appelait Registris jusqu'à la version 0.5.2. Une installation existante se
met à jour sur place.

## Contribuer

Ce qui manque le plus : des établissements qui essaient, et qui disent ce qui ne
colle pas à leur quotidien. Pour les retours, les corrections et la
documentation, voir [CONTRIBUTING.md](CONTRIBUTING.md). Ne joignez jamais de
données réelles à un ticket. L'historique des versions est dans
[CHANGELOG.md](CHANGELOG.md), et l'équipe répond à <contact@irreductix.fr>.

Code publié sous [licence publique de l'Union européenne EUPL-1.2](LICENSE).
