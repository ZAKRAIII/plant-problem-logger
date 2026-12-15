@echo off
echo Menghentikan SCADA Server & Ngrok Tunnel...
schtasks /End /TN "PlantProblemLogger-SCADA" >nul 2>&1
taskkill /FI "WINDOWTITLE eq SCADA Server*" /T /F >nul 2>&1
taskkill /FI "WINDOWTITLE eq Ngrok Tunnel*" /T /F >nul 2>&1
for /f "tokens=5" %%a in ('netstat -aon ^| findstr ":3001 " ^| findstr "LISTENING"') do taskkill /F /PID %%a >nul 2>&1
taskkill /F /IM ngrok.exe >nul 2>&1
echo Semua layanan SCADA & Ngrok sudah dihentikan!
pause
