@echo off
cd /d "%~dp0"
set "RUNTIME=node"
where node >nul 2>nul
if errorlevel 1 set "RUNTIME=%USERPROFILE%\.cache\codex-runtimes\codex-primary-runtime\dependencies\node\bin\node.exe"
"%RUNTIME%" gmail-setup.cjs
pause
