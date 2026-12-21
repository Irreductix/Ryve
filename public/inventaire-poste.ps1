# Envoie l'inventaire de ce poste à Ryve. Windows PowerShell 5.1, rien à installer.
#
#   powershell -ExecutionPolicy Bypass -File inventaire-poste.ps1 -Adresse https://ryve.etablissement.local -Jeton rgs_...
#   powershell -ExecutionPolicy Bypass -File inventaire-poste.ps1 -Voir      (affiche ce qui partirait, sans l'envoyer)
#
# Ce script lit le matériel et le réseau. Il ne relève ni l'utilisateur connecté, ni ses fichiers, ni ses logiciels.

param(
  [string]$Adresse = '',
  [string]$Jeton = '',
  [switch]$Voir
)
$ErrorActionPreference = 'Stop'

function Lire($classe, $filtre = '', $espace = 'root/cimv2') {
  # Une information absente ne doit pas empêcher d'envoyer les autres.
  try {
    if ($filtre) { @(Get-CimInstance -Namespace $espace -ClassName $classe -Filter $filtre) }
    else { @(Get-CimInstance -Namespace $espace -ClassName $classe) }
  } catch { @() }
}
function Texte($octets) { (-join ($octets | Where-Object { $_ -gt 0 } | ForEach-Object { [char]$_ })).Trim() }
function Go($octets) { if ($null -eq $octets) { $null } else { [math]::Round([double]$octets / 1GB, 1) } }

$machine = Lire 'Win32_ComputerSystem' | Select-Object -First 1
$bios = Lire 'Win32_BIOS' | Select-Object -First 1
$systeme = Lire 'Win32_OperatingSystem' | Select-Object -First 1
$processeur = Lire 'Win32_Processor' | Select-Object -First 1

# Les cartes qui ont une passerelle : celles par lesquelles le poste parle au réseau, pas les cartes virtuelles.
$adresses = @(Lire 'Win32_NetworkAdapterConfiguration' 'IPEnabled = TRUE' | Where-Object { $_.DefaultIPGateway } | ForEach-Object {
  $mac = $_.MACAddress
  $_.IPAddress | Where-Object { $_ -match '^\d+\.\d+\.\d+\.\d+$' } | ForEach-Object { @{ ip = $_; mac = $mac } }
})
$disques = @(Lire 'Win32_LogicalDisk' 'DriveType = 3' | ForEach-Object { @{ nom = $_.DeviceID; taille_go = (Go $_.Size); libre_go = (Go $_.FreeSpace) } })
$ecrans = @(Lire 'WmiMonitorID' '' 'root/wmi' | ForEach-Object { @{ modele = (Texte $_.UserFriendlyName); numero_serie = (Texte $_.SerialNumberID) } })

$inventaire = [ordered]@{
  nom          = $env:COMPUTERNAME
  fabricant    = "$($machine.Manufacturer)"
  modele       = "$($machine.Model)"
  numero_serie = "$($bios.SerialNumber)"
  systeme      = "$($systeme.Caption) $($systeme.Version)".Trim()
  processeur   = "$($processeur.Name)"
  memoire_go   = (Go $machine.TotalPhysicalMemory)
  disques      = $disques
  ecrans       = $ecrans
  adresses     = $adresses
  demarre_le   = $(if ($systeme.LastBootUpTime) { $systeme.LastBootUpTime.ToUniversalTime().ToString('yyyy-MM-dd HH:mm') } else { $null })
  # Serveur Windows : plusieurs agents y travaillent à distance, il ne désigne donc pas un bureau.
  serveur      = [bool]($systeme.ProductType -and $systeme.ProductType -ne 1)
}
$json = $inventaire | ConvertTo-Json -Depth 4

if ($Voir) { $json; return }
if (-not $Adresse -or -not $Jeton) { throw "Indiquez -Adresse et -Jeton, ou -Voir pour relire ce qui serait envoyé." }

[Net.ServicePointManager]::SecurityProtocol = [Net.ServicePointManager]::SecurityProtocol -bor [Net.SecurityProtocolType]::Tls12
$reponse = Invoke-RestMethod -Method Post -Uri "$($Adresse.TrimEnd('/'))/api/v1/postes" -Headers @{ Authorization = "Bearer $Jeton" } `
  -ContentType 'application/json; charset=utf-8' -Body ([Text.Encoding]::UTF8.GetBytes($json)) -TimeoutSec 30
"Inventaire envoyé : $($reponse.poste)"
