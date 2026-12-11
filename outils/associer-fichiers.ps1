# Associe les fichiers .babiole a Babiole pour l'utilisateur courant (sans droits administrateur) :
# icone de Babiole, et double-clic = ouvrir dans Babiole. -Retirer defait l'association.
param([switch]$Retirer)
$ErrorActionPreference = 'Stop'
$racine = Split-Path -Parent $PSScriptRoot
$classes = 'HKCU:\Software\Classes'
$type = 'Babiole.Design'

if ($Retirer) {
  Remove-Item -Recurse -Force -ErrorAction SilentlyContinue "$classes\.babiole", "$classes\$type"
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
}

# Previent l'Explorateur que les associations ont change (icones rafraichies).
Add-Type -Namespace Babiole -Name Shell -MemberDefinition '[DllImport("shell32.dll")] public static extern void SHChangeNotify(int e, int f, System.IntPtr a, System.IntPtr b);'
[Babiole.Shell]::SHChangeNotify(0x08000000, 0, [System.IntPtr]::Zero, [System.IntPtr]::Zero)

Add-Type -AssemblyName System.Windows.Forms
[System.Windows.Forms.MessageBox]::Show($texte, 'Babiole') | Out-Null
