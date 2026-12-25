@echo off
setlocal
cd /d "%~dp0"
where node >nul 2>nul
if errorlevel 1 (
 echo Install Node.js 22 or 24 with npm, then run this file again.
 pause
 exit /b 1
)
if not exist "node_modules\socket.io\package.json" (
 echo Installing OFFBEAT dependencies. Internet required on first run.
 call npm ci --no-audit --no-fund
 if errorlevel 1 goto failed
)
call npm start
if errorlevel 1 goto failed
exit /b 0
:failed
echo OFFBEAT could not start. Check the message above.
pause
exit /b 1
