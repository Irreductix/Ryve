#!/usr/bin/env bash
# Désinstallation de Ryve sur Linux, installé sous ce nom ou sous l'ancien (Registris) : arrête
# et retire le service et la minuterie, supprime le dossier de l'application dans /opt. Les données et la configuration sont conservées, sauf avec --supprimer-donnees.
set -uo pipefail
[ "$(id -u)" = 0 ] || { echo "à lancer en root (sudo)" >&2; exit 1; }
SUPPRIMER=0
[ "${1:-}" = "--supprimer-donnees" ] && SUPPRIMER=1
NOM=ryve
if [ ! -e /opt/ryve ] && [ -e /opt/registris ]; then NOM=registris; fi
systemctl disable --now "$NOM-entretien.timer" "$NOM" 2>/dev/null
rm -f "/etc/systemd/system/$NOM.service" "/etc/systemd/system/$NOM-entretien.service" "/etc/systemd/system/$NOM-entretien.timer"
systemctl daemon-reload
rm -rf "/opt/$NOM"
echo "Application supprimée : /opt/$NOM"
if [ "$SUPPRIMER" = 1 ]; then
  rm -rf "/var/lib/$NOM" "/etc/$NOM"
  userdel "$NOM" 2>/dev/null
  echo "Données, configuration et compte système supprimés."
else
  echo "Données conservées : /var/lib/$NOM et /etc/$NOM (base, pièces, configuration, sauvegardes)."
fi
