@echo off
setlocal
chcp 65001 >nul
cd /d "%~dp0"
if not exist node_modules\mysql2\package.json (
  call npm.cmd ci
  if errorlevel 1 goto failed
)
call npm.cmd run demo
if errorlevel 1 goto failed
exit /b 0
:failed
pause
exit /b 1
