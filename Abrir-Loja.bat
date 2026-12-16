@echo off
setlocal
if not exist "%~dp0public\index.html" (
  echo Extraia a pasta completa do ZIP antes de abrir a loja.
  pause
  exit /b 1
)
start "" "%~dp0public\index.html"
if errorlevel 1 (
  echo Abra public\index.html no seu navegador.
  pause
  exit /b 1
)
endlocal
