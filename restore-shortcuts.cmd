@echo off
rem Verse Ink: put the original Antigravity shortcuts back.
powershell -NoProfile -ExecutionPolicy Bypass -File "%~dp0tools\shortcuts.ps1" -Action restore
pause
