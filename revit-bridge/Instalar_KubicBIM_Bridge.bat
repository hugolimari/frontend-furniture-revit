@echo off
setlocal
title KubicBIM Live Bridge - Instalador pyRevit
powershell -NoProfile -ExecutionPolicy Bypass -File "%~dp0install_pyrevit_bridge.ps1" %*
echo.
pause
endlocal
