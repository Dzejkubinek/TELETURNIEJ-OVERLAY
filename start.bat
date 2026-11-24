@echo off
chcp 65001 >nul
title ETP Games - serwer teleturnieju
cd /d "%~dp0"

echo.
echo   ===========================================
echo      ETP GAMES  -  serwer teleturnieju
echo   ===========================================
echo.

where node >nul 2>nul
if errorlevel 1 (
    echo   [BLAD] Nie znaleziono Node.js. Zainstaluj go ze strony https://nodejs.org/ i uruchom ponownie.
    echo.
    pause
    exit /b 1
)

if not exist "node_modules" (
    echo   Pierwsze uruchomienie - instaluje zaleznosci...
    call npm install --omit=dev
    echo.
)

rem Skroty do folderow uzupelnianych recznie (folder "Z palca")
node scripts\skroty_z_palca.js

rem Wybrane gry zamiast wszystkich, np.:  set ETP_GAMES=familiada,muzyka

echo.
echo   Panel:  http://localhost:3000
echo   Zamknij to okno, zeby wylaczyc serwer.
echo.
start "" http://localhost:3000
node src\server.js
echo.
pause
