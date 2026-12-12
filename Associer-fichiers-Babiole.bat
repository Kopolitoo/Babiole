@echo off
rem A lancer une fois : les fichiers .babiole prennent l'icone de Babiole et s'ouvrent d'un double-clic.
rem Pour defaire : Associer-fichiers-Babiole.bat retirer
cd /d "%~dp0"
if /i "%~1"=="retirer" (
  powershell -NoProfile -ExecutionPolicy Bypass -File "%~dp0outils\associer-fichiers.ps1" -Retirer
) else (
  powershell -NoProfile -ExecutionPolicy Bypass -File "%~dp0outils\associer-fichiers.ps1"
)
