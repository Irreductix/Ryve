# Protection des données

Ce document aide l'établissement à inscrire Ryve à son registre des
activités de traitement et à en fixer les règles avec son délégué à la
protection des données (DPO). Il décrit ce que fait le logiciel ; les choix
qui reviennent à l'établissement sont signalés comme tels. Ce n'est pas un avis
juridique.

## Fiche pour le registre des traitements

| Rubrique | Contenu |
|---|---|
| Nom du traitement | Gestion et preuve des habilitations aux applications du système d'information, suivi du matériel confié aux agents, demandes d'intervention technique et maintenance des équipements |
| Responsable de traitement | L'établissement, représenté par son directeur |
| Finalités | Tracer la demande, la validation, l'ouverture et la fermeture des accès des agents aux applications ; conserver les pièces qui les justifient ; présenter ces preuves aux auditeurs (certification des comptes, contrôle interne) ; revoir périodiquement les accès ; fermer les accès des agents partis ; savoir à qui est confié chaque matériel et le récupérer ; recevoir les pannes et les demandes de travaux et dépêcher la bonne équipe au bon endroit |
| Base légale | Obligation légale de sécurité du traitement (article 32 du RGPD) et mission d'intérêt public de l'établissement (article 6.1.e) ; pour les établissements soumis à la certification des comptes, les diligences qu'elle impose sur les accès |
| Personnes concernées | Agents de l'établissement, stagiaires, intérimaires, prestataires disposant d'un accès ; utilisateurs de Ryve |
| Données | Identité professionnelle : matricule, nom, prénom, courriel professionnel. Vie professionnelle : unités fonctionnelles, site, profils d'accès demandés et accordés, matériel détenu, rendu ou signalé en panne, perdu ou volé, dates. Pièces justificatives : courriels de demande, captures, PDF. Journal : actions, horodatage, identifiant de connexion, adresse IP à la connexion. Demandes d'intervention : texte, lieu, téléphone, personne à demander sur place, nom et adresse IP du poste d'où part la demande. Postes de travail : caractéristiques matérielles, adresses, emplacement, sans l'utilisateur connecté ni les logiciels. Registre de maintenance : nom de la personne ou de la société qui est intervenue, temps passé s'il est saisi |
| Données sensibles | Aucune donnée de santé, aucun NIR, aucune donnée au sens de l'article 9 |
| Destinataires | Référents applicatifs pour leurs applications, gestionnaires du matériel pour le parc, équipes techniques pour les demandes de leurs domaines (le nom et l'adresse des postes ne sont montrés qu'aux équipes autorisées), administrateurs de l'outil, contrôle interne, commissaires aux comptes et auditeurs sur le dossier de preuves ; l'agent pour ses propres demandes ; les outils autorisés par un jeton d'API |
| Transferts hors UE | Aucun : l'outil est installé sur un serveur de l'établissement et n'appelle aucun service extérieur |
| Durées de conservation | Voir ci-dessous ; à arrêter par l'établissement |
| Mesures de sécurité | Voir ci-dessous et [SECURITY.md](../SECURITY.md) |

## Durées de conservation

| Données | Durée | Mécanisme |
|---|---|---|
| Accès en cours et leurs pièces | tant que l'accès existe | aucun effacement |
| Identité d'un agent dont tous les accès sont clos et tout le matériel rendu, et ses pièces | `CONSERVATION_ANNEES` après la dernière clôture ou le dernier retour, 5 ans par défaut | `ryve purger` : nom, prénom, courriel et matricule remplacés par « Anonymisé », commentaires effacés, fichiers des pièces supprimés |
| Demandes d'intervention closes | même durée depuis la clôture | `ryve purger` : texte, réponse, échanges, téléphone, personne à demander, nom et adresse du poste effacés ; restent la date, le lieu et le domaine |
| Registre de maintenance d'un équipement | tant que l'équipement sert, puis cinq ans au moins après sa réforme | `ryve purger` : le nom de l'intervenant est effacé ; la date, le travail et le résultat restent |
| Inventaire des postes | jusqu'au retrait du poste | un administrateur retire le poste ; chaque envoi remplace le précédent |
| Comptes de l'annuaire vus à la connexion | même durée depuis la dernière connexion | `ryve purger` |
| Départs détectés traités | même durée | `ryve purger` |
| Sessions | 15 minutes ou 2 heures sans activité selon le rôle, 8 heures au plus | purge automatique toutes les heures |
| Fichiers déposés pour une reprise du parc | jusqu'à l'import, un jour au plus | effacés à l'import, sinon par l'entretien automatique ; la copie de la base qui sert à l'essai est effacée dès la fin de la vérification |
| Journal d'audit | durée de vie de la base | voir la limite ci-dessous |
| Sauvegardes | politique de l'établissement | hors de Ryve |

Le temps passé sur un entretien est facultatif. S'il est utilisé pour suivre
l'activité des techniciens, c'est une autre finalité : l'établissement doit la
déclarer et en informer les personnes et leurs représentants.

La durée par défaut couvre un cycle complet de certification des comptes et
les contrôles de l'exercice suivant. L'établissement la fixe avec son DPO et
son commissaire aux comptes, puis la règle dans la configuration :

```ini
CONSERVATION_ANNEES=5
```

La purge se lance à la main ou par une tâche planifiée, chaque mois par
exemple, de préférence après la sauvegarde de la nuit : aucune installation ne
la planifie d'office. Elle se simule d'abord :

```bash
ryve purger --simuler
ryve purger
```

`ryve` désigne ici `node src/cli.js`, lancé avec la configuration de
l'installation : l'appel exact pour chaque voie est dans la
page [Ligne de commande](COMMANDES.md).

Chaque purge est inscrite au journal d'audit avec son bilan. Une pièce purgée
reste listée dans la fiche avec la mention « supprimée, durée de conservation
atteinte » : on sait qu'elle a existé, on ne peut plus la lire.

**Limite assumée : le journal d'audit n'est pas purgé.** Chaque écriture scelle
la précédente ; en retirer une briserait la preuve de tout ce qui suit. Le
journal garde donc les identifiants de connexion et les matricules cités dans
les détails des opérations. Il n'est lisible que par les administrateurs et le
contrôle. Pour s'en séparer au terme de la durée d'archivage, l'établissement
archive la base entière (`ryve sauvegarder`) et en démarre une nouvelle.

## Droits des personnes

- **Accès** : un agent voit ses demandes dans « Mes demandes ». Pour une
  demande formelle, un référent ou l'administrateur produit la liste de ses
  accès par la recherche d'agent, ou un dossier complet par « Preuves et
  audit ».
- **Rectification** : une identité erronée se corrige aujourd'hui en base par
  la DSI ; les profils et les dates se corrigent dans la fiche par le référent,
  et la correction est tracée.
- **Effacement et opposition** : limités tant que la conservation répond à
  l'obligation de sécurité et de preuve ; l'effacement intervient au terme de
  la durée fixée.
- **Limitation, portabilité** : sans objet pour ce traitement.

## Information des agents

Modèle de mention, à adapter et à diffuser par l'intranet ou la charte
informatique :

> Vos demandes d'accès aux applications de l'établissement, leur validation,
> leur ouverture et leur fermeture sont enregistrées dans le registre des
> habilitations, avec les pièces qui les justifient. Ce registre sert à la
> sécurité du système d'information et aux contrôles des auditeurs. Il est
> conservé [durée] après la fermeture de votre dernier accès. Vous pouvez
> consulter vos demandes dans l'outil et exercer vos droits auprès du délégué à
> la protection des données : [adresse].
>
> Quand vous signalez une panne, le nom et l'adresse réseau de votre poste sont
> joints à la demande pour aider le technicien. Ils ne servent pas à suivre votre
> activité.

## Analyse d'impact

Les lignes directrices européennes et la liste de la CNIL demandent une
analyse d'impact quand un traitement réunit au moins deux critères de risque.
Ryve, seul, n'en réunit a priori aucun de façon franche : pas de donnée
sensible, pas d'évaluation ni de notation des personnes, pas de décision
automatique, pas de croisement avec d'autres fichiers hors du rapprochement
ponctuel qu'un référent déclenche, des personnes concernées qui sont des
agents, pas des personnes vulnérables. Le critère de surveillance systématique
se discute : le journal trace les actions des utilisateurs de l'outil, pas
l'activité des agents dans leurs applications. La décision revient au DPO ;
cette analyse et la présente fiche en sont le point de départ.

## Mesures de sécurité

- Installation sur un serveur de l'établissement, aucun appel sortant, HTTPS.
- Authentification par l'Active Directory, blocage après cinq échecs, sessions
  expirées côté serveur.
- Droits par rôle, référents limités à leurs applications, agents limités à
  leurs propres demandes.
- Journal d'audit chaîné, ancrage externe de sa tête, contrôle quotidien.
- Pièces vérifiées par empreinte, types de fichiers contrôlés à la signature.
- Sauvegarde avec manifeste d'empreintes, restauration contrôlée.
- API en lecture, un jeton révocable par outil ; le jeton d'inventaire ne lit rien.
- Aucune donnée patient attendue. Les zones de texte libre rappellent à l'agent de
  ne jamais nommer un patient : rien ne peut l'empêcher techniquement, un
  technicien qui en voit une la signale à l'administrateur.

## Sous-traitance

Installé par la DSI sur ses serveurs, Ryve n'implique aucun sous-traitant.
Si l'établissement le fait héberger par un tiers, un groupement ou un
infogéreur, ce tiers devient sous-traitant et le contrat doit comporter les
clauses de l'article 28 du RGPD.
