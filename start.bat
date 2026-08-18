@echo off
echo Wlaczanie Serwera Teleturnieju...
echo.
start http://localhost:3000/dashboard
node server.js
pause
