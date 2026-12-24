@echo off
cd /d "%~dp0"
if exist ".automation\node_modules\n8n\bin\n8n" (
  call "Start with n8n.cmd"
  exit /b
)
set "PORT=3030"
set "RUNTIME=node"
where node >nul 2>nul
if errorlevel 1 set "RUNTIME=%USERPROFILE%\.cache\codex-runtimes\codex-primary-runtime\dependencies\node\bin\node.exe"
"%RUNTIME%" --version >nul 2>nul
if errorlevel 1 (
  echo Install Node.js 24 or open CreditWise.html for the standalone demo.
  pause
  exit /b 1
)
echo Open http://127.0.0.1:3030 in your browser
"%RUNTIME%" server.js
pause
