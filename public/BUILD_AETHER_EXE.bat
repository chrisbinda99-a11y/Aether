@echo off
setlocal EnableExtensions EnableDelayedExpansion

cd /d "%~dp0"
set "SCRIPT_DIR=%~dp0"
set "VENV_DIR=%SCRIPT_DIR%.venv_build"
set "EXE_NAME=AETHER-Hygiene-Engine"
set "OUT_EXE=%SCRIPT_DIR%dist\%EXE_NAME%.exe"

echo ====================================================================
echo   AETHER - 1-Click Windows EXE Builder
echo ====================================================================
echo.

if not exist "%SCRIPT_DIR%build_aether_exe.py" (
    echo [FEHLER] build_aether_exe.py wurde im aktuellen Ordner nicht gefunden.
    pause
    exit /b 1
)

if not exist "%SCRIPT_DIR%aether_hygiene_engine.html" (
    if not exist "%SCRIPT_DIR%index.html" (
        echo [FEHLER] Weder aether_hygiene_engine.html noch index.html gefunden.
        pause
        exit /b 1
    )
)

call :FIND_PYTHON
if errorlevel 1 (
    echo [INFO] Python 3.10+ nicht gefunden. Pruefe automatische Installation via winget...
    where winget >nul 2>&1
    if errorlevel 1 (
        echo [FEHLER] Python fehlt und winget ist nicht verfuegbar.
        echo          Bitte Python 3.12 von https://www.python.org/downloads/ installieren
        echo          und "Add python.exe to PATH" aktivieren.
        pause
        exit /b 1
    )
    echo [INFO] Starte Python 3.12 Installation via winget...
    winget install -e --id Python.Python.3.12 --accept-package-agreements --accept-source-agreements
    if errorlevel 1 (
        echo [FEHLER] Automatische Python-Installation fehlgeschlagen.
        pause
        exit /b 1
    )
    call :FIND_PYTHON
    if errorlevel 1 (
        echo [HINWEIS] Python wurde installiert. Bitte BUILD_AETHER_EXE.bat einmal neu starten,
        echo           damit die aktualisierte PATH-Umgebung uebernommen wird.
        pause
        exit /b 1
    )
)

echo [1/5] Python erkannt: %PY_CMD%
"%PY_CMD%" %PY_ARG% --version

if not exist "%VENV_DIR%\Scripts\python.exe" (
    echo [2/5] Erstelle isolierte Build-Umgebung (.venv_build^)...
    "%PY_CMD%" %PY_ARG% -m venv "%VENV_DIR%"
    if errorlevel 1 (
        echo [FEHLER] Konnte .venv_build nicht erstellen.
        pause
        exit /b 1
    )
) else (
    echo [2/5] Isolierte Build-Umgebung (.venv_build^) bereits vorhanden.
)

set "VENV_PY=%VENV_DIR%\Scripts\python.exe"

echo [3/5] Aktualisiere pip und installiere pyinstaller + pywebview...
"%VENV_PY%" -m pip install --upgrade pip >nul 2>&1
"%VENV_PY%" -m pip install pyinstaller pywebview
if errorlevel 1 (
    echo [WARNUNG] pywebview-Installation fehlgeschlagen. Weiche auf --mode app aus...
    "%VENV_PY%" -m pip install pyinstaller
    if errorlevel 1 (
        echo [FEHLER] PyInstaller konnte nicht installiert werden.
        pause
        exit /b 1
    )
    goto :BUILD_APP_MODE
)

echo [4/5] Starte Windows-EXE Build (Modus: webview)...
"%VENV_PY%" "%SCRIPT_DIR%build_aether_exe.py" --mode webview --name "%EXE_NAME%" --out-dir "%SCRIPT_DIR%dist"
if errorlevel 1 (
    echo [WARNUNG] WebView2-Build fehlgeschlagen. Automatischer Fallback auf --mode app...
    goto :BUILD_APP_MODE
)
goto :VERIFY_OUTPUT

:BUILD_APP_MODE
echo [4/5] Starte Windows-EXE Build (Modus: app Fallback)...
"%VENV_PY%" "%SCRIPT_DIR%build_aether_exe.py" --mode app --name "%EXE_NAME%" --out-dir "%SCRIPT_DIR%dist"
if errorlevel 1 (
    echo [FEHLER] Windows-EXE Build fehlgeschlagen.
    pause
    exit /b 1
)

:VERIFY_OUTPUT
if not exist "%OUT_EXE%" (
    echo [FEHLER] Erwartete Datei %OUT_EXE% wurde nicht erzeugt.
    pause
    exit /b 1
)

echo.
echo [5/5] Verifikation der fertigen Windows-Anwendung:
for %%I in ("%OUT_EXE%") do (
    echo       Pfad:   %%~fI
    echo       Groesse: %%~zI Bytes
)
echo       SHA-256:
certutil -hashfile "%OUT_EXE%" SHA256 | findstr /r /v "CertUtil hash"
echo.
echo [FERTIG] Oeffne Windows Explorer im Zielordner...
start "" explorer.exe /select,"%OUT_EXE%"
pause
exit /b 0

:FIND_PYTHON
set "PY_CMD="
set "PY_ARG="
where py >nul 2>&1
if not errorlevel 1 (
    py -3 -c "import sys; raise SystemExit(0 if sys.version_info >= (3,10) else 1)" >nul 2>&1
    if not errorlevel 1 (
        set "PY_CMD=py"
        set "PY_ARG=-3"
        exit /b 0
    )
)
for %%P in (python python3) do (
    where %%P >nul 2>&1
    if not errorlevel 1 (
        %%P -c "import sys; raise SystemExit(0 if sys.version_info >= (3,10) else 1)" >nul 2>&1
        if not errorlevel 1 (
            set "PY_CMD=%%P"
            set "PY_ARG="
            exit /b 0
        )
    )
)
exit /b 1
