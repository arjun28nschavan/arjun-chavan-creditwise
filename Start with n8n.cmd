@echo off
cd /d "%~dp0"
title CreditWise and n8n
echo Starting CreditWise and n8n. Keep this window open.
echo Wait for "Live n8n webhook verified" before using the weekly planner.
set "RUNTIME=node"
where node >nul 2>nul
if errorlevel 1 set "RUNTIME=%USERPROFILE%\.cache\codex-runtimes\codex-primary-runtime\dependencies\node\bin\node.exe"
"%RUNTIME%" live.cjs
pause
