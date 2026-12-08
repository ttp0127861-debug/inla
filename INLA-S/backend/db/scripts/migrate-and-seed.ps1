# Migrate pending SQL, then seed dev customers and quotations.
# Dev only. Does not run when NODE_ENV=production.
#
# From backend/db:
#   .\scripts\migrate-and-seed.ps1
#   .\scripts\migrate-and-seed.ps1 -Refresh
#
# DATABASE_URL comes from the shell, else backend/db/.env, else backend/.env.
# The quotation seed also writes attachment objects to the dev S3 bucket: AWS_PROFILE defaults to inla-admin.

param(
  [switch]$Refresh
)

$ErrorActionPreference = "Stop"

if ($env:NODE_ENV -eq "production") {
  Write-Error "Refusing to migrate and seed when NODE_ENV=production."
  exit 1
}

$dbRoot = (Resolve-Path (Join-Path $PSScriptRoot "..")).Path

function Read-DatabaseUrlFromFile([string]$Path) {
  if (-not (Test-Path $Path)) { return $null }
  foreach ($line in Get-Content -Path $Path) {
    if ($line -match '^\s*DATABASE_URL\s*=\s*(.*)\s*$') {
      $value = $Matches[1].Trim().Trim('"').Trim("'")
      if ($value) { return $value }
    }
  }
  return $null
}

if (-not $env:DATABASE_URL -or -not $env:DATABASE_URL.Trim()) {
  $env:DATABASE_URL = Read-DatabaseUrlFromFile (Join-Path $dbRoot ".env")
  if (-not $env:DATABASE_URL) {
    $env:DATABASE_URL = Read-DatabaseUrlFromFile (Join-Path $dbRoot "..\.env")
  }
}

if (-not $env:DATABASE_URL -or -not $env:DATABASE_URL.Trim()) {
  Write-Error "DATABASE_URL is not set. Set it in the shell, backend/db/.env, or backend/.env."
  exit 1
}

if (-not $env:AWS_PROFILE) { $env:AWS_PROFILE = "inla-admin" }

Set-Location $dbRoot

function Invoke-Npm([string[]]$NpmArgs) {
  & npm @NpmArgs
  if ($LASTEXITCODE -ne 0) { exit $LASTEXITCODE }
}

Write-Host "Migrate"
Invoke-Npm @("run", "migrate")

if ($Refresh) {
  Write-Host "Remove quotation seed, then customer seed"
  Invoke-Npm @("run", "seed:quotations:dev:down")
  Invoke-Npm @("run", "seed:dev:down")
}

Write-Host "Seed customers"
Invoke-Npm @("run", "seed:dev")

Write-Host "Seed quotations"
Invoke-Npm @("run", "seed:quotations:dev")

Write-Host "Done."
