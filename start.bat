@echo off
cd /d "%~dp0"
echo Starting Plant Problem Logger + SCADA Server...
start "" cmd /c "timeout /t 2 /nobreak >nul & start "" "http://localhost:3001/?supabase=1""
node scada-server.js
pause
