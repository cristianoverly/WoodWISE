@echo off
setlocal enabledelayedexpansion

echo Checking Python version...

:: Check if python is available
python --version >nul 2>&1
if %errorlevel% neq 0 (
    echo [ERROR] Python is not installed or not added to PATH.
    pause
    exit /b 1
)

:: Verify Python version is at least 3.11
python -c "import sys; exit(0 if sys.version_info >= (3, 11) else 1)"
if %errorlevel% neq 0 (
    for /f "tokens=*" %%i in ('python --version') do set PY_VER=%%i
    echo [ERROR] Python 3.11 or higher is required. Found: !PY_VER!
    pause
    exit /b 1
)

for /f "tokens=*" %%i in ('python --version') do echo Found %%i

:: Create virtual environment if it doesn't exist
if not exist ".venv" (
    echo Creating virtual environment in .venv...
    python -m venv .venv
    if !errorlevel! neq 0 (
        echo [ERROR] Failed to create virtual environment.
        pause
        exit /b 1
    )
) else (
    echo .venv already exists. Skipping creation.
)

:: Check if requirements.txt exists
if not exist "requirements.txt" (
    echo [ERROR] requirements.txt not found in the current directory.
    pause
    exit /b 1
)

:: Upgrade pip and install requirements using the .venv's pip
echo Installing dependencies from requirements.txt...
.venv\Scripts\python.exe -m pip install --upgrade pip
.venv\Scripts\pip.exe install -r requirements.txt
if %errorlevel% neq 0 (
    echo [ERROR] Failed to install requirements.
    pause
    exit /b 1
)

echo.
echo [SUCCESS] Setup complete! Virtual environment is ready.
echo To activate it, run: .venv\Scripts\activate
pause
