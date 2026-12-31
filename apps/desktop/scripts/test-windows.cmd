@echo off
setlocal
rem Run from the extracted test kit, or pass the installed executable as argument 1.
set "app=%~dp0talcmap.exe"
if not "%~1"=="" set "app=%~f1"
set "sample=%~dp0recce-patrol.talc"
set "report=%TEMP%\Talcmap-test-%RANDOM%-%RANDOM%.json"
if not exist "%app%" goto missing
if not exist "%sample%" goto missing
if exist "%report%" goto failed
echo Testing "%app%" with a sample board. Allow up to two minutes.
start "" /wait "%app%" "--self-test=%report%" "--self-test-expect=recce-patrol.talc" "%sample%"
set "status=%errorlevel%"
if not exist "%report%" goto failed
echo Report saved to "%report%"
powershell.exe -NoProfile -NonInteractive -Command "$r=Get-Content -LiteralPath $env:report -Raw -Encoding UTF8 | ConvertFrom-Json; $r.checks | Format-Table ok,name,detail -Wrap; if (!$r.ok -or !$r.passed -or $r.shell.os -ne 'windows' -or $r.shell.arch -ne 'x86_64' -or $r.page.origin -ne 'http://tauri.localhost') {exit 1}"
if errorlevel 1 goto failed
if not "%status%"=="0" goto failed
echo PASS
pause
exit /b 0
:missing
echo Extract the complete ZIP before testing. The app or sample board is missing.
:failed
echo FAIL. Check the report above if available and confirm WebView2 is installed.
pause
exit /b 1
