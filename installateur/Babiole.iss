; Installateur de Babiole (Babiole-<version>-setup.exe), fait avec Inno Setup 6
; (https://jrsoftware.org/isinfo.php), sur le modèle de celui de Prunel.
;
; Installe pour l'utilisateur courant, sans droits administrateur (pas de fenêtre « Autoriser »
; de Windows) : dans %LOCALAPPDATA%\Programs\Babiole. Ajoute Babiole au menu Démarrer, au
; Bureau (case cochée par défaut) et à « Paramètres > Applications » de Windows (pour le
; désinstaller), et associe les fichiers .babiole (icône, double-clic, vignette d'aperçu).
; Les designs (Images\Babiole), les réglages (%APPDATA%\Babiole) et la mémoire de la fenêtre
; (%LOCALAPPDATA%\Babiole) ne sont jamais touchés, ni à la mise à jour ni à la désinstallation.
;
; Contenu (dossier « paquet », préparé par installateur\preparer.ps1) :
;   Babiole.exe et le kit WebView2  la fenêtre ; démarre elle-même le serveur caché
;   node\node.exe                   Node.js, pour le serveur local
;   serveur\babiole-serveur.mjs     le serveur (serveur/production.ts), sur 127.0.0.1 seulement
;   app\                            l'application construite (npm run build)
;   apercu\ApercuBabiole.dll        les vignettes des fichiers .babiole dans l'Explorateur
;   licences\                       licences de Babiole et des éléments tiers
;
; Compilé par preparer.ps1 :
;   ISCC.exe /DAppVersion=0.1.0 /DPaquet=<dossier paquet> /DSortie=<dossier> Babiole.iss
;
; Enregistré en UTF-8 AVEC BOM : Inno Setup lit alors correctement les accents.

#ifndef AppVersion
  #define AppVersion "0.0.0"
#endif
#ifndef Paquet
  #define Paquet "paquet"
#endif
#ifndef Sortie
  #define Sortie "sortie"
#endif

[Setup]
; Identifie Babiole dans Windows : ne jamais le changer, sinon une mise à jour serait un
; second programme.
AppId={{ABF097AA-FAC4-48E5-8CF8-8107C9D0287E}
AppName=Babiole
AppVersion={#AppVersion}
AppVerName=Babiole {#AppVersion}
AppPublisher=Kopolito
AppPublisherURL=https://kopol.xyz/babiole/
AppSupportURL=https://github.com/Kopolitoo/Babiole/issues
VersionInfoVersion={#AppVersion}
; Pour l'utilisateur courant : pas de droits administrateur, donc pas de fenêtre de Windows
; à valider. {autopf} devient alors %LOCALAPPDATA%\Programs.
PrivilegesRequired=lowest
ArchitecturesAllowed=x64compatible
ArchitecturesInstallIn64BitMode=x64compatible
DefaultDirName={autopf}\Babiole
; Le moins de pages possible (chaque clic est un effort au regard) : ni dossier ni dossier du
; menu Démarrer à choisir ; la langue est celle de Windows (français ou anglais).
DisableDirPage=yes
DisableProgramGroupPage=yes
; La seule page avant la copie est la case « Raccourci sur le Bureau » : son bouton devient
; « Installer », la case ne coûte aucun clic de plus.
DisableReadyPage=yes
ShowLanguageDialog=no
LanguageDetectionMethod=uilanguage
; Babiole est fermé par le [Code] ci-dessous, sans question.
CloseApplications=no
; Les associations de fichiers ont changé : l'Explorateur rafraîchit les icônes.
ChangesAssociations=yes
WizardStyle=modern
SetupIconFile={#Paquet}\babiole.ico
UninstallDisplayIcon={app}\Babiole.exe
UninstallDisplayName=Babiole
OutputDir={#Sortie}
OutputBaseFilename=Babiole-{#AppVersion}-setup
Compression=lzma2/max
SolidCompression=yes

[Languages]
Name: "fr"; MessagesFile: "compiler:Languages\French.isl"
Name: "en"; MessagesFile: "compiler:Default.isl"

[CustomMessages]
fr.TypeBabiole=Design Babiole
en.TypeBabiole=Babiole design
fr.OuvrirBabiole=Ouvrir avec Babiole
en.OuvrirBabiole=Open with Babiole

[Tasks]
; Raccourci sur le Bureau, coché par défaut (la case garde le dernier choix à une mise à jour).
Name: "desktopicon"; Description: "{cm:CreateDesktopIcon}"; GroupDescription: "{cm:AdditionalIcons}"

[InstallDelete]
; L'application et le serveur sont vidés avant la copie : aucun ancien fichier ne reste.
Type: filesandordirs; Name: "{app}\app"
Type: filesandordirs; Name: "{app}\serveur"
Type: filesandordirs; Name: "{app}\node"

[Files]
Source: "{#Paquet}\*"; DestDir: "{app}"; Excludes: "*.pdb,*.log,\apercu"; Flags: ignoreversion recursesubdirs createallsubdirs
; La DLL des vignettes est souvent tenue ouverte par l'Explorateur : sans « ignoreversion »,
; elle n'est remplacée que si sa version change (à augmenter dans ApercuBabiole.cs si on la modifie).
Source: "{#Paquet}\apercu\ApercuBabiole.dll"; DestDir: "{app}\apercu"

[Icons]
Name: "{autoprograms}\Babiole"; Filename: "{app}\Babiole.exe"; WorkingDir: "{app}"
Name: "{autodesktop}\Babiole"; Filename: "{app}\Babiole.exe"; WorkingDir: "{app}"; Tasks: desktopicon

[Registry]
; Fichiers .babiole : icône de Babiole, double-clic = ouvrir dans Babiole (même nom de type que
; Associer-fichiers-Babiole.bat de la version de développement, qui est ainsi remplacée).
Root: HKA; Subkey: "Software\Classes\.babiole"; ValueType: string; ValueName: ""; ValueData: "Babiole.Design"; Flags: uninsdeletevalue uninsdeletekeyifempty
Root: HKA; Subkey: "Software\Classes\Babiole.Design"; ValueType: string; ValueName: ""; ValueData: "{cm:TypeBabiole}"; Flags: uninsdeletekey
Root: HKA; Subkey: "Software\Classes\Babiole.Design\DefaultIcon"; ValueType: string; ValueName: ""; ValueData: """{app}\babiole.ico"",0"
Root: HKA; Subkey: "Software\Classes\Babiole.Design\shell\open"; ValueType: string; ValueName: ""; ValueData: "{cm:OuvrirBabiole}"
Root: HKA; Subkey: "Software\Classes\Babiole.Design\shell\open\command"; ValueType: string; ValueName: ""; ValueData: """{app}\Babiole.exe"" ""%1"""
; Vignette d'aperçu (outils\apercu\ApercuBabiole.cs), comme outils\associer-fichiers.ps1.
Root: HKA; Subkey: "Software\Classes\CLSID\{{6f1c3b52-8a4e-4d0b-9c2f-5b7a1e3d9c41}"; ValueType: string; ValueName: ""; ValueData: "Aperçu des designs Babiole"; Flags: uninsdeletekey
Root: HKA; Subkey: "Software\Classes\CLSID\{{6f1c3b52-8a4e-4d0b-9c2f-5b7a1e3d9c41}\InprocServer32"; ValueType: string; ValueName: ""; ValueData: "mscoree.dll"
Root: HKA; Subkey: "Software\Classes\CLSID\{{6f1c3b52-8a4e-4d0b-9c2f-5b7a1e3d9c41}\InprocServer32"; ValueType: string; ValueName: "ThreadingModel"; ValueData: "Both"
Root: HKA; Subkey: "Software\Classes\CLSID\{{6f1c3b52-8a4e-4d0b-9c2f-5b7a1e3d9c41}\InprocServer32"; ValueType: string; ValueName: "Class"; ValueData: "Babiole.ApercuBabiole"
Root: HKA; Subkey: "Software\Classes\CLSID\{{6f1c3b52-8a4e-4d0b-9c2f-5b7a1e3d9c41}\InprocServer32"; ValueType: string; ValueName: "Assembly"; ValueData: "ApercuBabiole, Version=0.0.0.0, Culture=neutral, PublicKeyToken=null"
Root: HKA; Subkey: "Software\Classes\CLSID\{{6f1c3b52-8a4e-4d0b-9c2f-5b7a1e3d9c41}\InprocServer32"; ValueType: string; ValueName: "RuntimeVersion"; ValueData: "v4.0.30319"
Root: HKA; Subkey: "Software\Classes\CLSID\{{6f1c3b52-8a4e-4d0b-9c2f-5b7a1e3d9c41}\InprocServer32"; ValueType: string; ValueName: "CodeBase"; ValueData: "{code:AdresseApercu}"
Root: HKA; Subkey: "Software\Classes\.babiole\ShellEx\{{e357fccd-a995-4576-b01f-234630154e96}"; ValueType: string; ValueName: ""; ValueData: "{{6f1c3b52-8a4e-4d0b-9c2f-5b7a1e3d9c41}"; Flags: uninsdeletekey

[Run]
; Dernière page : « Exécuter Babiole » (cochée).
Filename: "{app}\Babiole.exe"; Description: "{cm:LaunchProgram,Babiole}"; Flags: nowait postinstall skipifsilent

[UninstallDelete]
; Tout ce qui reste dans le dossier du programme (jamais les designs ni les réglages).
Type: filesandordirs; Name: "{app}"

[Code]
// Adresse file:/// de la DLL des vignettes, pour le registre (CodeBase).
function AdresseApercu(Param: String): String;
begin
  Result := ExpandConstant('{app}\apercu\ApercuBabiole.dll');
  StringChangeEx(Result, '\', '/', True);
  Result := 'file:///' + Result;
end;

// Ferme les fenêtres de Babiole et son serveur caché (le node.exe de ce dossier seulement,
// jamais un autre programme Node.js) : les fichiers d'un programme ouvert ne se remplacent pas.
procedure FermerBabiole;
var
  Commande, Dossier: String;
  ResultCode: Integer;
begin
  // Une apostrophe dans le chemin (nom d'utilisateur) est doublée pour PowerShell.
  Dossier := ExpandConstant('{app}');
  StringChangeEx(Dossier, '''', '''''', True);
  Commande := '-NoProfile -ExecutionPolicy Bypass -Command "'
    + '$d = ''' + Dossier + '\''; '
    + '$p = @(Get-Process -Name Babiole, node -ErrorAction SilentlyContinue | Where-Object { $_.Path -and $_.Path.StartsWith($d, [StringComparison]::OrdinalIgnoreCase) }); '
    + 'if ($p) { $p | Stop-Process -Force; Start-Sleep -Seconds 1 }"';
  Exec(ExpandConstant('{sys}\WindowsPowerShell\v1.0\powershell.exe'), Commande, '', SW_HIDE, ewWaitUntilTerminated, ResultCode);
end;

function PrepareToInstall(var NeedsRestart: Boolean): String;
begin
  FermerBabiole;
  Result := '';
end;

function InitializeUninstall: Boolean;
begin
  FermerBabiole;
  Result := True;
end;
