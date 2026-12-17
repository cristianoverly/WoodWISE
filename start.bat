@echo off
setlocal EnableExtensions
cd /d "%~dp0"
title WOOD-WISE

echo ============================================================
echo  WOOD-WISE
echo ============================================================
echo.

if not exist ".venv\Scripts\python.exe" (
    echo [ERROR] Python environment is not ready.
    echo Double-click setup.bat first.
    pause
    exit /b 1
)

if not exist "backend\.env" (
    echo [ERROR] backend\.env was not found.
    echo Double-click setup.bat first, then configure Gemini.
    pause
    exit /b 1
)

".venv\Scripts\python.exe" -c "import fastapi, uvicorn" >nul 2>&1
if errorlevel 1 (
    echo [ERROR] Required Python packages are missing.
    echo Run setup.bat again to install them.
    pause
    exit /b 1
)

netstat -ano | findstr /R /C:":8000 .*LISTENING" >nul
if not errorlevel 1 (
    echo [ERROR] Port 8000 is already in use.
    echo Close another WOOD-WISE server window, then try again.
    pause
    exit /b 1
)

echo Starting the local WOOD-WISE server...
echo Your browser will open automatically.
echo.
echo IMPORTANT: Keep this window open while using WOOD-WISE.
echo To stop the server, press CTRL+C in this window.
echo.

start "" /b powershell.exe -NoProfile -WindowStyle Hidden -Command "$deadline=(Get-Date).AddSeconds(30); while((Get-Date) -lt $deadline) { try { $client=New-Object System.Net.Sockets.TcpClient; $client.Connect('127.0.0.1',8000); $client.Close(); Start-Process 'http://127.0.0.1:8000'; exit 0 } catch { Start-Sleep -Milliseconds 500 } }"

".venv\Scripts\python.exe" -m uvicorn backend.main:app --host 127.0.0.1 --port 8000

echo.
echo WOOD-WISE server has stopped.
pause
