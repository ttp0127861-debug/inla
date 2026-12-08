@echo off
setlocal EnableExtensions
cd /d "%~dp0"

rem Always deploy the latest origin/main: update the repo, then run the updated copy of this
rem script (the block is parsed once, so it is safe even when the pull changes this file).
rem SKIP_GIT_SYNC=1 deploys the working tree as it is. See scripts\git-sync-main.bat.
if not defined INLA_GIT_SYNCED (
    call "%~dp0..\scripts\git-sync-main.bat"
    if errorlevel 1 (
        echo Deploy stopped: the code could not be updated to the latest origin/main.
        if /I not "%~1"=="nopause" pause
        exit /b 1
    )
    set "INLA_GIT_SYNCED=1"
    call "%~f0" %*
    exit /b
)

echo ========================================
echo Packaging backend API modules
echo ========================================

call "%~dp0customer\deploy-customer-api.bat" package
if errorlevel 1 (
    echo customer package failed.
    pause
    exit /b 1
)

call "%~dp0quotation\deploy-quotation-api.bat" package
if errorlevel 1 (
    echo quotation package failed.
    pause
    exit /b 1
)

call "%~dp0users\deploy-user-api.bat" package
if errorlevel 1 (
    echo users package failed.
    pause
    exit /b 1
)

call "%~dp0configuration\deploy-configuration-api.bat" package
if errorlevel 1 (
    echo configuration package failed.
    pause
    exit /b 1
)

call "%~dp0s3\deploy-s3-api.bat" package
if errorlevel 1 (
    echo s3 package failed.
    pause
    exit /b 1
)

if not defined DATABASE_URL (
    echo DATABASE_URL is not set. Set Neon connection string before deploy, e.g.:
    echo   set DATABASE_URL=postgresql://...
    pause
    exit /b 1
)

set AWS_PROFILE=inla-admin
set TF_DIR=%~dp0..\terraform\api

echo.
echo ========================================
echo Terraform init + apply (all API Lambdas)
echo ========================================
cd /d "%TF_DIR%"
call terraform init
if errorlevel 1 (
    echo terraform init failed.
    pause
    exit /b 1
)
call terraform apply -auto-approve
if errorlevel 1 (
    echo terraform apply failed.
    pause
    exit /b 1
)

echo.
echo ========================================
echo All API modules deployed.
echo ========================================
pause
exit /b 0
