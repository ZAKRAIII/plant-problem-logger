@echo off
cd /d "%~dp0"

if "%~1"=="--run-server" goto :run_server
if "%~1"=="--run-ngrok" goto :run_ngrok

echo Checking dependencies...

:: 1. Check Node.js
where node >nul 2>&1
if %errorlevel% neq 0 (
    echo [ERROR] Node.js tidak ditemukan!
    echo Silakan install Node.js LTS terlebih dahulu dari https://nodejs.org/
    pause
    exit /b 1
)

:: 2. Install npm dependencies if node_modules or playwright-core is missing
if not exist "node_modules\playwright-core\index.js" (
    echo Menginstall npm dependencies...
    call npm install
    if %errorlevel% neq 0 (
        echo [ERROR] Gagal menjalankan npm install.
        pause
        exit /b 1
    )
    echo Menginstall Playwright Chromium browser...
    call npx playwright install chromium
) else (
    if not exist "%LOCALAPPDATA%\ms-playwright\chromium*" (
        echo Menginstall Playwright Chromium browser...
        call npx playwright install chromium
    )
)

:: 3. Check Ngrok
set "NGROK_CMD="
where ngrok >nul 2>&1
if %errorlevel% equ 0 (
    set "NGROK_CMD=ngrok"
) else if exist "%LOCALAPPDATA%\ngrok\ngrok.exe" (
    set "NGROK_CMD=%LOCALAPPDATA%\ngrok\ngrok.exe"
) else if exist "%LOCALAPPDATA%\Microsoft\WinGet\Links\ngrok.exe" (
    set "NGROK_CMD=%LOCALAPPDATA%\Microsoft\WinGet\Links\ngrok.exe"
) else if exist "%LOCALAPPDATA%\Microsoft\WinGet\Packages\Ngrok.Ngrok_Microsoft.Winget.Source_8wekyb3d8bbwe\ngrok.exe" (
    set "NGROK_CMD=%LOCALAPPDATA%\Microsoft\WinGet\Packages\Ngrok.Ngrok_Microsoft.Winget.Source_8wekyb3d8bbwe\ngrok.exe"
) else if exist "C:\Users\cctv\AppData\Local\Microsoft\WinGet\Packages\Ngrok.Ngrok_Microsoft.Winget.Source_8wekyb3d8bbwe\ngrok.exe" (
    set "NGROK_CMD=C:\Users\cctv\AppData\Local\Microsoft\WinGet\Packages\Ngrok.Ngrok_Microsoft.Winget.Source_8wekyb3d8bbwe\ngrok.exe"
) else (
    echo Ngrok tidak ditemukan, mencoba install via winget...
    where winget >nul 2>&1
    if %errorlevel% equ 0 (
        winget install -e --id Ngrok.Ngrok --accept-source-agreements --accept-package-agreements
        if exist "%LOCALAPPDATA%\Microsoft\WinGet\Links\ngrok.exe" (
            set "NGROK_CMD=%LOCALAPPDATA%\Microsoft\WinGet\Links\ngrok.exe"
        ) else if exist "%LOCALAPPDATA%\Microsoft\WinGet\Packages\Ngrok.Ngrok_Microsoft.Winget.Source_8wekyb3d8bbwe\ngrok.exe" (
            set "NGROK_CMD=%LOCALAPPDATA%\Microsoft\WinGet\Packages\Ngrok.Ngrok_Microsoft.Winget.Source_8wekyb3d8bbwe\ngrok.exe"
        )
    )
    if not defined NGROK_CMD (
        echo Mengunduh Ngrok langsung via PowerShell...
        powershell -NoProfile -ExecutionPolicy Bypass -Command "$d = Join-Path $env:LOCALAPPDATA 'ngrok'; New-Item -ItemType Directory -Force -Path $d | Out-Null; Invoke-WebRequest -Uri 'https://bin.equinox.io/c/bNyj1mQVY4c/ngrok-v3-stable-windows-amd64.zip' -OutFile (Join-Path $env:TEMP 'ngrok.zip'); Expand-Archive -Path (Join-Path $env:TEMP 'ngrok.zip') -DestinationPath $d -Force; Remove-Item (Join-Path $env:TEMP 'ngrok.zip') -Force"
        if exist "%LOCALAPPDATA%\ngrok\ngrok.exe" (
            set "NGROK_CMD=%LOCALAPPDATA%\ngrok\ngrok.exe"
        )
    )
)

:: Hentikan instance lama (termasuk window loop lama) sebelum menyalakan ulang
taskkill /FI "WINDOWTITLE eq SCADA Server*" /T /F >nul 2>&1
taskkill /FI "WINDOWTITLE eq Ngrok Tunnel*" /T /F >nul 2>&1
for /f "tokens=5" %%a in ('netstat -aon ^| findstr ":3001 " ^| findstr "LISTENING"') do taskkill /F /PID %%a >nul 2>&1

echo Starting SCADA ^& Plant Problem Logger Server [Auto-Restart Enabled]...
start "SCADA Server" /min cmd /s /k ""%~f0" --run-server"
ping 127.0.0.1 -n 3 >nul
if defined NGROK_CMD (
    echo Starting Ngrok Tunnel [Auto-Restart Enabled]...
    start "Ngrok Tunnel" /min cmd /s /k ""%~f0" --run-ngrok "%NGROK_CMD%""
) else (
    echo [WARNING] Ngrok tidak ditemukan. Install manual dari https://ngrok.com/download lalu taruh di PATH.
)
echo Semua layanan sudah dijalankan!
exit /b 0

:run_server
title SCADA Server
cd /d "%~dp0"
:server_loop
echo [%date% %time%] Menjalankan SCADA Server...
node scada-server.js
echo [%date% %time%] SCADA Server berhenti - restart otomatis dalam 5 detik...
ping 127.0.0.1 -n 6 >nul
goto :server_loop

:run_ngrok
title Ngrok Tunnel
set "NGROK_BIN=%~2"
:ngrok_loop
echo [%date% %time%] Menjalankan Ngrok Tunnel...
call "%NGROK_BIN%" http --domain=elude-carefully-immunize.ngrok-free.dev 3001
echo [%date% %time%] Ngrok berhenti - restart otomatis dalam 5 detik...
ping 127.0.0.1 -n 6 >nul
goto :ngrok_loop
