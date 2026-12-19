@echo off
setlocal
cd /d "%~dp0"
set "TOOLS=%LOCALAPPDATA%\GuitarSongs\audio-v1"
if exist "%TOOLS%\Scripts\python.exe" goto check
where py >nul 2>&1
if errorlevel 1 (python -m venv "%TOOLS%") else (py -3 -m venv "%TOOLS%")
if errorlevel 1 goto nopython
:check
if /i "%~1"=="update" goto install
if exist "%TOOLS%\installed.txt" goto launch
:install
echo Setting up optional YouTube and MP3 support. This needs an internet connection.
"%TOOLS%\Scripts\python.exe" -m pip install -U -r requirements-audio.txt
if errorlevel 1 (
  echo Audio setup did not finish. File import and playback are still available.
  echo Try this launcher again when online.
) else (
  echo Installed>"%TOOLS%\installed.txt"
)
:launch
"%TOOLS%\Scripts\python.exe" serve.py --open
if errorlevel 1 pause
exit /b
:nopython
echo Install a current 64-bit Python 3 from python.org, then run this launcher again.
pause
