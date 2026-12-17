@echo off
setlocal EnableExtensions
cd /d "%~dp0"
title WOOD-WISE - First Time Setup

echo ============================================================
echo  WOOD-WISE - FIRST TIME SETUP
echo ============================================================
echo.
echo This will create a local Python environment, install the
echo required packages, prepare your private .env file, and seed
echo a local demo database.
echo.

if not exist "backend\requirements.txt" (
    echo [ERROR] backend\requirements.txt was not found.
    echo Make sure this file is inside the main WOOD-WISE folder.
    goto :fail
)

where py >nul 2>&1
if errorlevel 1 (
    echo [ERROR] Python Launcher ^(py^) was not found.
    echo Install Python 3.11 or newer from https://www.python.org/downloads/windows/
    echo During installation, enable the Python Launcher and Add Python to PATH.
    goto :fail
)

py -3 -c "import sys; raise SystemExit(0 if sys.version_info >= (3,11) else 1)" >nul 2>&1
if errorlevel 1 (
    echo [ERROR] Python 3.11 or newer was not found.
    echo Install Python 3.11+ and run this setup again.
    py -0p
    goto :fail
)

if not exist ".venv\Scripts\python.exe" (
    echo [1/5] Creating a local virtual environment...
    py -3 -m venv .venv
    if errorlevel 1 goto :fail
) else (
    ".venv\Scripts\python.exe" -c "import sys; raise SystemExit(0 if sys.version_info >= (3,11) else 1)" >nul 2>&1
    if errorlevel 1 (
        echo [INFO] Existing .venv cannot run on this computer.
        echo [INFO] Keeping the old environment as .venv-backup-%RANDOM%.
        ren ".venv" ".venv-backup-%RANDOM%"
        if errorlevel 1 goto :fail
        py -3 -m venv .venv
        if errorlevel 1 goto :fail
    ) else (
        echo [1/5] Existing local virtual environment is usable.
    )
)

if not exist ".venv\Scripts\python.exe" (
    echo [ERROR] Virtual environment creation failed.
    goto :fail
)

echo.
echo [2/5] Updating pip...
".venv\Scripts\python.exe" -m pip install --upgrade pip
if errorlevel 1 goto :fail

echo.
echo [3/5] Installing project packages...
".venv\Scripts\python.exe" -m pip install -r "backend\requirements.txt"
if errorlevel 1 goto :fail

echo.
echo [4/5] Preparing your private configuration...
if not exist "backend\.env" (
    if not exist "backend\.env.example" (
        echo [ERROR] backend\.env.example was not found.
        goto :fail
    )
    copy /Y "backend\.env.example" "backend\.env" >nul
    echo A private backend\.env file has been created.
    echo.
    echo Notepad will open. Set an admin password and paste the
    echo group's Gemini API key into GEMINI_API_KEY.
    echo Keep this file private. Do NOT send it inside the project ZIP.
    echo.
    notepad.exe "%CD%\backend\.env"
) else (
    echo Existing backend\.env found. It will NOT be overwritten.
    echo If needed, open backend\.env and check GEMINI_API_KEY.
)

echo.
echo [5/5] Creating local demo data...
".venv\Scripts\python.exe" -m backend.seed
if errorlevel 1 goto :fail

echo.
echo ============================================================
echo  SETUP COMPLETE!
echo ============================================================
echo.
echo Next time, double-click start.bat to open WOOD-WISE.
echo Local URL: http://127.0.0.1:8000
echo.
echo Demo account:
echo   Email:    demo@woodwise.app
echo   Password: woodwise123
echo.
echo Keep backend\.env private. Each computer has its own .venv
echo and local database. The shared Gemini API key uses the same
echo Google API project quota for all group members.
echo.
pause
exit /b 0

:fail
echo.
echo ============================================================
echo  SETUP DID NOT COMPLETE
echo Check the error above. If Python is missing, install Python
echo 3.11 or newer, then run setup.bat again.
echo ============================================================
pause
exit /b 1
