@echo off
:: Uninstall the AMS Windows service (run as Administrator)
set SERVICE_NAME=AMS-SSS-Toledo
set NSSM_EXE=C:\nssm\nssm.exe

echo Stopping and removing AMS SSS Toledo service...
"%NSSM_EXE%" stop %SERVICE_NAME%
"%NSSM_EXE%" remove %SERVICE_NAME% confirm
echo Done.
pause

