@echo off
cd /d "%~dp0"
REM Останавливаем старые процессы node
for /f "delims=* tokens=*" %%a in ('tasklist /fo csv ^| findstr "node.exe"') do (
    for /f "tokens=2 delims=," %%b in ("%%a") do (
        taskkill /IM "node.exe" /F 2>nul
    )
)
REM Запускаем npm run dev
"C:\Program Files\nodejs\npm.cmd" run dev
