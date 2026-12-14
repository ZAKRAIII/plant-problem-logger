@echo off
cd /d "%~dp0"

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
)

for /f "tokens=5" %%a in ('netstat -aon ^| findstr ":3001 " ^| findstr "LISTENING"') do taskkill /F /PID %%a >nul 2>&1
echo Starting SCADA ^& Plant Problem Logger Server...
start "SCADA Server" cmd /k "cd /d "%~dp0" && node scada-server.js"
timeout /t 2 /nobreak >nul
if defined NGROK_CMD (
    echo Starting Ngrok Tunnel...
    start "Ngrok Tunnel" cmd /k call "%NGROK_CMD%" http --domain=elude-carefully-immunize.ngrok-free.dev 3001
) else (
    echo [WARNING] Ngrok tidak ditemukan. Install manual dari https://ngrok.com/download lalu taruh di PATH.
)
echo Semua layanan sudah dijalankan!
