# Local dev workflow: Docker MySQL + backend :4000 + frontend :8080
# Usage (from main dash folder):
#   npm run dev:local
#   npm run dev:local -- -SkipDb
#   npm run dev:local -- -WithPhpMyAdmin

param(
  [switch]$SkipDb,
  [switch]$WithPhpMyAdmin
)

$ErrorActionPreference = "Stop"
$Root = Split-Path $PSScriptRoot -Parent
Set-Location $Root

function Write-Step($msg) {
  Write-Host ""
  Write-Host "==> $msg" -ForegroundColor Cyan
}

function Test-DockerEngine {
  if (-not (Get-Command docker -ErrorAction SilentlyContinue)) {
    return $false
  }
  docker info 2>&1 | Out-Null
  return $LASTEXITCODE -eq 0
}

function Show-DockerHelp {
  Write-Host ""
  Write-Host "Docker Desktop is not running (or the engine is not ready)." -ForegroundColor Red
  Write-Host ""
  Write-Host "Option A - local MySQL with Docker:" -ForegroundColor Yellow
  Write-Host "  1. Start Docker Desktop from the Start menu"
  Write-Host "  2. Wait until it shows Running"
  Write-Host "  3. Run again: npm run dev:local"
  Write-Host ""
  Write-Host "Option B - remote DB via SSH tunnel (no Docker):" -ForegroundColor Yellow
  Write-Host "  1. In another terminal, open the tunnel to your server"
  Write-Host "  2. Run: npm run dev:tunnel"
  Write-Host ""
}

Write-Step "QC Dashboard - local dev"

# --- .env.local for backend (Docker MySQL on :3306) ---
$envLocal = Join-Path $Root "backend\.env.local"
$envLocalExample = Join-Path $Root "backend\.env.local.example"
if ($SkipDb) {
  $env:QC_SKIP_ENV_LOCAL = "1"
  Write-Host "Tunnel mode: using backend/.env only (ignoring .env.local)." -ForegroundColor DarkGray
}
elseif (-not (Test-Path $envLocal)) {
  if (Test-Path $envLocalExample) {
    Copy-Item $envLocalExample $envLocal
    Write-Host "Created backend/.env.local from example (Docker MySQL settings)." -ForegroundColor Yellow
  }
  else {
    Write-Host "Warning: backend/.env.local.example missing. Configure backend/.env manually." -ForegroundColor Yellow
  }
}

# --- Docker MySQL ---
if (-not $SkipDb) {
  Write-Step "Starting MySQL (docker-compose.dev.yml)"
  if (-not (Test-DockerEngine)) {
    Show-DockerHelp
    exit 1
  }

  if ($WithPhpMyAdmin) {
    docker compose -f docker-compose.dev.yml --profile tools up -d mysql
  }
  else {
    docker compose -f docker-compose.dev.yml up -d mysql
  }
  if ($LASTEXITCODE -ne 0) {
    Show-DockerHelp
    exit 1
  }

  Write-Host "Waiting for MySQL healthcheck..."
  $deadline = (Get-Date).AddMinutes(2)
  do {
    $status = docker compose -f docker-compose.dev.yml ps --format json mysql 2>$null | ConvertFrom-Json
    if ($status -and $status.Health -eq "healthy") { break }
    Start-Sleep -Seconds 2
  } while ((Get-Date) -lt $deadline)

  $tables = docker compose -f docker-compose.dev.yml exec -T mysql mysql -uqcapp -plocal_dev_pass qc_dashboard -N -e "SHOW TABLES LIKE 'users';" 2>$null
  if (-not $tables) {
    Write-Step "Importing schema (first run)"
    Get-Content (Join-Path $Root "backend\schema.sql") -Raw | docker compose -f docker-compose.dev.yml exec -T mysql mysql -uqcapp -plocal_dev_pass qc_dashboard
    if ($LASTEXITCODE -ne 0) { exit $LASTEXITCODE }
    Write-Host "Schema imported." -ForegroundColor Green
  }
  else {
    Write-Host "Database already has tables - skipping schema import." -ForegroundColor DarkGray
  }

  if ($WithPhpMyAdmin) {
    docker compose -f docker-compose.dev.yml --profile tools up -d phpmyadmin
    Write-Host "phpMyAdmin: http://localhost:9090 (user qcapp / local_dev_pass)" -ForegroundColor DarkGray
  }
}
else {
  Write-Host "Skipping Docker (-SkipDb). Using backend/.env + .env.local for DB." -ForegroundColor DarkGray
}

# --- Dependencies ---
if (-not (Test-Path (Join-Path $Root "node_modules"))) {
  Write-Step "npm install (frontend)"
  npm install
}
if (-not (Test-Path (Join-Path $Root "backend\node_modules"))) {
  Write-Step "npm install (backend)"
  npm install --prefix backend
}

# --- DB connectivity check ---
Write-Step "Testing database connection"
Push-Location (Join-Path $Root "backend")
npx tsx scripts/test-db-connection.ts
if ($LASTEXITCODE -ne 0) {
  Pop-Location
  Write-Host ""
  Write-Host "Fix DB settings in backend/.env.local then retry." -ForegroundColor Red
  exit 1
}
Pop-Location

Write-Step "Starting backend (:4000) and frontend (:8080)"
Write-Host ""
Write-Host "  App:  http://localhost:8080" -ForegroundColor Green
Write-Host "  API:  http://localhost:4000/health" -ForegroundColor Green
Write-Host "  First visit: Sign up - first user becomes manager." -ForegroundColor Green
Write-Host ""
Write-Host "  Press Ctrl+C to stop frontend (MySQL container keeps running)." -ForegroundColor DarkGray
Write-Host "  Stop DB: npm run db:down" -ForegroundColor DarkGray
Write-Host ""

$backendCmd = "`$env:QC_SKIP_ENV_LOCAL='$($env:QC_SKIP_ENV_LOCAL)'; Set-Location '$Root\backend'; Write-Host 'Backend API :4000' -ForegroundColor Blue; npm run dev"
Start-Process powershell -ArgumentList "-NoExit", "-Command", $backendCmd
Start-Sleep -Seconds 2
Set-Location $Root
npm run dev
