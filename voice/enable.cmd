@echo off
setlocal
python -I -X utf8 "%~dp0uninstall.py" --register
if errorlevel 1 echo Registration failed. Check voice/README.md
pause
