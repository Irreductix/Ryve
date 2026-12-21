# Reconnaître les postes, et les inventorier

Quand un agent signale une panne, Ryve cherche à savoir de quel ordinateur part
la demande, où il se trouve et ce qu'il a dans le ventre. L'agent n'a rien à
relever : ni étiquette à lire, ni adresse à recopier.

Un navigateur ne donne ni le nom du poste ni son adresse locale à une page web.
Ryve s'y prend donc autrement, par trois moyens qui se cumulent. Le premier
marche sans rien installer.

| Moyen | Ce qu'il apporte | À mettre en place |
|---|---|---|
| Adresse et DNS | l'adresse IP, et le nom du poste si le DNS interne le connaît | rien |
| Raccourci du bureau | le nom du poste à coup sûr, même en DHCP | une stratégie de groupe |
| Script d'inventaire | modèle, numéro de série, mémoire, disques, écrans, adresses IP et MAC, dernier démarrage | un jeton, une stratégie de groupe |

## 1. Adresse et DNS

Le serveur lit l'adresse IP de chaque demande. Il interroge ensuite le DNS
interne pour en tirer un nom : la zone inverse doit être tenue à jour, ce que
fait d'ordinaire un DHCP lié à l'Active Directory.

- Derrière un reverse-proxy, mettre `TRUST_PROXY=true`, et faire transmettre
  `X-Forwarded-For` par le proxy. Sinon toutes les demandes semblent venir de lui.
- Dans un conteneur Docker, l'adresse vue peut être celle de la passerelle
  Docker : placer un reverse-proxy devant règle le problème.
- `POSTE_DNS=non` coupe l'interrogation du DNS.

Pour savoir si le DNS connaît les postes, lancer depuis le serveur de Ryve, avec
l'adresse d'un poste allumé :

```powershell
Resolve-DnsName 10.20.14.31
```

La réponse doit donner le nom du poste. Une erreur, ou le nom d'une autre machine,
veut dire que la zone inverse n'est pas à jour : poser alors le raccourci.

## 2. Raccourci du bureau

Dans la console de gestion des stratégies de groupe : Configuration utilisateur,
Préférences, Paramètres Windows, Raccourcis. Créer un raccourci de type URL :

```
https://ryve.etablissement.local/?poste=%ComputerName%
```

Windows remplace `%ComputerName%` au moment où il pose le raccourci. Un fichier
`.url` copié à la main ne le ferait pas : passer par les préférences de
stratégie de groupe.

Le nom annoncé par ce lien est une aide, pas une preuve : n'importe qui peut
l'écrire dans la barre d'adresse. L'adresse IP, elle, est lue par le serveur.

## 3. Inventaire complet

Chaque poste envoie son propre inventaire. Ryve ne se connecte à aucun
ordinateur et n'a besoin d'aucun compte administrateur du parc : si le serveur
était compromis, il ne donnerait accès à aucun poste.

1. Dans « Administration, API », créer un jeton « Envoyer l'inventaire des
   postes ». Il permet de déposer un inventaire et rien d'autre : il ne lit ni
   les demandes, ni les accès, ni les autres postes.
2. Télécharger `inventaire-poste.ps1` depuis « Administration, Inventaire des
   postes », et le relire : il tient sur un écran.
3. Regarder sur un poste ce qui partirait, sans rien envoyer :

   ```powershell
   powershell -ExecutionPolicy Bypass -File .\inventaire-poste.ps1 -Voir
   ```

4. Envoyer pour de vrai :

   ```powershell
   powershell -ExecutionPolicy Bypass -File .\inventaire-poste.ps1 -Adresse https://ryve.etablissement.local -Jeton rgs_...
   ```

5. Déployer par une tâche planifiée de stratégie de groupe, exécutée par le
   compte système au démarrage puis une fois par jour, avec un délai aléatoire
   pour que tous les postes n'appellent pas à la même minute.

   Avec Configuration Manager (SCCM), le même script se déploie comme un programme
   récurrent, sans passer par les stratégies de groupe. Le raccourci du bureau peut
   suivre le même chemin.

Le jeton est lisible par quiconque peut lire la tâche ou le script. C'est pour
cela qu'il ne sait que déposer. Quelqu'un qui le détourne peut envoyer un faux
inventaire, rien de plus ; le révoquer dans « Administration, API » suffit.

Le script ne relève ni l'utilisateur connecté, ni ses fichiers, ni les logiciels
installés. Si un script modifié les envoyait, Ryve les ignorerait.

## Ce que Ryve en fait

- La demande garde le nom du poste et l'adresse du moment, avec la façon dont
  ils ont été trouvés.
- Le technicien voit l'inventaire dans le dossier, et ce qui saute aux yeux :
  disque presque plein, poste jamais redémarré, inventaire trop ancien.
- Le poste apprend sa place : la porte indiquée dans une demande lui reste
  attachée, et sert de réponse par défaut à la suivante. Un technicien la corrige
  depuis la fiche du poste. Une note libre n'efface jamais une porte du plan.
- Un poste au même numéro de série qu'un matériel du parc y est relié.

## Limites à connaître

- **Bureaux à distance (TSE, RDS, Citrix)** : le serveur voit la machine qui
  héberge la session, pas celle devant laquelle l'agent est assis. Le script
  reconnaît un Windows Server et Ryve demande alors à l'agent de nommer son
  appareil, au lieu de donner un faux poste.
- **VPN et réseaux traduits (NAT)** : l'adresse est celle du réseau traversé. Le
  raccourci du bureau reste juste.
- **Postes qui ne sont pas sous Windows** : le script ne les couvre pas, mais
  l'envoi est un simple JSON, décrit dans [API.md](API.md).
- **Ordinateurs portables** : leur place est la dernière connue. C'est le lieu
  écrit dans la demande qui fait foi.
- Ce n'est ni une prise de main à distance, ni une supervision, ni un inventaire
  des logiciels.
