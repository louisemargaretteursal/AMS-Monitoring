@echo off
:: ============================================================
:: AMS SSS Toledo — NSSM Windows Service Installer
:: Run this ONCE as Administrator on the server PC.
:: After this, the app starts automatically on every boot.
:: ============================================================

:: ── CONFIG — adjust these paths if needed ───────────────────
set SERVICE_NAME=AMS-SSS-Toledo
set APP_DIR=C:\AMS
set NODE_EXE=C:\Program Files\nodejs\node.exe
set NSSM_EXE=C:\nssm\nssm.exe
:: ────────────────────────────────────────────────────────────

echo.
echo ============================================================
echo  AMS SSS Toledo - Windows Service Setup (NSSM)
echo ============================================================
echo.

:: Check NSSM exists
if not exist "%NSSM_EXE%" (
    echo [ERROR] NSSM not found at %NSSM_EXE%
    echo.
    echo  Please download NSSM from: https://nssm.cc/download
    echo  Extract nssm.exe into C:\nssm\
    echo  Then run this script again.
    echo.
    pause
    exit /b 1
)

:: Check Node.js exists
if not exist "%NODE_EXE%" (
    echo [ERROR] Node.js not found at %NODE_EXE%
    echo  Install Node.js from https://nodejs.org then try again.
    pause
    exit /b 1
)

:: Check project folder exists
if not exist "%APP_DIR%\api\server.js" (
    echo [ERROR] Project not found at %APP_DIR%
    echo  Copy the AMS project folder to C:\AMS and try again.
    pause
    exit /b 1
)

echo [1/6] Removing old service (if any)...
"%NSSM_EXE%" stop %SERVICE_NAME% 2>nul
"%NSSM_EXE%" remove %SERVICE_NAME% confirm 2>nul
timeout /t 2 /nobreak >nul

echo [2/6] Installing Windows service...
"%NSSM_EXE%" install %SERVICE_NAME% "%NODE_EXE%" "api/server.js"

echo [3/6] Configuring service settings...
:: Working directory (project root)
"%NSSM_EXE%" set %SERVICE_NAME% AppDirectory "%APP_DIR%"

:: Restart automatically if the app crashes
"%NSSM_EXE%" set %SERVICE_NAME% AppExit Default Restart
"%NSSM_EXE%" set %SERVICE_NAME% AppRestartDelay 3000

:: Log stdout and stderr to files in the project logs folder
if not exist "%APP_DIR%\logs" mkdir "%APP_DIR%\logs"
"%NSSM_EXE%" set %SERVICE_NAME% AppStdout "%APP_DIR%\logs\ams-out.log"
"%NSSM_EXE%" set %SERVICE_NAME% AppStderr "%APP_DIR%\logs\ams-error.log"
"%NSSM_EXE%" set %SERVICE_NAME% AppRotateFiles 1
"%NSSM_EXE%" set %SERVICE_NAME% AppRotateOnline 1
"%NSSM_EXE%" set %SERVICE_NAME% AppRotateSeconds 86400
"%NSSM_EXE%" set %SERVICE_NAME% AppRotateBytes 5242880

:: Service display name and description
"%NSSM_EXE%" set %SERVICE_NAME% DisplayName "AMS SSS Toledo Operations Dashboard"
"%NSSM_EXE%" set %SERVICE_NAME% Description "SSS Toledo Branch Account Management System - Node.js/Express app"

:: Start type: Automatic (starts on boot)
"%NSSM_EXE%" set %SERVICE_NAME% Start SERVICE_AUTO_START

echo [4/6] Starting the service now...
"%NSSM_EXE%" start %SERVICE_NAME%
timeout /t 4 /nobreak >nul

echo [5/6] Checking service status...
"%NSSM_EXE%" status %SERVICE_NAME%

echo.
echo [6/6] Done!
echo.
echo ============================================================
echo  Service "%SERVICE_NAME%" is now installed and running.
echo  It will start AUTOMATICALLY every time the PC boots.
echo.
echo  Employees open their browser and go to:
echo  http://[THIS-PC-IP]:3002
echo.
echo  Run "ipconfig" to find this PC's IP address.
echo ============================================================
echo.
pause

