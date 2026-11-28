@echo off
rem Verse Ink: make the Antigravity desktop / Start menu shortcuts apply the skin automatically.
powershell -NoProfile -ExecutionPolicy Bypass -File "%~dp0tools\shortcuts.ps1" -Action install
pause
