# Mechanical checks for INLA Cursor rules/skills. Read-only.
# Usage (from the rules bundle root, or pass -Root):
#   powershell -NoProfile -ExecutionPolicy Bypass -File .claude/skills/cursor-rules-review/scripts/check-rules.ps1 [-Root <path>]
# Findings are hints: verify by reading the file before reporting.
param(
    [string]$Root = (Resolve-Path (Join-Path $PSScriptRoot '..\..\..\..')).Path
)

$ErrorActionPreference = 'Stop'
$Root = (Resolve-Path -LiteralPath $Root).Path
$findings = New-Object System.Collections.Generic.List[string]

function Get-Rel([string]$p) { return $p.Substring($Root.Length).TrimStart('\', '/') -replace '\\', '/' }
function Add-Finding([string]$check, [string]$file, [int]$line, [string]$msg) {
    $loc = if ($line -gt 0) { "$(Get-Rel $file):$line" } else { Get-Rel $file }
    $findings.Add("[$check] $loc - $msg")
}
function Get-Frontmatter([string[]]$lines) {
    $fm = @{}
    if ($lines.Count -eq 0 -or $lines[0].Trim() -ne '---') { return $null }
    for ($i = 1; $i -lt $lines.Count; $i++) {
        if ($lines[$i].Trim() -eq '---') { return $fm }
        if ($lines[$i] -match '^([A-Za-z][\w-]*):\s*(.*)$') { $fm[$matches[1]] = $matches[2].Trim() }
    }
    return $null
}

# Only files inside `.cursor/` folders. Walk manually so heavy folders (node_modules, dist, .git, …)
# are never entered — the script also runs inside the real INLA repo.
$skipDirs = @('node_modules', 'dist', 'build', '.git', '.terraform', '.claude', 'coverage')
function Get-CursorFiles([string]$dir, [bool]$inCursor) {
    foreach ($item in Get-ChildItem -LiteralPath $dir -Force -ErrorAction SilentlyContinue) {
        if ($item.PSIsContainer) {
            if ($skipDirs -contains $item.Name) { continue }
            Get-CursorFiles $item.FullName ($inCursor -or $item.Name -eq '.cursor')
        }
        elseif ($inCursor -and $item.Extension -in '.md', '.mdc') { $item }
    }
}
$files = @(Get-CursorFiles $Root $false)

$deprecatedFiles = @()
foreach ($f in $files) {
    $head = Get-Content -LiteralPath $f.FullName -Encoding UTF8 -TotalCount 6
    $fm = Get-Frontmatter $head
    if ($fm -and $fm['description'] -match '^DEPRECATED') { $deprecatedFiles += (Get-Rel $f.FullName) }
}

$skillsByName = @{}

foreach ($f in $files) {
    $lines = @(Get-Content -LiteralPath $f.FullName -Encoding UTF8)
    $rel = Get-Rel $f.FullName
    $isDeprecated = $deprecatedFiles -contains $rel

    # FRONTMATTER
    $fm = Get-Frontmatter $lines
    if ($f.Extension -eq '.mdc') {
        if ($null -eq $fm) { Add-Finding 'FRONTMATTER' $f.FullName 1 'missing --- frontmatter block' }
        else {
            if (-not $fm.ContainsKey('description')) { Add-Finding 'FRONTMATTER' $f.FullName 1 'missing description' }
            if (-not $fm.ContainsKey('alwaysApply')) { Add-Finding 'FRONTMATTER' $f.FullName 1 'missing alwaysApply' }
        }
    }
    elseif ($f.Name -eq 'SKILL.md') {
        if ($null -eq $fm) { Add-Finding 'FRONTMATTER' $f.FullName 1 'missing --- frontmatter block' }
        else {
            if (-not $fm['name']) { Add-Finding 'FRONTMATTER' $f.FullName 1 'missing name' }
            if (-not $fm.ContainsKey('description')) { Add-Finding 'FRONTMATTER' $f.FullName 1 'missing description' }
            if ($fm['name']) {
                if (-not $skillsByName.ContainsKey($fm['name'])) { $skillsByName[$fm['name']] = @() }
                $skillsByName[$fm['name']] += $f.FullName
            }
        }
    }

    for ($i = 0; $i -lt $lines.Count; $i++) {
        $line = $lines[$i]; $n = $i + 1

        # ABS_PATH
        if ($line -match '(?<![\w/])[A-Za-z]:\\') { Add-Finding 'ABS_PATH' $f.FullName $n 'machine-specific absolute path' }

        # DEPRECATED_REF
        if (-not $isDeprecated) {
            foreach ($d in $deprecatedFiles) {
                $short = ($d -replace '^INLA-S/', '')
                if ($line.Contains($short)) { Add-Finding 'DEPRECATED_REF' $f.FullName $n "references deprecated $d" }
            }
        }

        # BROKEN_LINK (relative markdown links only)
        foreach ($m in [regex]::Matches($line, '\]\(([^)\s]+)\)')) {
            $target = $m.Groups[1].Value
            if ($target -match '^(https?:|mailto:|#)') { continue }
            $target = ($target -split '#')[0]
            if (-not $target) { continue }
            $full = [System.IO.Path]::GetFullPath((Join-Path $f.DirectoryName $target))
            if (-not (Test-Path -LiteralPath $full)) {
                $hint = if ($full.StartsWith($Root)) { "(resolves to $(Get-Rel $full); may live in the real repo, not this bundle)" } else { '(resolves outside bundle)' }
                Add-Finding 'BROKEN_LINK' $f.FullName $n "$target $hint"
            }
        }
    }
}

# DUP_DRIFT: same skill name, different content
# Intentional variants: inla-screen-ui-spec (full hub vs short pointer copy).
# Lines allowed to differ per copy: the module-specific last line of plan-before-implement.
$intentionalVariants = @('inla-screen-ui-spec')
$allowedDiffLine = '^Load this skill together with module rules\.'
$md5 = [System.Security.Cryptography.MD5]::Create()
function Get-NormalizedHash([string]$path) {
    $text = (@(Get-Content -LiteralPath $path -Encoding UTF8) | Where-Object { $_ -notmatch $allowedDiffLine }) -join "`n"
    return [System.BitConverter]::ToString($md5.ComputeHash([System.Text.Encoding]::UTF8.GetBytes($text)))
}
foreach ($name in $skillsByName.Keys) {
    if ($intentionalVariants -contains $name) { continue }
    $paths = $skillsByName[$name]
    if ($paths.Count -lt 2) { continue }
    $byHash = @{}
    foreach ($p in $paths) {
        $h = Get-NormalizedHash $p
        if (-not $byHash.ContainsKey($h)) { $byHash[$h] = @() }
        $byHash[$h] += (Get-Rel $p)
    }
    if ($byHash.Count -gt 1) {
        $desc = ($byHash.Values | ForEach-Object { '{' + ($_ -join ', ') + '}' }) -join ' vs '
        $findings.Add("[DUP_DRIFT] skill '$name' has $($byHash.Count) variants: $desc")
    }
}

# MODULE_COVERAGE: every backend module with its own rules must appear in routing/map files
$backend = Join-Path $Root 'INLA-S\backend'
if (Test-Path -LiteralPath $backend) {
    $modules = Get-ChildItem -LiteralPath $backend -Directory |
        Where-Object { Test-Path -LiteralPath (Join-Path $_.FullName '.cursor\rules') } |
        ForEach-Object { $_.Name }
    $routingFiles = @(
        'INLA-S/.cursor/rules/orchestrator.mdc',
        'INLA-S/.cursor/skills/orchestrator/references/inla-s-map.md',
        'INLA-S/.cursor/skills/orchestrator/specialist-prompts/SKILL.md',
        'INLA-S/backend/.cursor/rules/backend.mdc',
        'INLA-S/backend/.cursor/skills/backend-specialist-prompts/SKILL.md',
        'INLA-S/backend/.cursor/skills/backend-structure/SKILL.md',
        'INLA-S/terraform/.cursor/rules/terraform.mdc'
    )
    foreach ($rf in $routingFiles) {
        $p = Join-Path $Root ($rf -replace '/', '\')
        if (-not (Test-Path -LiteralPath $p)) { $findings.Add("[MODULE_COVERAGE] $rf - routing file not found"); continue }
        $text = Get-Content -LiteralPath $p -Encoding UTF8 -Raw
        foreach ($m in $modules) {
            # db is a shared library, not a deployed Lambda: terraform does not route to it
            if ($rf -like 'INLA-S/terraform/*' -and $m -eq 'db') { continue }
            $pattern = "(backend/$m\b|``$m/?``|(?<![\w.-])$m/|\(.*\b$m\b.*\))"
            if ($text -cnotmatch $pattern) { $findings.Add("[MODULE_COVERAGE] $rf - module '$m' not mentioned") }
        }
    }
}

if ($findings.Count -eq 0) { Write-Output 'OK - no mechanical findings.' }
else {
    $findings | Sort-Object | ForEach-Object { Write-Output $_ }
    Write-Output ''
    Write-Output "Total: $($findings.Count) finding(s)."
    $findings | ForEach-Object { ($_ -split '\]')[0].TrimStart('[') } | Group-Object | ForEach-Object { Write-Output ("  {0,-16} {1}" -f $_.Name, $_.Count) }
}
