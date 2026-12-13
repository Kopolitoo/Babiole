# Construit la fenetre de Babiole (outils\fenetre\bin\Babiole.exe), une seule fois.
# - telecharge le paquet WebView2 de Microsoft (nuget.org) pour ses deux DLL ;
# - compile BabioleFenetre.cs avec csc.exe de .NET Framework 4, deja present dans Windows.
# Le moteur lui-meme (WebView2 Runtime, celui d'Edge) est deja installe avec Windows 10/11.
$ErrorActionPreference = 'Stop'
$ici = $PSScriptRoot
$racine = Split-Path -Parent (Split-Path -Parent $ici)
$bin = Join-Path $ici 'bin'
$version = '1.0.4370.26'

New-Item -ItemType Directory -Force -Path $bin | Out-Null
$paquet = Join-Path $env:TEMP "webview2-$version.zip"
if (-not (Test-Path $paquet)) {
  [Net.ServicePointManager]::SecurityProtocol = [Net.SecurityProtocolType]::Tls12
  $url = "https://api.nuget.org/v3-flatcontainer/microsoft.web.webview2/$version/microsoft.web.webview2.$version.nupkg"
  Invoke-WebRequest -UseBasicParsing -Uri $url -OutFile $paquet
}
$extrait = Join-Path $env:TEMP "webview2-$version"
if (-not (Test-Path $extrait)) {
  Add-Type -AssemblyName System.IO.Compression.FileSystem
  [IO.Compression.ZipFile]::ExtractToDirectory($paquet, $extrait)
}
Copy-Item -Force (Join-Path $extrait 'lib\net462\Microsoft.Web.WebView2.Core.dll') $bin
Copy-Item -Force (Join-Path $extrait 'lib\net462\Microsoft.Web.WebView2.WinForms.dll') $bin
Copy-Item -Force (Join-Path $extrait 'runtimes\win-x64\native\WebView2Loader.dll') $bin
Copy-Item -Force (Join-Path $racine 'public\babiole.ico') $bin

# Licences jointes a Babiole.exe : celle du kit WebView2 (BSD, a garder avec les DLL) et celles de Babiole.
$licences = Join-Path $bin 'licences'
New-Item -ItemType Directory -Force -Path $licences | Out-Null
Copy-Item -Force (Join-Path $extrait 'LICENSE.txt') (Join-Path $licences 'WebView2-LICENSE.txt')
Copy-Item -Force (Join-Path $extrait 'NOTICE.txt') (Join-Path $licences 'WebView2-NOTICE.txt')
Copy-Item -Force (Join-Path $racine 'LICENSE') (Join-Path $licences 'LICENSE-Babiole.txt')
Copy-Item -Force (Join-Path $racine 'LICENCES-TIERCES.md') $licences
Copy-Item -Force (Join-Path $racine 'LICENCE-APACHE-2.0.txt') $licences

$csc = Join-Path $env:WINDIR 'Microsoft.NET\Framework64\v4.0.30319\csc.exe'
if (-not (Test-Path $csc)) { throw "csc.exe de .NET Framework 4 introuvable ($csc)" }
$sortie = & $csc /nologo /target:winexe /platform:x64 /optimize+ `
  "/out:$(Join-Path $bin 'Babiole.exe')" `
  "/win32icon:$(Join-Path $racine 'public\babiole.ico')" `
  "/win32manifest:$(Join-Path $ici 'Babiole.manifest')" `
  /r:System.Windows.Forms.dll /r:System.Drawing.dll `
  "/r:$(Join-Path $bin 'Microsoft.Web.WebView2.Core.dll')" `
  "/r:$(Join-Path $bin 'Microsoft.Web.WebView2.WinForms.dll')" `
  (Join-Path $ici 'BabioleFenetre.cs')
if ($LASTEXITCODE -ne 0) { throw "Compilation de la fenetre impossible :`n$($sortie -join "`n")" }
Write-Output "Fenetre construite : $(Join-Path $bin 'Babiole.exe')"
