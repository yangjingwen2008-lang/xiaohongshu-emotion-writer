@echo off
"%~dp0..\..\RainService.exe" --worker --trigger scheduled %*
exit /b %errorlevel%
