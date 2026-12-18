@echo off
setlocal
chcp 65001 >nul
set "MEDIA=%~f1"
pushd "%~dp0"
set "PY=%LOCALAPPDATA%\YTBI-Voice\engine\python\python.exe"
if not exist "%PY%" (echo 請先安裝 Windows AI Lite Boost & goto fail)
if not exist "runtime\voc-ft.onnx" (echo 請先執行 Setup.cmd & goto fail)
if not defined MEDIA for /f "delims=" %%F in ('powershell.exe -NoProfile -STA -Command "Add-Type -AssemblyName System.Windows.Forms; $f=New-Object System.Windows.Forms.OpenFileDialog; $f.Filter='Media|*.mp4;*.mkv;*.webm;*.wav;*.mp3;*.m4a;*.flac'; if ($f.ShowDialog() -eq 'OK'){[Console]::OutputEncoding=[Text.Encoding]::UTF8;[Console]::WriteLine($f.FileName)}"') do set "MEDIA=%%F"
if not defined MEDIA (popd & exit /b 0)
set "TERMS="
if /i "%~2"=="poe2" set "TERMS=--terms poe2.txt"
if "%~2"=="" (
  choice /C NY /M "啟用 POE2 詞庫？其他遊戲請選 N"
  if errorlevel 2 set "TERMS=--terms poe2.txt"
)
"%PY%" -I -B -u -X utf8 game.py "%MEDIA%" %TERMS%
if errorlevel 1 goto fail
echo 已完成，請查看 results 資料夾。
popd
pause
exit /b 0
:fail
popd
pause
exit /b 1
