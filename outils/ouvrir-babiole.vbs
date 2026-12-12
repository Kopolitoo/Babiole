' Ouvre un fichier .babiole, .stl ou .obj dans Babiole sans fenetre de terminal.
' Appele par Windows lors d'un double-clic (voir outils\associer-fichiers.ps1).
Set fso = CreateObject("Scripting.FileSystemObject")
dossier = fso.GetParentFolderName(WScript.ScriptFullName)
fichier = ""
If WScript.Arguments.Count > 0 Then fichier = WScript.Arguments(0)
commande = "powershell.exe -NoProfile -ExecutionPolicy Bypass -WindowStyle Hidden -File """ & dossier & "\lancer-babiole.ps1"""
If fichier <> "" Then commande = commande & " -Fichier """ & fichier & """"
CreateObject("WScript.Shell").Run commande, 0, False
