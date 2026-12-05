@echo off
rem MD Control: duplo clique para gravar no Git os commits preparados pelo Claude.
cd /d "%~dp0"
powershell -NoProfile -ExecutionPolicy Bypass -File "scripts\commit.ps1"
echo.
pause
