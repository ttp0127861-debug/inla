@echo off
setlocal DisableDelayedExpansion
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

set AWS_PROFILE=inla-admin
set S3_BUCKET=inla-s-dev-frontend
set CLOUDFRONT_ID=EZ3KMU6XEM85V

echo ========================================
echo Building frontend...
echo ========================================
call npm run build
if errorlevel 1 (
    echo Build failed.
    pause
    exit /b 1
)

echo.
echo ========================================
echo Syncing to S3...
echo ========================================
aws s3 sync dist/ s3://%S3_BUCKET%/ --delete --profile %AWS_PROFILE% --exclude "images/*"
if errorlevel 1 (
    echo S3 sync failed.
    pause
    exit /b 1
)

aws s3 sync dist/images/ s3://%S3_BUCKET%/images/ --delete --profile %AWS_PROFILE% --cache-control "public, max-age=31536000, immutable"
if errorlevel 1 (
    echo S3 sync images failed.
    pause
    exit /b 1
)

echo.
echo ========================================
echo Invalidating CloudFront cache...
echo ========================================
aws cloudfront create-invalidation --distribution-id %CLOUDFRONT_ID% --paths "/*" --profile %AWS_PROFILE%
if errorlevel 1 (
    echo CloudFront invalidation failed.
    pause
    exit /b 1
)

echo.
echo ========================================
echo Deploy completed!
echo URL: https://d2i3ye055vm13o.cloudfront.net
echo ========================================
pause
