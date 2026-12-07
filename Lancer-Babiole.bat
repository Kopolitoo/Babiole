@echo off
rem Lance Babiole : met a jour les dependances si besoin, puis ouvre le navigateur.
chcp 65001 >nul
cd /d "%~dp0"

where node >nul 2>nul
if errorlevel 1 (
  echo Node.js est introuvable. Installez-le depuis https://nodejs.org puis relancez ce fichier.
  pause
  exit /b 1
)

echo Verification des dependances...
call npm install --no-audit --no-fund --loglevel=error
if errorlevel 1 (
  if not exist node_modules (
    echo Linstallation a echoue : une connexion internet est necessaire au premier lancement.
    pause
    exit /b 1
  )
  echo Pas de connexion : on continue avec les dependances deja installees.
)

echo Babiole demarre. Fermez cette fenetre pour larreter.
call npm run dev -- --open
pause
