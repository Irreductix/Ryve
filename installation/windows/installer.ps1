<#
  Installation de Ryve sur Windows Server depuis l'archive décompressée (l'installateur graphique
  ryve-x.y.z-installateur.exe fait la même chose avec un assistant).

  Copie l'application, écrit la configuration hors du dossier de l'application, crée le compte
  administrateur, installe le service Windows « Ryve » et ouvre le port. Relancé sur une
  installation existante, met l'application à jour sans toucher aux données. Node.js est pris dans
  le dossier node\ de l'archive s'il est présent, sinon dans le PATH.

    installation\windows\installer.cmd                       (clic droit, puis répondre aux questions)
    .\installer.ps1 -Etablissement "CH de Ville" -Port 443    (en PowerShell, administrateur)

  Une installation faite sous l'ancien nom, Registris, est mise à jour sur place : mêmes dossiers,
  même service.

  Options : -Dossier, -Donnees, -Port, -Etablissement, -Admin, -Config ryve.env (configuration complète à reprendre),
            -Tls auto|pfx|pem|aucun|conserver, -Certificat, -Cle, -MotDePassePfx,
            -SansService (copie et configuration seulement), -SansParefeu, -Silencieux
#>
[CmdletBinding()]
param(
  [string]$Dossier = '',
  [string]$Donnees = '',
  [int]$Port = 3000,
  [string]$Etablissement = '',
  [string]$Admin = 'admin',
  [ValidateSet('auto', 'pfx', 'pem', 'aucun', 'conserver', '')][string]$Tls = '',
  [string]$Config = '',
  [string]$Certificat = '',
  [string]$Cle = '',
  [string]$MotDePassePfx = '',
  [switch]$SansService,
  [switch]$SansParefeu,
  [switch]$Silencieux
)

$ErrorActionPreference = 'Stop'
$env:PSModulePath = [Environment]::GetEnvironmentVariable('PSModulePath', 'Machine')
$nom = 'Ryve'
if (-not $Donnees -and (Test-Path "$env:ProgramData\Registris\registris.env") -and -not (Test-Path "$env:ProgramData\Ryve\ryve.env")) { $nom = 'Registris' }
if ($Donnees -and (Test-Path (Join-Path $Donnees 'registris.env')) -and -not (Test-Path (Join-Path $Donnees 'ryve.env'))) { $nom = 'Registris' }
$fichier = $nom.ToLower()
if (-not $Dossier) { $Dossier = "$env:ProgramFiles\$nom" }
if (-not $Donnees) { $Donnees = "$env:ProgramData\$nom" }
$Dossier = [IO.Path]::GetFullPath($Dossier)
$Donnees = [IO.Path]::GetFullPath($Donnees)
function Etape($t) { Write-Host ''; Write-Host "== $t" -ForegroundColor Cyan }
function Echec($t) { Write-Host "ECHEC : $t" -ForegroundColor Red; exit 1 }
function EnClair($secure) {
  $ptr = [Runtime.InteropServices.Marshal]::SecureStringToBSTR($secure)
  try { return [Runtime.InteropServices.Marshal]::PtrToStringBSTR($ptr) } finally { [Runtime.InteropServices.Marshal]::ZeroFreeBSTR($ptr) }
}
function LireMotDePasse($invite) {
  while ($true) {
    $a = EnClair (Read-Host -AsSecureString $invite)
    $b = EnClair (Read-Host -AsSecureString 'Confirmez le mot de passe')
    if ($a -eq $b -and $a.Length -ge 12) { return $a }
    Write-Host 'Les deux saisies diffèrent ou font moins de 12 caractères.' -ForegroundColor Yellow
  }
}

$estAdmin = ([Security.Principal.WindowsPrincipal][Security.Principal.WindowsIdentity]::GetCurrent()).IsInRole([Security.Principal.WindowsBuiltInRole]::Administrator)
if (-not $estAdmin -and -not $SansService) {
  Echec "À lancer en tant qu'administrateur (clic droit sur installer.cmd), ou avec -SansService pour une installation sans service."
}

Etape 'Vérifications'
$Source = (Resolve-Path (Join-Path $PSScriptRoot '..\..')).Path
if (-not (Test-Path (Join-Path $Source 'package.json'))) { Echec "package.json introuvable dans $Source : lancez ce script depuis l'archive décompressée." }
if (-not (Test-Path (Join-Path $Source 'node_modules'))) { Echec "node_modules absent : utilisez l'archive de release (dépendances incluses), pas le dépôt git." }
$Version = (Get-Content (Join-Path $Source 'package.json') -Raw | ConvertFrom-Json).version
$nodeExe = ''
if (Test-Path (Join-Path $Source 'node\node.exe')) {
  $nodeExe = Join-Path $Dossier 'node\node.exe'
  Write-Host "Node.js livré avec l'archive : $(& (Join-Path $Source 'node\node.exe') --version)"
} else {
  $node = Get-Command node -ErrorAction SilentlyContinue
  if (-not $node) { Echec 'Node.js est absent et l''archive ne le contient pas : installez Node.js 22.13 ou plus récent, 24 LTS conseillé (https://nodejs.org), ou utilisez l''archive Windows de la release.' }
  # node:sqlite n'est utilisable sans option qu'à partir de Node.js 22.13.
  $v = (& $node.Source --version).TrimStart('v').Split('.')
  if ([int]$v[0] -lt 22 -or ([int]$v[0] -eq 22 -and [int]$v[1] -lt 13)) { Echec "Node.js $($v -join '.') trouvé, version 22.13 minimum requise." }
  $nodeExe = $node.Source
  Write-Host "Node.js du système : $(& $node.Source --version)"
}
$exeService = Join-Path $PSScriptRoot 'ryve-service.exe'
if (-not $SansService -and -not (Test-Path $exeService)) {
  Echec "ryve-service.exe absent de $PSScriptRoot : il est fourni dans l'archive Windows de la release (WinSW 2.12.0)."
}
$service = Get-Service -Name $nom -ErrorAction SilentlyContinue
$fichierConfig = Join-Path $Donnees "$fichier.env"
$miseAJour = ($null -ne $service) -or (Test-Path $fichierConfig)
if ($miseAJour) { Write-Host "Ryve $Version : mise à jour d'une installation existante" } else { Write-Host "Ryve $Version : nouvelle installation" }

$motDePasse = $null
if (-not $miseAJour -and -not $Silencieux -and -not $Config) {
  Etape 'Paramètres'
  if (-not $Etablissement) { $Etablissement = Read-Host "Nom de l'établissement (affiché dans la barre haute)" }
  $saisiePort = Read-Host "Port d'écoute [$Port]"
  if ($saisiePort) { $Port = [int]$saisiePort }
  $saisieAdmin = Read-Host "Identifiant de l'administrateur [$Admin]"
  if ($saisieAdmin) { $Admin = $saisieAdmin }
  $motDePasse = LireMotDePasse "Mot de passe de $Admin (12 caractères minimum)"
} elseif (-not $miseAJour) {
  if (-not $env:RYVE_MOT_DE_PASSE) { $env:RYVE_MOT_DE_PASSE = $env:REGISTRIS_MOT_DE_PASSE }
  if (-not $env:RYVE_MOT_DE_PASSE) { Echec 'En mode silencieux, le mot de passe administrateur est attendu dans RYVE_MOT_DE_PASSE.' }
  $motDePasse = $env:RYVE_MOT_DE_PASSE
}

Etape "Copie de l'application vers $Dossier"
if ($service -and $service.Status -eq 'Running') { Stop-Service -Name $nom; Write-Host 'Service arrêté.' }
New-Item -ItemType Directory -Force -Path $Dossier | Out-Null
& robocopy $Source $Dossier /MIR /NFL /NDL /NJH /NJS /NP /XD '.git' 'data' 'sauvegardes' | Out-Null
if ($LASTEXITCODE -ge 8) { Echec "copie impossible (robocopy $LASTEXITCODE)" }
Write-Host "Copié : $Dossier"

Etape 'Configuration'
$appel = @('-NoProfile', '-ExecutionPolicy', 'Bypass', '-File', (Join-Path $Dossier 'installation\windows\configurer.ps1'),
  '-Dossier', $Dossier, '-Donnees', $Donnees, '-Node', $nodeExe, '-Admin', $Admin)
if ($PSBoundParameters.ContainsKey('Port') -or (-not $miseAJour -and -not $Config)) { $appel += '-Port', $Port }
if ($Config) { $appel += '-Importer', ([IO.Path]::GetFullPath($Config)) }
foreach ($p in @{ Tls = $Tls; Etablissement = $Etablissement; Certificat = $Certificat; Cle = $Cle; MotDePassePfx = $MotDePassePfx }.GetEnumerator()) {
  if ($p.Value) { $appel += "-$($p.Key)", $p.Value }
}
$env:RYVE_MOT_DE_PASSE = $motDePasse
try {
  & powershell @appel
  if ($LASTEXITCODE -ne 0) { Echec 'configuration' }
} finally {
  Remove-Item Env:RYVE_MOT_DE_PASSE -ErrorAction SilentlyContinue
}
$lignesConfig = Get-Content $fichierConfig
$hote = (($lignesConfig | Where-Object { $_ -like 'HOTE=*' } | Select-Object -First 1) -replace '^HOTE=', '')
$portConfig = (($lignesConfig | Where-Object { $_ -like 'PORT=*' } | Select-Object -First 1) -replace '^PORT=', '')
if ($portConfig) { $Port = [int]$portConfig }
$tlsActif = $lignesConfig | Where-Object { $_ -like 'TLS_PFX=*' -or $_ -like 'TLS_CERT=*' } | Select-Object -First 1
$schema = 'http'
if ($tlsActif) { $schema = 'https' }

if (-not $SansService) {
  Etape "Service Windows « $nom »"
  $exe = Join-Path $Dossier "service\$fichier-service.exe"
  if (-not $service) {
    & $exe install | Out-Null
    if ($LASTEXITCODE -ne 0) { Echec "installation du service (code $LASTEXITCODE)" }
    Write-Host 'Service installé (démarrage automatique, compte LocalService).'
  }
  if (-not $SansParefeu -and $hote -eq '0.0.0.0') {
    if (-not (Get-NetFirewallRule -DisplayName $nom -ErrorAction SilentlyContinue)) {
      New-NetFirewallRule -DisplayName $nom -Direction Inbound -Protocol TCP -LocalPort $Port -Action Allow -Profile Domain, Private | Out-Null
      Write-Host "Règle de pare-feu ajoutée pour le port $Port."
    }
  }
  Start-Service -Name $nom
  Write-Host 'Service démarré.'

  Etape 'Vérification'
  $url = "${schema}://127.0.0.1:$Port/sante"
  $sonde = "require(process.argv[1]).get(process.argv[2],{rejectUnauthorized:false,timeout:3000},r=>{let d='';r.on('data',c=>d+=c);r.on('end',()=>{process.stdout.write(d);process.exit(r.statusCode===200?0:1)})}).on('error',()=>process.exit(1)).on('timeout',function(){this.destroy();process.exit(1)})"
  $ok = $false
  for ($i = 0; $i -lt 20 -and -not $ok; $i++) {
    Start-Sleep -Seconds 1
    $reponse = & $nodeExe -e $sonde $schema $url
    if ($LASTEXITCODE -eq 0) { $ok = $true }
  }
  if (-not $ok) { Echec "le service ne répond pas sur $url ; consultez $Donnees\journaux\$fichier-service.err.log" }
  Write-Host "Réponse reçue : $reponse"
}

Etape 'Terminé'
$adresse = "${schema}://$([Net.Dns]::GetHostName()):$Port/"
if ($hote -eq '127.0.0.1') { $adresse = "${schema}://127.0.0.1:$Port/" }
Write-Host "Ryve $Version : $adresse"
if (-not $miseAJour) { Write-Host "Compte administrateur : $Admin" }
Write-Host "Configuration : $fichierConfig"
Write-Host "Données et sauvegardes : $Donnees"
if ($SansService) { Write-Host "Démarrage manuel : `$env:RYVE_CONFIG='$fichierConfig'; & `"$nodeExe`" `"$Dossier\src\cli.js`" servir" }
Write-Host 'Étapes suivantes : Active Directory et courriels dans la configuration, puis les tâches planifiées'
Write-Host "(sauvegarder, ancrer, verifier, relancer) décrites dans $Dossier\docs\DEPLOIEMENT.md."
