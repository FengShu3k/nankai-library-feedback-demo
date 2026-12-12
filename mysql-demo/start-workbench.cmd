@echo off
setlocal
chcp 65001 >nul
cd /d "%~dp0"
if not exist node_modules\mysql2\package.json (
  call npm.cmd ci
  if errorlevel 1 goto failed
)
if /I "%~1"=="--password" (
  node local-mysql.js --workbench --show-password
  pause
  exit /b
)
if /I "%~1"=="--connect" (
  node local-mysql.js --workbench --keep-open
  if errorlevel 1 goto failed
  exit /b 0
)
node local-mysql.js --workbench --open-workbench
if errorlevel 1 goto failed
exit /b 0
:failed
pause
exit /b 1
