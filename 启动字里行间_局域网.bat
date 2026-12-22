@echo off
chcp 65001 >nul
cd /d "%~dp0"
if not exist ".venv\Scripts\python.exe" (
  echo 缺少运行环境，请先双击“安装字里行间.bat”。
  pause
  exit /b 1
)
".venv\Scripts\python.exe" -m backend.app.launch_server --lan
if errorlevel 1 pause