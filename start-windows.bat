@echo off
rem Doppelklick startet den Party-Server und oeffnet das Spiel im Browser.
cd /d "%~dp0"
where py >nul 2>nul
if not errorlevel 1 (
  py -3 server.py --open
  goto ende
)
where python >nul 2>nul
if not errorlevel 1 (
  python server.py --open
  goto ende
)
echo Python fehlt. Bitte von https://www.python.org installieren und dabei "Add python.exe to PATH" ankreuzen.
:ende
pause
