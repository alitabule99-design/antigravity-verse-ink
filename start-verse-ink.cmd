@echo off
rem Verse Ink launcher: start Antigravity with a local debugging port (if it is not running), then keep the skin applied.
setlocal
cd /d "%~dp0"
set "AG=%LOCALAPPDATA%\Programs\Antigravity\Antigravity.exe"

tasklist /FI "IMAGENAME eq Antigravity.exe" 2>nul | find /I "Antigravity.exe" >nul
if errorlevel 1 (
  if not exist "%AG%" (
    echo Antigravity.exe not found at "%AG%".
    pause
    exit /b 1
  )
  echo Starting Antigravity with --remote-debugging-port=0 ...
  start "" "%AG%" --remote-debugging-port=0
  timeout /t 5 /nobreak >nul
) else (
  echo Antigravity is already running. If it was not started by this script, quit it completely and run this script again.
)

node verse-ink.mjs --watch %*
