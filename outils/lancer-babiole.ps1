# Lance Babiole dans sa propre fenetre, sans terminal visible.
# Appele par Lancer-Babiole.bat. Le serveur tourne cache et s'arrete tout seul
# quelques minutes apres la fermeture de la derniere fenetre de Babiole.
# -Fichier : un fichier .babiole, .stl ou .obj a ouvrir (double-clic dans l'Explorateur).
param([string]$Fichier = '')
$ErrorActionPreference = 'Stop'
$racine = Split-Path -Parent $PSScriptRoot
Set-Location $racine
$adresse = 'http://localhost:5173/'
$page = $adresse
if ($Fichier) { $page = $adresse + '?ouvrir=' + [uri]::EscapeDataString($Fichier) }

function Repond {
  try {
    Invoke-WebRequest -UseBasicParsing -TimeoutSec 2 -Uri ($adresse + '__babiole/vie') | Out-Null
    return $true
  } catch {
    return $false
  }
}

function Erreur($texte) {
  Add-Type -AssemblyName System.Windows.Forms
  [System.Windows.Forms.MessageBox]::Show($texte, 'Babiole') | Out-Null
}

if (-not (Repond)) {
  if (-not (Test-Path (Join-Path $racine 'node_modules'))) {
    Erreur "Babiole n'est pas encore installe : lancez d'abord Lancer-Babiole.bat."
    exit 1
  }
  $env:BABIOLE_ARRET_AUTO = '1'
  # Dossier Images reel de l'utilisateur (OneDrive compris) : les designs vont dans Images\Babiole.
  $env:BABIOLE_IMAGES = [Environment]::GetFolderPath('MyPictures')
  $journaux = Join-Path $racine 'journaux'
  New-Item -ItemType Directory -Force -Path $journaux | Out-Null
  Start-Process -FilePath 'node' -ArgumentList @('node_modules/vite/bin/vite.js') -WorkingDirectory $racine `
    -WindowStyle Hidden `
    -RedirectStandardOutput (Join-Path $journaux 'serveur.log') `
    -RedirectStandardError (Join-Path $journaux 'serveur-erreurs.log')
  $limite = (Get-Date).AddSeconds(90)
  while (-not (Repond)) {
    if ((Get-Date) -gt $limite) {
      Erreur "Le serveur de Babiole ne repond pas. Voir le dossier journaux."
      exit 1
    }
    Start-Sleep -Milliseconds 500
  }
}

# Fenetre propre de Babiole (Babiole.exe, mini navigateur WebView2) : construite au premier
# lancement, de nouveau quand son code change ou s'il lui manque son dossier de licences.
$fenetre = Join-Path $racine 'outils\fenetre\bin\Babiole.exe'
$source = Join-Path $racine 'outils\fenetre\BabioleFenetre.cs'
$licencesFenetre = Join-Path $racine 'outils\fenetre\bin\licences'
if (-not (Test-Path $fenetre) -or -not (Test-Path $licencesFenetre) -or (Get-Item $source).LastWriteTime -gt (Get-Item $fenetre).LastWriteTime) {
  try {
    & (Join-Path $racine 'outils\fenetre\construire.ps1') | Out-Null
  } catch {
    $journaux = Join-Path $racine 'journaux'
    New-Item -ItemType Directory -Force -Path $journaux | Out-Null
    $_ | Out-String | Set-Content -Path (Join-Path $journaux 'fenetre-erreurs.log')
  }
}
if (Test-Path $fenetre) {
  Start-Process -FilePath $fenetre -ArgumentList @('"' + $page + '"')
  exit 0
}

# Secours, sans la fenetre : le navigateur par defaut.
$choix = Get-ItemProperty -ErrorAction SilentlyContinue `
  -Path 'HKCU:\Software\Microsoft\Windows\Shell\Associations\UrlAssociations\http\UserChoice'
$progId = if ($choix) { [string]$choix.ProgId } else { '' }
$nom = $null
if ($progId -like 'ChromeHTML*') { $nom = 'chrome.exe' }
elseif ($progId -like 'MSEdgeHTM*') { $nom = 'msedge.exe' }
elseif ($progId -like 'BraveHTML*') { $nom = 'brave.exe' }

$exe = $null
if ($nom) {
  foreach ($base in @('HKCU:', 'HKLM:')) {
    $cle = Get-ItemProperty -ErrorAction SilentlyContinue -Path "$base\SOFTWARE\Microsoft\Windows\CurrentVersion\App Paths\$nom"
    if ($cle -and $cle.'(default)' -and (Test-Path $cle.'(default)')) { $exe = $cle.'(default)'; break }
  }
}

if ($exe) {
  # Fenetre d'application : ni onglets ni barre d'adresse. F11 passe en plein ecran.
  Start-Process -FilePath $exe -ArgumentList @("--app=$page", '--start-maximized')
} else {
  # Navigateur sans mode application (Firefox...) : simple onglet.
  Start-Process $page
}
