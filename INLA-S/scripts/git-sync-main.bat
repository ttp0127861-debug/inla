@echo off
setlocal EnableExtensions
rem Bring the local repo to the latest origin/main before a deploy.
rem Called by the deploy-*.bat scripts. Exit code 0 = synced, 1 = stop the deploy.
rem Set SKIP_GIT_SYNC=1 to deploy the working tree as it is (no fetch, no switch, no merge).

if "%SKIP_GIT_SYNC%"=="1" (
    echo [git-sync] SKIP_GIT_SYNC=1: deploying the local working tree without updating it.
    exit /b 0
)

where git >nul 2>&1
if errorlevel 1 (
    echo [git-sync] git is not on PATH. Install Git or set SKIP_GIT_SYNC=1.
    exit /b 1
)

set "REPO="
for /f "usebackq delims=" %%i in (`git -C "%~dp0." rev-parse --show-toplevel 2^>nul`) do set "REPO=%%i"
if not defined REPO (
    echo [git-sync] %~dp0 is not inside a git repository.
    exit /b 1
)

echo ========================================
echo Updating code to the latest origin/main
echo ========================================

set "BRANCH="
for /f "usebackq delims=" %%i in (`git -C "%REPO%" rev-parse --abbrev-ref HEAD`) do set "BRANCH=%%i"
if /I not "%BRANCH%"=="main" (
    echo [git-sync] Current branch is "%BRANCH%". Switching to main...
    git -C "%REPO%" switch main
    if errorlevel 1 (
        echo [git-sync] Could not switch to main. Commit or stash your changes, then deploy again.
        exit /b 1
    )
)

git -C "%REPO%" fetch origin main
if errorlevel 1 (
    echo [git-sync] git fetch origin main failed. Check the network or GitHub access.
    exit /b 1
)

set "AHEAD=0"
for /f "usebackq delims=" %%i in (`git -C "%REPO%" rev-list --count origin/main..HEAD`) do set "AHEAD=%%i"
if not "%AHEAD%"=="0" (
    echo [git-sync] Local main has %AHEAD% commit^(s^) that are not on origin/main. Push or drop them first,
    echo [git-sync] or set SKIP_GIT_SYNC=1 to deploy the local code on purpose.
    exit /b 1
)

git -C "%REPO%" merge --ff-only origin/main
if errorlevel 1 (
    echo [git-sync] Could not fast-forward to origin/main. Local changes probably conflict with the update.
    echo [git-sync] Commit or stash them ^(git status^), then deploy again.
    exit /b 1
)

set "DIRTY="
for /f "usebackq delims=" %%i in (`git -C "%REPO%" status --porcelain --untracked-files=no`) do set "DIRTY=1"
if defined DIRTY (
    echo [git-sync] WARNING: these tracked files have local changes and will be deployed as they are:
    git -C "%REPO%" status --short --untracked-files=no
)

echo [git-sync] Deploying main at:
git -C "%REPO%" log -1 --oneline
echo.
exit /b 0
