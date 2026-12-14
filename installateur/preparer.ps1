# Fabrique l'installateur Windows de Babiole : installateur\sortie\Babiole-<version>-setup.exe.
#
#   pwsh installateur/preparer.ps1 <version>
#
# Sous Windows seulement, depuis la racine du depot, apres `npm ci`. Etapes :
#   1. l'application construite (npm run build -> installateur\paquet\app) ;
#   2. le serveur de la version installee (npm run build:serveur -> paquet\serveur) ;
#   3. la fenetre Babiole.exe et le kit WebView2 (outils\fenetre\construire.ps1 -> paquet) ;
#   4. la vignette des fichiers .babiole (outils\apercu\ApercuBabiole.cs -> paquet\apercu) ;
#   5. node.exe, version fixe, verifie par son empreinte SHA-256 (nodejs.org -> paquet\node) ;
#   6. l'installateur, avec Inno Setup (installateur\Babiole.iss).
# Utilise par la verification automatique (.github/workflows/ci.yml) et par la publication
# d'une version (.github/workflows/release.yml). Rien a installer chez l'utilisateur.

param([Parameter(Mandatory = $true)][string]$Version)

$ErrorActionPreference = 'Stop'
$ici = $PSScriptRoot
$racine = Split-Path -Parent $ici
$paquet = Join-Path $ici 'paquet'
$sortie = Join-Path $ici 'sortie'
# Node.js livre avec Babiole : version LTS, a mettre a jour de temps en temps.
$versionNode = '26.15.0'

function Etape($texte) { Write-Host "== $texte" }
function Verifier($texte) { if ($LASTEXITCODE -ne 0) { throw $texte } }

if ($Version -notmatch '^\d+\.\d+\.\d+$') { throw "'$Version' n'est pas un numero de version comme 0.1.0" }
Set-Location $racine
Remove-Item -Recurse -Force -ErrorAction SilentlyContinue $paquet, $sortie
New-Item -ItemType Directory -Force $paquet, $sortie | Out-Null

Etape 'Application'
npm run build
Verifier "La construction de l'application a echoue."
Copy-Item -Recurse (Join-Path $racine 'dist') (Join-Path $paquet 'app')

Etape 'Serveur'
npm run build:serveur
Verifier 'La construction du serveur a echoue.'
New-Item -ItemType Directory -Force (Join-Path $paquet 'serveur') | Out-Null
Copy-Item (Join-Path $racine 'dist-serveur\babiole-serveur.mjs') (Join-Path $paquet 'serveur')

Etape 'Fenetre Babiole.exe'
& (Join-Path $racine 'outils\fenetre\construire.ps1')
Copy-Item -Recurse (Join-Path $racine 'outils\fenetre\bin\*') $paquet

Etape 'Vignettes des fichiers .babiole'
$csc = Join-Path $env:WINDIR 'Microsoft.NET\Framework64\v4.0.30319\csc.exe'
$apercu = Join-Path $paquet 'apercu'
New-Item -ItemType Directory -Force $apercu | Out-Null
& $csc /nologo /codepage:65001 /target:library /optimize "/out:$(Join-Path $apercu 'ApercuBabiole.dll')" `
  /reference:System.Drawing.dll (Join-Path $racine 'outils\apercu\ApercuBabiole.cs')
Verifier 'La compilation de la vignette a echoue.'

Etape "Node.js $versionNode"
[Net.ServicePointManager]::SecurityProtocol = [Net.SecurityProtocolType]::Tls12
$nomNode = "node-v$versionNode-win-x64"
$base = "https://nodejs.org/dist/v$versionNode"
$zip = Join-Path $env:TEMP "$nomNode.zip"
Invoke-WebRequest -UseBasicParsing -Uri "$base/$nomNode.zip" -OutFile $zip
$empreintes = (Invoke-WebRequest -UseBasicParsing -Uri "$base/SHASUMS256.txt").Content
$attendue = ($empreintes -split "`n" | Where-Object { $_ -match "  $nomNode\.zip$" }) -replace '\s.*$', ''
$obtenue = (Get-FileHash -Algorithm SHA256 $zip).Hash
if (-not $attendue -or $obtenue -ne $attendue.Trim().ToUpper()) { throw "Empreinte de $nomNode.zip incorrecte." }
$extrait = Join-Path $env:TEMP $nomNode
Remove-Item -Recurse -Force -ErrorAction SilentlyContinue $extrait
Expand-Archive -Path $zip -DestinationPath $env:TEMP -Force
$node = Join-Path $paquet 'node'
New-Item -ItemType Directory -Force $node | Out-Null
Copy-Item (Join-Path $extrait 'node.exe') $node
# Licence de Node.js (et de ses composants), avec node.exe et dans le dossier des licences.
Copy-Item (Join-Path $extrait 'LICENSE') (Join-Path $node 'LICENSE.txt')
Copy-Item (Join-Path $extrait 'LICENSE') (Join-Path $paquet 'licences\Node.js-LICENSE.txt')

Etape 'Verification du contenu'
$attendus = 'Babiole.exe', 'babiole.ico', 'WebView2Loader.dll', 'node\node.exe', 'serveur\babiole-serveur.mjs', `
  'app\index.html', 'app\licences\LICENCES-TIERCES.md', 'apercu\ApercuBabiole.dll', `
  'licences\LICENSE-Babiole.txt', 'licences\LICENCES-TIERCES.md', 'licences\WebView2-LICENSE.txt', 'licences\Node.js-LICENSE.txt'
foreach ($f in $attendus) { if (-not (Test-Path (Join-Path $paquet $f))) { throw "Manque dans le paquet : $f" } }
# Jamais de fichier personnel ni de journal dans ce qui est livre.
$interdits = @(Get-ChildItem $paquet -Recurse -Include '*.log', '*.babiole', 'reglages.json', '*.pdb')
if ($interdits) { $interdits | ForEach-Object { Write-Host "A ne pas livrer : $($_.FullName)" }; throw 'Fichiers interdits dans le paquet.' }

Etape 'Installateur'
$iscc = Join-Path ${env:ProgramFiles(x86)} 'Inno Setup 6\ISCC.exe'
if (-not (Test-Path $iscc)) {
  choco install innosetup --version=6.4.3 --yes --no-progress
  Verifier "Inno Setup n'a pas pu etre installe."
}
& $iscc "/DAppVersion=$Version" "/DPaquet=$paquet" "/DSortie=$sortie" (Join-Path $ici 'Babiole.iss')
Verifier "Inno Setup n'a pas pu fabriquer l'installateur."
$setup = Join-Path $sortie "Babiole-$Version-setup.exe"
if (-not (Test-Path $setup)) { throw "Installateur introuvable : $setup" }
Write-Host "Installateur pret : $setup ($([math]::Round((Get-Item $setup).Length / 1MB, 1)) Mo)"
