@echo off
chcp 65001 >nul
setlocal
cd /d "%~dp0"
title Risa Block Adventure 3D - Local Server
echo.
echo ======================================================
echo   RISA BLOCK ADVENTURE 3D - START HRY
echo ======================================================
echo.
echo Spoustim maly lokalni server. Nic se neinstaluje.
echo Toto okno NEZAVIREJ, dokud Risa hraje.
echo.
powershell.exe -NoLogo -NoProfile -ExecutionPolicy Bypass -File "%~dp0start-server.ps1"
if errorlevel 1 (
  echo.
  echo Server se nepodarilo spustit.
  echo Zkus kliknout pravym tlacitkem na START_HRU.bat a zvolit Spustit.
  echo.
  pause
)
endlocal
