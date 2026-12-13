@echo off
setlocal
set PYTHONUTF8=1
"%LOCALAPPDATA%\YTBI-Voice\venv\Scripts\python.exe" -u "%~dp0service.py"
if errorlevel 1 pause
