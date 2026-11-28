# Remote DB via SSH tunnel + dev servers (no Docker).
# Usage: npm run dev:tunnel

$ErrorActionPreference = "Stop"
$Root = Split-Path $PSScriptRoot -Parent
$TunnelScript = Join-Path (Split-Path $Root -Parent) "qc-db-local\mysql-tunnel.ps1"

function Write-Step($msg) {
  Write-Host ""
  Write-Host "==> $msg" -ForegroundColor Cyan
}

function Test-PortListening($port) {
  $conn = Get-NetTCPConnection -LocalPort $port -State Listen -ErrorAction SilentlyContinue
  return [bool]$conn
}

function Wait-Port($port, $timeoutSec, $label) {
  $deadline = (Get-Date).AddSeconds($timeoutSec)
  while ((Get-Date) -lt $deadline) {
    if (Test-PortListening $port) { return $true }
    Start-Sleep -Seconds 2
  }
  return $false
}

Set-Location $Root
$env:QC_SKIP_ENV_LOCAL = "1"

Write-Step "QC Dashboard - tunnel mode (remote MySQL)"

# --- SSH tunnel ---
if (Test-PortListening 3307) {
  Write-Host "Port 3307 already open - using existing tunnel." -ForegroundColor Green
}
else {
  if (-not (Test-Path $TunnelScript)) {
    Write-Host "Missing: $TunnelScript" -ForegroundColor Red
    exit 1
  }
  Write-Step "Opening SSH tunnel window"
  Write-Host "Enter your VPS password in the new window if asked." -ForegroundColor Yellow
  Start-Process powershell -ArgumentList @(
    "-NoExit", "-ExecutionPolicy", "Bypass", "-File", $TunnelScript
  )
  Write-Host "Waiting for tunnel on 127.0.0.1:3307 ..."
  if (-not (Wait-Port 3307 120 "tunnel")) {
    Write-Host "Tunnel did not start in 2 minutes. Check the tunnel window for errors." -ForegroundColor Red
    exit 1
  }
  Write-Host "Tunnel is up." -ForegroundColor Green
}

# --- Dependencies ---
if (-not (Test-Path (Join-Path $Root "node_modules"))) { npm install }
if (-not (Test-Path (Join-Path $Root "backend\node_modules"))) { npm install --prefix backend }

# --- DB test ---
Write-Step "Testing remote database connection"
Push-Location (Join-Path $Root "backend")
npx tsx scripts/test-db-connection.ts
if ($LASTEXITCODE -ne 0) {
  Pop-Location
  Write-Host "DB connection failed. Is the tunnel window still open?" -ForegroundColor Red
  exit 1
}
Pop-Location

Write-Step "Starting app"
Write-Host ""
Write-Host "  App:  http://localhost:8080" -ForegroundColor Green
Write-Host "  API:  http://localhost:4000/health" -ForegroundColor Green
Write-Host "  Keep the SSH tunnel window open while you work." -ForegroundColor DarkGray
Write-Host ""

$backendCmd = "`$env:QC_SKIP_ENV_LOCAL='1'; Set-Location '$Root\backend'; Write-Host 'Backend API :4000' -ForegroundColor Blue; npm run dev"
if (-not (Test-PortListening 4000)) {
  Start-Process powershell -ArgumentList "-NoExit", "-Command", $backendCmd
  Start-Sleep -Seconds 3
}
else {
  Write-Host "Backend already on :4000 - skipping." -ForegroundColor DarkGray
}

if (Test-PortListening 8080) {
  Write-Host "Frontend already on :8080 - open http://localhost:8080" -ForegroundColor DarkGray
}
else {
  Set-Location $Root
  npm run dev
}
