@echo off
setlocal
pushd "%~dp0"
set "PY=%LOCALAPPDATA%\YTBI-Voice\engine\python\python.exe"
if not exist "%PY%" (echo Install Windows AI Lite Boost first. & goto fail)
where.exe ffmpeg >nul 2>nul || (echo Install FFmpeg and add it to PATH. & goto fail)
"%PY%" -I -B -u -X utf8 setup.py
if errorlevel 1 goto fail
popd
pause
exit /b 0
:fail
popd
pause
exit /b 1
