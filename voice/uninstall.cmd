@echo off
setlocal
python -I -X utf8 "%~dp0uninstall.py"
if errorlevel 1 echo Cleanup did not complete.
pause
