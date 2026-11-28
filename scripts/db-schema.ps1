$ErrorActionPreference = "Stop"
$Root = Split-Path $PSScriptRoot -Parent
$schema = Join-Path $Root "backend\schema.sql"

Write-Host "Importing schema into local Docker MySQL..."
Get-Content $schema -Raw | docker compose -f (Join-Path $Root "docker-compose.dev.yml") exec -T mysql `
  mysql -uqcapp -plocal_dev_pass qc_dashboard
if ($LASTEXITCODE -ne 0) { exit $LASTEXITCODE }
Write-Host "Done." -ForegroundColor Green
