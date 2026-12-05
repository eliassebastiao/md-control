@echo off
rem MD Control: grava no Git o commit preparado pelo Claude.
rem A mensagem esta em .commit-msg (escrita pelo Claude). Duplo clique para gravar.
chcp 65001 >nul
cd /d "%~dp0"

where git >nul 2>nul || (echo O Git nao esta instalado. Instala com: winget install Git.Git & pause & exit /b 1)

if not exist ".commit-msg" (
  echo Nao ha nenhum commit preparado.
  echo.
  git status --short
  pause
  exit /b 0
)

echo Mensagem do commit:
echo ------------------------------------------------------------
type ".commit-msg"
echo ------------------------------------------------------------
echo.
git add -A
git status --short
echo.
git commit -F ".commit-msg"
if errorlevel 1 (
  echo.
  echo O commit nao foi gravado. Ve a mensagem acima.
  pause
  exit /b 1
)
del ".commit-msg"
echo.
echo Ultimos commits:
git log --oneline -5
echo.
pause
