# Ressources de marque (public/)

Ce dossier est servi tel quel à la racine du site. Sans rien y ajouter, Ryve
affiche son propre logo, dessiné dans la couleur de l'établissement. Déposez vos
fichiers pour mettre le vôtre à la place ; retirez-les pour revenir au premier.

| Fichier | Usage | Recommandation |
|---|---|---|
| `marque.svg` (ou `marque.png`) | En-tête, à 30 px, sur une pastille claire | Deux formes, deux couleurs au maximum. Un logo chargé de détails devient une tache à cette taille. |
| `logo.svg` (ou `logo.png`, `logo.webp`) | Page de connexion, en grand, sur une pastille claire | SVG idéal, sinon PNG de 512 px de haut. Sert aussi pour l'en-tête si `marque.svg` est absent. |
| `favicon.ico` (ou `favicon.png`) | Onglet du navigateur | 32×32 et 16×16 |
| `apple-touch-icon.png` | Icône d'écran d'accueil | 180×180, sans transparence |
| `polices/` | Interface | Outfit, Barlow et Atkinson Hyperlegible Mono, sous licence SIL Open Font (une licence par police dans le dossier). Aucune requête vers un service extérieur. |
| `inventaire-poste.ps1` | Script d'inventaire des postes | À ne pas retirer : la page « Inventaire des postes » le propose au téléchargement. |

Deux réglages complètent la marque, dans le fichier `.env` :

- `NOM_ETABLISSEMENT` : le nom affiché à côté de la marque et dans les exports.
- `COULEUR_ACCENT` : la couleur de l'établissement, au format hexadécimal. Elle
  habille les boutons principaux, les liens, l'onglet actif et le logo de Ryve.
  Trois nuances en sont calculées pour rester lisibles, une vive sur le noir,
  une pour la tranche des boutons, une foncée pour les liens. Les couleurs de
  statut (attente, active, close, anomalie) ne changent pas : elles gardent le
  même sens d'un établissement à l'autre.

Une mise à jour remplace ce dossier : gardez vos fichiers à part pour les
redéposer ensuite.

## Pourquoi ces polices

Barlow se lit bien en petit dans des tableaux serrés, Outfit porte les titres.
Les matricules, numéros d'inventaire, dates et empreintes sont en Atkinson
Hyperlegible Mono, dessinée par le Braille Institute pour lever les confusions
entre caractères proches : le zéro et la lettre O, le 1 et le l minuscule, le 8
et le B. Les cinq fichiers pèsent 102 Ko au total.
