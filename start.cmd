@echo off
setlocal
cd /d "%~dp0"
where node.exe >nul 2>nul
if errorlevel 1 (
  echo Please install Node.js 22 or newer and try again.
  pause
  exit /b 1
)
if not exist "node_modules\.package-lock.json" (
  call npm ci --ignore-scripts --no-fund --no-audit --registry=https://registry.npmjs.org
  if errorlevel 1 (
    pause
    exit /b 1
  )
)
node server.js --open
if errorlevel 1 pause
