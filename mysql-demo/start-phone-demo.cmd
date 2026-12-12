@echo off
setlocal
if not defined WEB_LAN_IP set "WEB_LAN_IP=auto"
call "%~dp0start-demo.cmd"
exit /b %errorlevel%
