@echo off
title Smart Local Tourism Business Portal - Karnataka
cd /d "%~dp0"

echo ================================================
echo  Smart Local Tourism Business Portal - Karnataka
echo  Think Smart and Trip Smart
echo ================================================
echo.

if not exist "package.json" (
  echo ERROR: package.json was not found in this folder.
  echo Put START-PORTAL.bat inside the karnataka-tourism-portal folder,
  echo next to package.json, then double-click it again.
  echo.
  pause
  exit /b 1
)

where node >nul 2>nul
if errorlevel 1 (
  echo ERROR: Node.js was not found. Install Node.js 22.5 or newer
  echo from https://nodejs.org then double-click START-PORTAL.bat again.
  echo.
  pause
  exit /b 1
)

where npm.cmd >nul 2>nul
if errorlevel 1 (
  echo ERROR: npm was not found. Install Node.js 22.5 or newer
  echo from https://nodejs.org then double-click START-PORTAL.bat again.
  echo.
  pause
  exit /b 1
)

echo Your Node.js version:
node --version
echo The backend database needs Node.js v22.5 or newer.
echo.

if not exist "node_modules\vite\bin\vite.js" (
  echo First run: installing packages. This can take 1-2 minutes...
  echo.
  call npm.cmd install
  if errorlevel 1 (
    echo.
    echo ERROR: npm install failed. Check your internet connection,
    echo then double-click START-PORTAL.bat again.
    echo.
    pause
    exit /b 1
  )
  echo.
  echo Install finished.
  echo.
)

if not exist "dist\index.html" (
  echo Building the portal frontend. This takes a few seconds...
  echo.
  call npm.cmd run build
  if errorlevel 1 (
    echo.
    echo ERROR: build failed. Read the error above, then try again.
    echo.
    pause
    exit /b 1
  )
  echo.
  echo Build finished.
  echo.
)

echo Starting backend + database + portal...
echo Your browser will open http://127.0.0.1:4000 in a few seconds.
echo Wait for the message: Backend + database ready
echo Keep this window open while you use the portal.
echo Press Ctrl+C in this window to stop it.
echo.

start /b cmd /c "timeout /t 5 >nul & start http://127.0.0.1:4000"

call npm.cmd start

echo.
echo The portal has stopped.
pause
