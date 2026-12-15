@echo off
cd /d "%~dp0"

echo Mendaftarkan Plant Problem Logger ke Windows Task Scheduler (Auto-Start saat Login)...
schtasks /Create /TN "PlantProblemLogger-SCADA" /TR "wscript.exe \"%~dp0run-hidden.vbs\"" /SC ONLOGON /F

if %errorlevel% equ 0 (
    echo.
    echo [SUKSES] Auto-Start berhasil didaftarkan!
    echo - Aplikasi akan otomatis berjalan tersembunyi di background setiap kali PC menyala/login.
    echo - Untuk menghentikan layanan kapan saja, jalankan stop.bat.
) else (
    echo.
    echo [ERROR] Gagal mendaftarkan Task Scheduler. Coba klik kanan setup-autostart.bat lalu pilih "Run as administrator".
)
pause
