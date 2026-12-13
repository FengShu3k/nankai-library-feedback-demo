@echo off
setlocal
chcp 65001 >nul
if not defined WEB_PORT set "WEB_PORT=8797"
if not defined STAFF_PORT set "STAFF_PORT=8798"
if not defined WEB_LAN_IP set "WEB_LAN_IP=auto"
echo 正在启动读者反馈和馆员工作台。使用期间请保留本窗口，可以最小化。
call "%~dp0start-demo.cmd"
exit /b %errorlevel%
