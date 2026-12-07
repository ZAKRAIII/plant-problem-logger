@echo off
cd /d "%~dp0"
for /f "tokens=5" %%a in ('netstat -aon ^| findstr ":3001 " ^| findstr "LISTENING"') do taskkill /F /PID %%a >nul 2>&1
echo Starting SCADA ^& Plant Problem Logger Server...
start "SCADA Server" cmd /k "cd /d "%~dp0" && node scada-server.js"
timeout /t 2 /nobreak >nul
echo Starting Ngrok Tunnel...
start "Ngrok Tunnel" cmd /k ""C:\Users\cctv\AppData\Local\Microsoft\WinGet\Packages\Ngrok.Ngrok_Microsoft.Winget.Source_8wekyb3d8bbwe\ngrok.exe" http --domain=elude-carefully-immunize.ngrok-free.dev 3001"
echo Semua layanan sudah dijalankan!
