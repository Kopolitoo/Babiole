# Associe les fichiers .babiole a Babiole pour l'utilisateur courant (sans droits administrateur) :
# icone de Babiole, et double-clic = ouvrir dans Babiole. -Retirer defait l'association.
param([switch]$Retirer)
$ErrorActionPreference = 'Stop'
$racine = Split-Path -Parent $PSScriptRoot
$classes = 'HKCU:\Software\Classes'
$type = 'Babiole.Design'
# Vignette d'apercu : fournisseur de miniatures (outils\apercu\ApercuBabiole.cs).
$clsid = '{6f1c3b52-8a4e-4d0b-9c2f-5b7a1e3d9c41}'
$miniature = '{e357fccd-a995-4576-b01f-234630154e96}'

if ($Retirer) {
  Remove-Item -Recurse -Force -ErrorAction SilentlyContinue "$classes\.babiole", "$classes\$type", "$classes\CLSID\$clsid"
  $texte = 'Association des fichiers .babiole retiree.'
} else {
  $icone = Join-Path $racine 'public\babiole.ico'
  $vbs = Join-Path $racine 'outils\ouvrir-babiole.vbs'
  New-Item -Force "$classes\.babiole" | Out-Null
  Set-Item "$classes\.babiole" -Value $type
  New-Item -Force "$classes\$type" | Out-Null
  Set-Item "$classes\$type" -Value 'Design Babiole'
  New-Item -Force "$classes\$type\DefaultIcon" | Out-Null
  Set-Item "$classes\$type\DefaultIcon" -Value "`"$icone`",0"
  New-Item -Force "$classes\$type\shell\open\command" | Out-Null
  Set-Item "$classes\$type\shell\open" -Value 'Ouvrir avec Babiole'
  Set-Item "$classes\$type\shell\open\command" -Value "wscript.exe `"$vbs`" `"%1`""
  $texte = "Les fichiers .babiole ont maintenant l'icone de Babiole et s'ouvrent dans Babiole d'un double-clic."

  # Vignette : compile le fournisseur avec le compilateur C# de .NET Framework 4 (fourni avec Windows).
  $csc = Join-Path $env:WINDIR 'Microsoft.NET\Framework64\v4.0.30319\csc.exe'
  if (-not (Test-Path $csc)) { $csc = Join-Path $env:WINDIR 'Microsoft.NET\Framework\v4.0.30319\csc.exe' }
  $dossier = Join-Path $racine 'outils\apercu'
  $dll = Join-Path $dossier 'ApercuBabiole.dll'
  if (-not (Test-Path $csc)) {
    $texte += "`n`nVignettes : compilateur C# introuvable (.NET Framework 4), apercus non installes."
  } else {
    & $csc /nologo /codepage:65001 /target:library /optimize "/out:$dll" /reference:System.Drawing.dll (Join-Path $dossier 'ApercuBabiole.cs') | Out-Null
    if (-not (Test-Path $dll)) {
      $texte += "`n`nVignettes : la compilation a echoue, apercus non installes."
    } else {
      $cle = "$classes\CLSID\$clsid"
      New-Item -Force $cle | Out-Null
      Set-Item $cle -Value 'Apercu des designs Babiole'
      New-Item -Force "$cle\InprocServer32" | Out-Null
      Set-Item "$cle\InprocServer32" -Value 'mscoree.dll'
      Set-ItemProperty "$cle\InprocServer32" -Name 'ThreadingModel' -Value 'Both'
      Set-ItemProperty "$cle\InprocServer32" -Name 'Class' -Value 'Babiole.ApercuBabiole'
      Set-ItemProperty "$cle\InprocServer32" -Name 'Assembly' -Value 'ApercuBabiole, Version=0.0.0.0, Culture=neutral, PublicKeyToken=null'
      Set-ItemProperty "$cle\InprocServer32" -Name 'RuntimeVersion' -Value 'v4.0.30319'
      Set-ItemProperty "$cle\InprocServer32" -Name 'CodeBase' -Value ('file:///' + $dll.Replace('\', '/'))
      New-Item -Force "$classes\.babiole\ShellEx\$miniature" | Out-Null
      Set-Item "$classes\.babiole\ShellEx\$miniature" -Value $clsid
      $texte += "`n`nVignettes installees : les fichiers .babiole exportes desormais montrent leur apercu."
    }
  }
}

# Previent l'Explorateur que les associations ont change (icones rafraichies).
Add-Type -Namespace Babiole -Name Shell -MemberDefinition '[DllImport("shell32.dll")] public static extern void SHChangeNotify(int e, int f, System.IntPtr a, System.IntPtr b);'
[Babiole.Shell]::SHChangeNotify(0x08000000, 0, [System.IntPtr]::Zero, [System.IntPtr]::Zero)

Add-Type -AssemblyName System.Windows.Forms
[System.Windows.Forms.MessageBox]::Show($texte, 'Babiole') | Out-Null
