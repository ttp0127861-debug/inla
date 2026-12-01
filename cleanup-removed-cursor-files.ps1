# Removes Cursor rule/skill files that were deleted or renamed in the rules bundle.
# Unzipping the bundle only adds/overwrites files; it never deletes. Run this after unzipping.
#
# Location: INLA/ root (next to INLA-S/, INLA-Q/, INLA-M/).
# Usage (from anywhere):
#   powershell -NoProfile -ExecutionPolicy Bypass -File <INLA>\cleanup-removed-cursor-files.ps1          # dry run: lists what would be deleted
#   powershell -NoProfile -ExecutionPolicy Bypass -File <INLA>\cleanup-removed-cursor-files.ps1 -Apply   # actually deletes
#
# Maintenance: when a rule/skill file or folder is deleted or renamed in the bundle,
# add its OLD path (relative to INLA/) under the matching sub-project below.
param([switch]$Apply)

$ErrorActionPreference = 'Stop'
$Root = $PSScriptRoot

$Removed = [ordered]@{
    'INLA' = @(
        '.cursor/rules/inla-screen-description.mdc'             # replaced by frontend-screen-ui-spec
        '.cursor/skills/inla-screen-ui-spec'                    # replaced by frontend-screen-ui-spec
    )
    'INLA-S' = @(
        'INLA-S/frontend/.cursor/frontend.mdc'                  # deprecated stub, replaced by frontend/.cursor/rules/*.mdc
        'INLA-S/frontend/.cursor/skills/frontend-ui-figma'      # renamed to frontend-ui (Figma removed)
        'INLA-S/.cursor/skills/inla-screen-ui-spec'             # replaced by frontend-screen-ui-spec
        'INLA-S/.cursor/skills/orchestrator/refuse-code-edits'  # duplicate of orchestrator.mdc
        'INLA-S/backend/.cursor/skills/backend-orchestrator'    # duplicate of backend.mdc
        'INLA-S/backend/.cursor/skills/backend-api-spec'        # merged into backend-review
        'INLA-S/backend/db/.cursor/skills/inla-s-db-scope'      # duplicate of db.mdc
    )
    'INLA-Q' = @(
    )
    'INLA-M' = @(
    )
}

# Sanity check: must run from INLA/ root
$known = @($Removed.Keys | Where-Object { Test-Path -LiteralPath (Join-Path $Root $_) })
if ($known.Count -eq 0) {
    Write-Output "ABORT: none of $($Removed.Keys -join ', ') found next to this script ($Root). Put the script in the INLA/ root."
    exit 1
}

$mode = if ($Apply) { 'DELETE' } else { 'DRY RUN' }
Write-Output "Mode: $mode   Root: $Root"
$found = 0
foreach ($project in $Removed.Keys) {
    foreach ($rel in $Removed[$project]) {
        $full = [System.IO.Path]::GetFullPath((Join-Path $Root ($rel -replace '/', '\')))
        if (-not $full.StartsWith($Root, [System.StringComparison]::OrdinalIgnoreCase)) {
            Write-Output "  SKIP (outside root): $rel"; continue
        }
        if (-not (Test-Path -LiteralPath $full)) {
            Write-Output "  already gone: $rel"; continue
        }
        $found++
        if ($Apply) {
            Remove-Item -LiteralPath $full -Recurse -Force
            Write-Output "  deleted:      $rel"
        }
        else {
            Write-Output "  would delete: $rel"
        }
    }
}

if (-not $Apply -and $found -gt 0) { Write-Output "Run again with -Apply to delete $found item(s)." }
if ($found -eq 0) { Write-Output 'Nothing to delete.' }
