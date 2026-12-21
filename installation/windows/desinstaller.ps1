<#
  Désinstallation de Ryve sur Windows : arrête et retire le service, la règle de pare-feu et le
  dossier de l'application. Les données (base, pièces, configuration, sauvegardes) sont conservées,
  sauf avec -SupprimerDonnees. Vaut aussi pour une installation faite sous l'ancien nom, Registris.
    .\desinstaller.ps1 [-Dossier ...] [-Donnees ...] [-SupprimerDonnees]
#>
[CmdletBinding()]
param(
  [string]$Dossier = '',
  [string]$Donnees = '',
  [switch]$SupprimerDonnees
)
$ErrorActionPreference = 'Continue'
$nom = 'Ryve'
if (-not (Get-Service -Name Ryve -ErrorAction SilentlyContinue) -and (Get-Service -Name Registris -ErrorAction SilentlyContinue)) { $nom = 'Registris' }
if (-not $Dossier) { $Dossier = "$env:ProgramFiles\$nom" }
if (-not $Donnees) { $Donnees = "$env:ProgramData\$nom" }
$exe = Join-Path $Dossier "service\$($nom.ToLower())-service.exe"
if (Get-Service -Name $nom -ErrorAction SilentlyContinue) {
  if (Test-Path $exe) { & $exe stop | Out-Null; & $exe uninstall | Out-Null; Write-Host 'Service retiré.' }
  else { & sc.exe stop $nom | Out-Null; & sc.exe delete $nom | Out-Null; Write-Host 'Service retiré (sc.exe).' }
}
if (Get-NetFirewallRule -DisplayName $nom -ErrorAction SilentlyContinue) {
  Remove-NetFirewallRule -DisplayName $nom
  Write-Host 'Règle de pare-feu retirée.'
}
if (Test-Path $Dossier) { Remove-Item -Recurse -Force $Dossier; Write-Host "Application supprimée : $Dossier" }
if ($SupprimerDonnees) {
  if (Test-Path $Donnees) { Remove-Item -Recurse -Force $Donnees; Write-Host "Données supprimées : $Donnees" }
} else {
  Write-Host "Données conservées : $Donnees (base, pièces, configuration, sauvegardes)."
}
