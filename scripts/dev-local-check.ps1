# Quick health check before/after local dev
$ErrorActionPreference = "Continue"
$Root = Split-Path $PSScriptRoot -Parent

function Test-Url($name, $url, $expect) {
  try {
    $r = Invoke-WebRequest -Uri $url -UseBasicParsing -TimeoutSec 5
    $ok = $r.StatusCode -eq $expect
    $snippet = $r.Content.Substring(0, [Math]::Min(60, $r.Content.Length)).Replace("`n", " ")
    Write-Host ("[{0}] {1} -> {2} {3}" -f $(if ($ok) { "OK" } else { "??" }), $name, $r.StatusCode, $snippet) `
      -ForegroundColor $(if ($ok) { "Green" } else { "Yellow" })
  } catch {
    Write-Host "[FAIL] $name -> $($_.Exception.Message)" -ForegroundColor Red
  }
}

Write-Host "`n--- Local dev check ---" -ForegroundColor Cyan
Test-Url "Frontend" "http://localhost:8080/" 200
Test-Url "API health" "http://127.0.0.1:4000/health" 200
Test-Url "API auth/me (expect 401 JSON)" "http://127.0.0.1:4000/api/auth/me" 401

Push-Location (Join-Path $Root "backend")
if (Test-Path ".env.local") {
  Write-Host "`nUsing backend/.env.local for DB test" -ForegroundColor DarkGray
}
npx tsx scripts/test-db-connection.ts
Pop-Location

Write-Host "`nRun full stack: npm run dev:local`n" -ForegroundColor Cyan
