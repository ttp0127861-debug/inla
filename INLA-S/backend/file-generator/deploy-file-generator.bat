@echo off
setlocal EnableExtensions
cd /d "%~dp0"

rem Always package the latest origin/main: update the repo, then run the updated copy of this
rem script (the block is parsed once, so it is safe even when the pull changes this file).
rem SKIP_GIT_SYNC=1 packages the working tree as it is. See scripts\git-sync-main.bat.
if not defined INLA_GIT_SYNCED (
    call "%~dp0..\..\scripts\git-sync-main.bat"
    if errorlevel 1 (
        echo Package stopped: the code could not be updated to the latest origin/main.
        if /I not "%~1"=="nopause" pause
        exit /b 1
    )
    set "INLA_GIT_SYNCED=1"
    call "%~f0" %*
    exit /b
)

set "MODE=%~1"
set AWS_PROFILE=inla-admin
set FG_DIR=%~dp0
set TF_DIR=%~dp0..\..\terraform\api

echo ========================================
echo Installing and packaging file-generator Lambda...
echo ========================================
cd /d "%FG_DIR%"
if not exist dist mkdir dist
if exist dist\file-generator.zip del /f dist\file-generator.zip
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
rem Zip: src (includes src\print-templates: print templates and the logo), production node_modules, fonts, package.json. NOT test\.
tar -a -cf dist\file-generator.zip src node_modules fonts package.json
if errorlevel 1 (
    echo Lambda zip failed!
    call :maybe_pause
    exit /b 1
)
if not exist dist\file-generator.zip (
    echo Lambda zip was not created!
    call :maybe_pause
    exit /b 1
)

echo.
echo Packaged: %FG_DIR%dist\file-generator.zip  ^(handler: src/index.handler^)
echo Print templates and the logo are in the zip ^(src\print-templates^); nothing to upload to S3.

if /I "%MODE%"=="package" exit /b 0

if not defined DATABASE_URL (
    echo DATABASE_URL is not set. Set Neon connection string before deploy, e.g.:
    echo   set DATABASE_URL=postgresql://...
    echo Note: required by terraform/api for all applies, not used by the file-generator Lambda runtime.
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
echo Terraform apply ^(file-generator Lambda only^)...
echo ========================================
call terraform apply -auto-approve -target=aws_lambda_function.file_generator
if errorlevel 1 (
    echo terraform apply failed!
    call :maybe_pause
    exit /b 1
)

echo.
echo ========================================
echo Deploy completed!
echo ========================================
call :maybe_pause
exit /b 0

:maybe_pause
if /I "%MODE%"=="package" exit /b 0
if /I "%MODE%"=="nopause" exit /b 0
pause
exit /b 0
