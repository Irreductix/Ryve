# Ligne de commande

`ryve` désigne ici `node src/cli.js`, lancé avec la configuration de
l'installation : aucun installateur ne crée de commande `ryve`. L'appel
réel, avec les chemins par défaut, par exemple pour `verifier` :

```bash
# Dépôt cloné : depuis son dossier, configuration lue dans .env
node src/cli.js verifier

# Linux (installer.sh) : utilisateur et configuration du service systemd
sudo -u ryve env RYVE_CONFIG=/etc/ryve/ryve.env node /opt/ryve/src/cli.js verifier

# Docker : depuis le dossier du fichier Compose, service ryve
docker compose exec ryve node src/cli.js verifier
```

```powershell
# Windows (installateur ou archive) : PowerShell ouvert en administrateur
$env:RYVE_CONFIG = 'C:\ProgramData\Ryve\ryve.env'
& 'C:\Program Files\Ryve\node\node.exe' 'C:\Program Files\Ryve\src\cli.js' verifier
```

Les commandes :

```
ryve init                          crée la base si besoin
ryve servir                        démarre le serveur (défaut)
ryve utilisateur <login> <rôle> <nom>
                                   crée un compte local (mot de passe demandé)
ryve ufs <fichier.csv>             importe un référentiel d'UF (code;libelle)
ryve verifier                      vérifie la chaîne d'audit, ses ancrages et l'intégrité du coffre
ryve ancrer                        dépose l'empreinte de tête de la chaîne hors de la base (fichier, courriel)
ryve relancer [--simuler]          relance les demandes en attente depuis plus de RELANCE_JOURS
ryve entretien                     demande la fermeture des accès temporaires échus (le serveur le fait seul chaque heure)
ryve purger [--simuler]            applique CONSERVATION_ANNEES : identité des agents partis effacée, pièces supprimées
ryve sauvegarder [dossier]         archive ZIP autoportante : base, pièces, logos, ancrages, manifeste
ryve restaurer <zip> [--verifier] [--forcer]
                                   contrôle une archive, ou la redéploie sur une installation arrêtée
ryve tester-ldap <login>           diagnostic pas à pas de la connexion à l'annuaire
ryve verifier-config [--json]      contrôle la configuration : données, HTTPS, annuaire, courriels
ryve demo                          charge le jeu de démonstration (données fictives)
```
