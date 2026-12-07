@echo off
rem Lance Babiole : installe les dependances au premier lancement, puis ouvre le navigateur.
chcp 65001 >nul
cd /d "%~dp0"

where node >nul 2>nul
if errorlevel 1 (
  echo Node.js est introuvable. Installez-le depuis https://nodejs.org puis relancez ce fichier.
  pause
  exit /b 1
)

if not exist node_modules (
  echo Premier lancement : installation des dependances...
  call npm ci
  if errorlevel 1 (
    echo Linstallation a echoue.
    pause
    exit /b 1
  )
)

echo Babiole demarre. Fermez cette fenetre pour larreter.
call npm run dev -- --open
pause
