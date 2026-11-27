@echo off
rem Starts the DurCall on this laptop (http://localhost:3100). Keep this window open while calling.
title DurCall
cd /d "%~dp0"
where node >nul 2>nul || (echo Node.js is not installed - get it from https://nodejs.org & pause & exit /b 1)
if not exist "node_modules\" call npm install --no-fund --no-audit
start "" /min cmd /c "timeout /t 3 >nul & start http://localhost:3100"
node server.js
pause
