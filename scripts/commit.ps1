# MD Control: grava os commits preparados pelo Claude.
# Cada commit está em .commits\NN-nome.json:
#   { "message": "texto do commit", "files": ["caminho/a", "caminho/b"] }
# São gravados por ordem de nome. "files": ["*"] grava todas as alterações.

$ErrorActionPreference = "Continue"
[Console]::OutputEncoding = [System.Text.Encoding]::UTF8
Set-Location (Split-Path -Parent $PSScriptRoot)

if (-not (Get-Command git -ErrorAction SilentlyContinue)) {
  Write-Host "O Git não está instalado. Instala com: winget install Git.Git"
  exit 1
}

# Formato antigo: .commit-msg sozinho
if ((Test-Path ".commit-msg") -and -not (Test-Path ".commits")) {
  $msg = (Get-Content ".commit-msg" -Raw -Encoding UTF8)
  if ($msg -and $msg.Trim()) {
    New-Item -ItemType Directory -Force ".commits" | Out-Null
    @{ message = $msg; files = @("*") } | ConvertTo-Json | Set-Content ".commits\00-legacy.json" -Encoding UTF8
  }
}
if (Test-Path ".commit-msg") { Remove-Item ".commit-msg" -Force }

$queue = @(Get-ChildItem ".commits" -Filter "*.json" -ErrorAction SilentlyContinue | Sort-Object Name)
if ($queue.Count -eq 0) {
  Write-Host "Não há commits preparados."
  git status --short
  exit 0
}

$done = 0
foreach ($item in $queue) {
  $c = Get-Content $item.FullName -Raw -Encoding UTF8 | ConvertFrom-Json
  Write-Host ""
  Write-Host ("== " + ($c.message -split "`n")[0])
  if ($c.files -contains "*") {
    git add -A
  } else {
    foreach ($f in $c.files) {
      if (Test-Path -LiteralPath $f) { git add -- "$f" } else { git add -A -- "$f" }
    }
  }
  $staged = git diff --cached --name-only
  if (-not $staged) {
    Write-Host "   (nada para gravar, já estava gravado)"
    Remove-Item $item.FullName
    continue
  }
  $staged | ForEach-Object { Write-Host "   $_" }
  $tmp = New-TemporaryFile
  [System.IO.File]::WriteAllText($tmp.FullName, $c.message, (New-Object System.Text.UTF8Encoding $false))
  git commit -q -F $tmp.FullName
  $ok = $LASTEXITCODE -eq 0
  Remove-Item $tmp.FullName
  if (-not $ok) {
    Write-Host "O commit falhou. Os restantes ficam na fila."
    exit 1
  }
  Remove-Item $item.FullName
  $done++
}

if (-not (Get-ChildItem ".commits" -ErrorAction SilentlyContinue)) { Remove-Item ".commits" -Force -ErrorAction SilentlyContinue }

Write-Host ""
Write-Host "$done commit(s) gravado(s). Últimos commits:"
git log --oneline -8
