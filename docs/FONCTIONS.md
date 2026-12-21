# Ce que fait Ryve, en détail

Le [README](../README.md) donne la vue d'ensemble. Cette page décrit chaque
fonction.

- **Matériel** : l'agent demande un ordinateur, un écran ou un téléphone dans la
  même saisie que ses accès, et signale en deux clics un appareil en panne,
  cassé, perdu ou volé. Le gestionnaire scanne le numéro d'inventaire de ce
  qu'il remet : un numéro inconnu entre au parc au passage, et l'ancien matériel
  est repris dans le même geste, avec la raison. Chaque fiche dit qui détient
  l'objet, depuis quand, qui l'a eu avant et ce qu'il remplace. Un départ
  signalé liste aussi le matériel à récupérer, et un prêt échu revient seul dans
  la file. Le module reste invisible tant qu'aucun type de matériel n'est
  déclaré dans l'administration.
- **Pannes et travaux** : une seule entrée pour l'informatique, l'électricité,
  l'eau, la menuiserie, le chauffage. L'agent écrit une phrase et Ryve propose la
  bonne équipe, d'après des mots que l'administrateur peut changer. Il peut aussi
  choisir lui-même, entre ce qui ne marche pas et ce dont il a besoin. Le technicien
  voit d'abord où aller, qui demander sur place et sur quel appareil. Il prend la
  demande, la met en attente avec un motif, la passe à une autre équipe ou la
  règle ; l'agent est prévenu à chaque étape et peut la rouvrir pendant trente
  jours. Chaque équipe ne voit que ses demandes.
- **Équipements** : tout ce qu'une équipe entretient, du pousse-seringue à
  l'ascenseur. La fiche dit où est l'appareil, qui appeler (garantie, contrat ou
  personne) et quand il doit être revu. Quand l'agent donne le numéro de
  l'étiquette en signalant une panne, ou scanne son code, l'appareil et sa place sont retrouvés. Un
  type peut être à la fois entretenu par une équipe et confié à des agents, comme
  une imprimante : c'est une seule fiche, vue de deux côtés.
- **Entretiens et contrôles** : on prévoit une fois, pour tout un type, avec une
  fréquence et une marche à suivre. Chaque appareil a sa date, un nouveau en
  hérite dès son arrivée, et les dates peuvent être étalées sur plusieurs mois.
  On coche ce qui est fait, on écrit un compte rendu, et la prochaine date se
  calcule. Dans une tournée, un contrôle non conforme met l'appareil à l'arrêt,
  sauf si l'on décoche la case ; ailleurs, sa fiche alerte tant qu'il reste en
  service. Les appareils soumis à une obligation sans rien de prévu sont comptés
  à part.
- **Registre de maintenance** : une ligne par entretien, contrôle ou réparation,
  avec la date, l'intervenant, le résultat et le rapport joint. Une ligne ne se
  modifie ni ne s'efface : une erreur se corrige par une nouvelle ligne. Régler
  une panne y écrit la réponse du technicien. Il s'imprime pour une inspection,
  et reste après la réforme.
- **Contrats et pièces** : un contrat couvre des appareils et prévient avant la
  date limite de préavis. Une pièce a une rangée, une quantité et un seuil ; elle
  se sort du stock depuis la demande, et la fiche de l'appareil la garde.
- **Reprise d'un autre outil** : parc, historique, contrats et pièces, depuis un
  classeur Excel ou un CSV, d'où qu'il vienne. Ryve reconnaît les colonnes à leur
  titre, même sous une ligne d'en-tête décorative, et laisse choisir les autres
  dans une liste, avec un exemple de contenu. L'écran dit ce qui serait ajouté,
  mis à jour ou refusé, et pourquoi. Une périodicité se lit en mots ou en
  chiffres : « annuelle », « 6 mois », « tous les 2 ans ». Renvoyer un fichier met
  à jour ce qu'il contient, sans toucher au reste. Un gros fichier s'importe en
  arrière-plan : on suit l'avancement ou on quitte la page, et personne n'attend.
- **Étiquettes et codes QR** : pour les équipements, le matériel confié et les
  portes. On imprime la liste filtrée, quelques numéros collés, ou un seul
  appareil. Le code contient l'adresse de la fiche, pour un téléphone, ou le
  numéro seul, pour une douchette. Selon qui scanne, Ryve ouvre la fiche, ou un
  signalement où l'appareil et le lieu sont déjà remplis. Une porte scannée par un
  technicien montre les demandes et les équipements de ce lieu.
- **Indicateurs des équipes** : pour les pannes et les travaux, le temps avant que
  quelqu'un s'en occupe et avant que ce soit réglé, selon la gravité dite par
  l'agent et selon le domaine, avec les réouvertures. Les appareils tombés en panne
  deux fois et les endroits qui reviennent sont nommés. Pour l'entretien, la part
  faite à la date prévue : un retard compte tant qu'il n'est pas rattrapé, sans
  quoi ne plus rien faire améliorerait le chiffre. Et ce que coûte chaque type, en
  temps, en interventions et en pièces. Une équipe lit les siens, l'administrateur
  et le contrôleur ceux de toutes. Les délais comptent les nuits et les week-ends :
  c'est ce que l'agent a attendu.
- **Point de la semaine** : un courriel par équipe, avec ses retards, ses
  contrats à décider et ses pièces à commander. Aucun quand il n'y a rien à dire.
- **Lieux** : le plan des locaux, porte par porte, importé d'un tableur ou saisi.
  Chaque lieu peut porter un repère en clair, « après les ascenseurs, à gauche ».
  Sans plan, l'agent écrit l'endroit à la main, et l'administrateur le met au plan
  en un geste : les demandes passées suivent.
- **Postes de travail** : nom, adresse IP et inventaire arrivent avec la demande,
  sans que l'agent relève quoi que ce soit ([docs/POSTES.md](POSTES.md)).
- **Bibliothèque de logiciels** : plutôt qu'une page blanche, une liste des
  logiciels couramment rencontrés en établissement de santé, rangés par fonction
  (identité et mouvements, dossier patient, laboratoire, imagerie, pharmacie,
  gestion financière, ressources humaines, socle technique). La DSI coche ceux
  qu'elle a, les catégories se créent avec les applications, et le reste s'ajoute
  à la main. La liste est indicative et se corrige par une contribution au dépôt.
  Les logos n'y sont pas : ce sont des marques, que ce dépôt ne peut pas
  rediffuser. Chaque établissement dépose le sien s'il l'a, sinon l'outil affiche
  un monogramme dont la teinte est dérivée du code de l'application.
- **Demande multiple** : on coche plusieurs applications au catalogue et on
  dépose une seule demande, avec un profil par application. Ce qui est groupé,
  c'est le geste : chaque accès garde ensuite son référent et son cycle de vie.
- **Départ d'un agent** : le cadre qui constate un départ saisit un matricule,
  et l'outil ouvre une demande de fermeture sur chacun des accès encore ouverts.
  Il n'a pas besoin de lire le registre, et n'apprend rien de ce qu'il ignorait :
  il reçoit un décompte, jamais la liste des accès.
- **Demandes d'habilitation** : un agent choisit l'application au catalogue,
  précise le profil demandé, les UF concernées, pour lui-même ou pour un
  collègue, et joint dans le même geste le courriel reçu ou une capture d'écran.
  Un pack « nouvel arrivant » dépose d'un coup tous les accès d'un poste.
- **Cycle de vie tracé** : demandée, validée, exécutée, révoquée, refusée. Chaque
  transition porte une date et un acteur ; les référents n'agissent que sur
  leurs applications. Un refus est motivé, le motif part au demandeur, et la
  demande quitte la file sans jamais devenir un accès : refusée n'est pas révoquée.
- **Demande de fermeture** : un cadre qui constate un départ, une mutation ou une
  fin de mission demande la fermeture d'un accès depuis sa fiche. La demande
  entre dans la file de traitement, mais **l'accès reste ouvert** tant qu'un
  référent de l'application ne l'a pas fermé, car c'est la vérité que doit dire
  le registre. Le référent ferme, ou refuse en motivant.
- **Prise en charge** : chaque demande de la file porte le nom de qui la traite.
  Un référent se l'attribue ou la confie à un pair de la même application, et
  filtre sa file sur « à moi » ou « sans traitant ».
- **Accès temporaires** : stagiaires, intérimaires, remplaçants. Une date de fin
  sur la demande, et la fermeture est demandée d'elle-même au référent à
  l'échéance. Le registre les regroupe dans un onglet.
- **Départs détectés** : chaque jour, les comptes désactivés dans l'Active
  Directory ; à la demande, un fichier RH des sorties ou des présents. L'outil
  signale les agents qui gardent des accès ouverts ; un référent confirme, et
  la fermeture de tous leurs accès est demandée.
- **Accord du cadre, en option** : pour les applications qui l'exigent, le
  responsable de l'UF donne son accord avant que le référent n'agisse. Un accord
  obtenu par courriel s'enregistre aussi, avec qui et comment.
- **Suppléance** : pendant l'absence d'un référent, un autre reçoit son
  périmètre, sans reconnexion, jusqu'à la date de fin.
- **API** : GLPI ou la supervision lisent la file et les accès d'un agent avec un
  jeton révocable ; un autre type de jeton sert aux postes à déposer leur
  inventaire ([docs/API.md](API.md)).
- **Coffre à preuves** : on joint le courriel de la demande (.msg, .eml), la
  capture de la validation, le PDF signé. Chaque pièce est empreintée (SHA-256)
  au dépôt ; l'outil peut prouver à tout moment qu'elle n'a pas bougé.
- **Boîte de traitement** : la file à gauche, le dossier complet à droite. On
  valide, on exécute, on refuse, on ferme et on joint les pièces sans changer de
  page, et le manque de preuve est signalé **avant** le bouton de validation.
  Ouvertures et fermetures demandées attendent dans la même file.
- **Registre trié, filtré, paginé** : une ligne par habilitation, un clic sur
  une colonne pour trier, des onglets pour isoler ce qui attend ou ce qui n'a
  aucune pièce. Le même filtrage s'exporte en CSV (point-virgule et UTF-8 avec
  BOM : le fichier s'ouvre directement dans Excel), et l'export est tracé au
  journal.
- **Recherche par agent** : matricule ou nom, et l'on voit tous ses accès, leur
  statut, leurs dates et leurs preuves.
- **Fiche imprimable** : la fiche d'une habilitation s'imprime en dossier de
  preuve, avec l'empreinte SHA-256 complète de chaque pièce et la chaîne des
  écritures, sans les boutons ni la navigation.
- **Revue périodique** : une campagne fige les accès actifs, chaque référent
  statue sur ses applications (maintenir ou retirer, avec motif), et le rapport
  final dit aussi ce qui n'a jamais été revu. Un retrait révoque réellement
  l'habilitation. C'est ce qu'un auditeur demande juste après le registre.
- **Relances** : ce qui attend depuis plus d'une semaine est marqué « en retard »
  dans la file, compté au tableau de bord, et relancé par courriel auprès de qui
  tient la demande, ou de l'adresse de routage si personne ne l'a prise
  (`ryve relancer`, à planifier). Une demande oubliée dans l'outil ne vaut
  pas mieux qu'un mail oublié dans une boîte.
- **Rapprochement avec les applications** : on dépose l'extraction des comptes
  d'un logiciel, quel qu'il soit, on indique quelle colonne contient le
  matricule, et l'outil confronte l'extraction au registre. Cinq constats, du
  plus grave au plus anodin : révoqué au registre mais toujours présent dans
  l'application, compte non déclaré, accès déclaré mais introuvable, ouverture
  non enregistrée, concordant. Chaque écart se solde en un clic par le référent
  (régulariser, révoquer, marquer exécutée, noter la fermeture), et tout renvoie
  à l'extraction d'origine, conservée avec son empreinte. C'est la seule réponse
  à la question « et les accès que personne n'a déclarés ? ».
- **Reprise de l'existant** : au premier rapprochement, les comptes qui
  existaient avant le registre entrent d'un coup, comme accès ouverts sans
  pièce, avec la référence de l'extraction. La première revue périodique les
  confirme ensuite un à un. On démarre ainsi sans ressaisir des années
  d'habilitations.
- **Indicateurs de délai** : du dépôt à l'ouverture, et surtout du signalement
  d'un départ à la fermeture réelle, par application, sur trois, six ou douze
  mois, avec les volumes mensuels. Médiane et « 9 sur 10 en moins de » plutôt
  que moyenne, qu'une seule demande oubliée suffit à fausser. Le délai de
  fermeture est lu dans le journal scellé, pas dans une colonne modifiable.
  Exportable en CSV.
- **Dossier de preuves pour l'auditeur** : on colle les matricules échantillonnés,
  on obtient un ZIP horodaté : synthèse imprimable, tableau CSV, manifeste des
  empreintes et toutes les pièces classées par matricule.
- **Journal d'audit chaîné et ancré** : chaque action (connexion, création,
  validation, dépôt ou consultation d'une preuve, export) est scellée par
  l'empreinte de l'entrée précédente. Toute modification a posteriori est
  détectée, et l'ancrage de la tête de chaîne hors de la base (fichier,
  courriel), à lancer chaque jour, rend détectable un remplacement de la base
  entière. L'installation Linux planifie d'office l'ancrage, la sauvegarde et la
  vérification ; sous Windows et avec Docker, ces tâches sont à planifier
  soi-même.
- **Sauvegarde et restauration** en une commande, avec manifeste d'empreintes
  et contrôle d'une archive sans rien écrire.
- **Durées de conservation** : au-delà de la durée fixée, `ryve purger`
  efface l'identité des agents partis et supprime leurs pièces. Aucune
  installation ne planifie cette commande : elle est à planifier, chaque mois
  par exemple. Fiche pour le registre des traitements prête pour le DPO
  ([docs/RGPD.md](RGPD.md)).
- **Postes partagés** : dans un service, une session Windows sert à plusieurs. Ryve
  ne s'en sert donc pas pour connecter : il demande le mot de passe, rappelle au
  nom de qui part chaque demande, et se ferme après un temps sans geste, plus court
  pour un agent que pour une équipe à son bureau. Une minute avant, il prévient ;
  tant qu'on écrit, rien ne se perd.
- **Authentification Active Directory** (bind LDAPS, rôles par groupes AD,
  groupes imbriqués en option, compte local de secours quand l'annuaire est
  injoignable) ou comptes locaux ; notifications par le relais SMTP interne.
