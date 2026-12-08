@echo off
setlocal EnableExtensions
cd /d "%~dp0"

rem Always deploy the latest origin/main: update the repo, then run the updated copy of this
rem script (the block is parsed once, so it is safe even when the pull changes this file).
rem SKIP_GIT_SYNC=1 deploys the working tree as it is. See scripts\git-sync-main.bat.
if not defined INLA_GIT_SYNCED (
    call "%~dp0..\..\scripts\git-sync-main.bat"
    if errorlevel 1 (
        echo Deploy stopped: the code could not be updated to the latest origin/main.
        if /I not "%~1"=="nopause" pause
        exit /b 1
    )
    set "INLA_GIT_SYNCED=1"
    call "%~f0" %*
    exit /b
)

set "MODE=%~1"
set AWS_PROFILE=inla-admin
set CONFIGURATION_DIR=%~dp0
set TF_DIR=%~dp0..\..\terraform\api

echo ========================================
echo Installing and packaging configuration Lambda...
echo ========================================
cd /d "%CONFIGURATION_DIR%"
if not exist dist mkdir dist
if exist dist\configuration.zip del /f dist\configuration.zip
if exist node_modules (
    echo Removing stale node_modules ^(avoids npm ci ENOTEMPTY on Windows^)...
    rmdir /s /q node_modules
)
call npm ci --omit=dev
if errorlevel 1 (
    echo npm ci failed!
    call :maybe_pause
    exit /b 1
)
tar -a -cf dist\configuration.zip src node_modules package.json
if errorlevel 1 (
    echo Lambda zip failed!
    call :maybe_pause
    exit /b 1
)
if not exist dist\configuration.zip (
    echo Lambda zip was not created!
    call :maybe_pause
    exit /b 1
)

if /I "%MODE%"=="package" exit /b 0

if not defined DATABASE_URL (
    echo DATABASE_URL is not set. Set Neon connection string before deploy, e.g.:
    echo   set DATABASE_URL=postgresql://...
    call :maybe_pause
    exit /b 1
)

set "BACKEND_DIR=%~dp0.."
if not exist "%BACKEND_DIR%\customer\dist\customer.zip" (
    echo ERROR: Missing customer\dist\customer.zip ^(terraform plan needs it on disk^).
    echo Run: backend\customer\deploy-customer-api.bat package
    call :maybe_pause
    exit /b 1
)
if not exist "%BACKEND_DIR%\quotation\dist\quotation.zip" (
    echo ERROR: Missing quotation\dist\quotation.zip ^(terraform plan needs it on disk^).
    echo Run: backend\quotation\deploy-quotation-api.bat package
    call :maybe_pause
    exit /b 1
)
if not exist "%BACKEND_DIR%\users\dist\users.zip" (
    echo ERROR: Missing users\dist\users.zip ^(terraform plan needs it on disk^).
    echo Run: backend\users\deploy-user-api.bat package
    call :maybe_pause
    exit /b 1
)

echo.
echo ========================================
echo Terraform init...
echo ========================================
cd /d "%TF_DIR%"
call terraform init
if errorlevel 1 (
    echo terraform init failed!
    call :maybe_pause
    exit /b 1
)

echo.
echo ========================================
echo Terraform apply (configuration Lambda only)...
echo ========================================
rem Only updates the Lambda code. The first deploy (routes /sla-configurations, integration, permission)
rem needs a full apply: backend\deploy-api.bat.
call terraform apply -auto-approve -target=aws_lambda_function.configuration
if errorlevel 1 (
    echo terraform apply failed!
    call :maybe_pause
    exit /b 1
)

echo.
echo ========================================
echo Deploy completed!
echo ========================================
set API_URL=
for /f "usebackq delims=" %%i in (`terraform output -raw api_url`) do set API_URL=%%i
if not defined API_URL (
    echo Could not read api_url.
    call :maybe_pause
    exit /b 1
)
echo API URL: %API_URL%
echo ========================================
call :maybe_pause
exit /b 0

:maybe_pause
if /I "%MODE%"=="package" exit /b 0
if /I "%MODE%"=="nopause" exit /b 0
pause
exit /b 0
