import { buildUncompressedZip, generateAetherPngBytes, type Mv3FileEntry } from './mv3Bundle';

export type DesktopExeMode = 'webview' | 'app';

export interface DesktopExeConfig {
  mode: DesktopExeMode;
  exeName: string;
  autoInstallDeps: boolean;
  outDir?: string;
}

export interface DesktopKitFile {
  path: string;
  description: string;
  content: string;
}

export const DEFAULT_EXE_NAME = 'AETHER-Hygiene-Engine';
export const PYTHON_BUILDER_ASSET_PATH = '/build_aether_exe.py';
export const ONE_CLICK_BAT_ASSET_PATH = '/BUILD_AETHER_EXE.bat';
export const STANDALONE_HTML_ASSET_PATH = '/aether_hygiene_engine.html';

export const ONE_CLICK_BUILD_BAT_FALLBACK = [
  '@echo off',
  'setlocal EnableExtensions EnableDelayedExpansion',
  '',
  'cd /d "%~dp0"',
  'set "SCRIPT_DIR=%~dp0"',
  'set "VENV_DIR=%SCRIPT_DIR%.venv_build"',
  'set "EXE_NAME=AETHER-Hygiene-Engine"',
  'set "OUT_EXE=%SCRIPT_DIR%dist\\%EXE_NAME%.exe"',
  '',
  'echo ====================================================================',
  'echo   AETHER - 1-Click Windows EXE Builder',
  'echo ====================================================================',
  'echo.',
  '',
  'call :FIND_PYTHON',
  'if errorlevel 1 (',
  '    where winget >nul 2>&1',
  '    if errorlevel 1 (',
  '        echo [FEHLER] Python 3.10+ fehlt und winget ist nicht verfuegbar.',
  '        pause',
  '        exit /b 1',
  '    )',
  '    winget install -e --id Python.Python.3.12 --accept-package-agreements --accept-source-agreements',
  '    call :FIND_PYTHON',
  '    if errorlevel 1 (',
  '        echo [HINWEIS] Python installiert. Bitte BUILD_AETHER_EXE.bat neu starten.',
  '        pause',
  '        exit /b 1',
  '    )',
  ')',
  '',
  'if not exist "%VENV_DIR%\\Scripts\\python.exe" (',
  '    "%PY_CMD%" %PY_ARG% -m venv "%VENV_DIR%"',
  ')',
  'set "VENV_PY=%VENV_DIR%\\Scripts\\python.exe"',
  '"%VENV_PY%" -m pip install pyinstaller pywebview',
  'if errorlevel 1 (',
  '    "%VENV_PY%" -m pip install pyinstaller',
  '    "%VENV_PY%" "%SCRIPT_DIR%build_aether_exe.py" --mode app --name "%EXE_NAME%" --out-dir "%SCRIPT_DIR%dist"',
  ') else (',
  '    "%VENV_PY%" "%SCRIPT_DIR%build_aether_exe.py" --mode webview --name "%EXE_NAME%" --out-dir "%SCRIPT_DIR%dist"',
  '    if errorlevel 1 "%VENV_PY%" "%SCRIPT_DIR%build_aether_exe.py" --mode app --name "%EXE_NAME%" --out-dir "%SCRIPT_DIR%dist"',
  ')',
  '',
  'if exist "%OUT_EXE%" (',
  '    certutil -hashfile "%OUT_EXE%" SHA256 | findstr /r /v "CertUtil hash"',
  '    start "" explorer.exe /select,"%OUT_EXE%"',
  ')',
  'pause',
  'exit /b 0',
  '',
  ':FIND_PYTHON',
  'set "PY_CMD="',
  'set "PY_ARG="',
  'where py >nul 2>&1',
  'if not errorlevel 1 (',
  '    py -3 -c "import sys; raise SystemExit(0 if sys.version_info >= (3,10) else 1)" >nul 2>&1',
  '    if not errorlevel 1 ( set "PY_CMD=py" & set "PY_ARG=-3" & exit /b 0 )',
  ')',
  'for %%P in (python python3) do (',
  '    where %%P >nul 2>&1',
  '    if not errorlevel 1 (',
  '        %%P -c "import sys; raise SystemExit(0 if sys.version_info >= (3,10) else 1)" >nul 2>&1',
  '        if not errorlevel 1 ( set "PY_CMD=%%P" & set "PY_ARG=" & exit /b 0 )',
  '    )',
  ')',
  'exit /b 1',
  '',
].join('\r\n');

export function sanitizeExeName(raw: string): string {
  const cleaned = raw
    .trim()
    .replace(/\.exe$/i, '')
    .replace(/[<>:"/\\|?*\x00-\x1f]+/g, '-')
    .replace(/\s+/g, '-')
    .replace(/-+/g, '-')
    .replace(/^[-.]+|[-.]+$/g, '');
  return cleaned || DEFAULT_EXE_NAME;
}

export function buildExeCliCommand(config: DesktopExeConfig): string {
  const safeName = sanitizeExeName(config.exeName);
  const parts = ['python', 'build_aether_exe.py'];
  if (config.mode !== 'webview') {
    parts.push('--mode', config.mode);
  }
  if (safeName !== DEFAULT_EXE_NAME) {
    parts.push('--name', safeName);
  }
  if (config.outDir && config.outDir.trim() && config.outDir.trim() !== 'dist') {
    parts.push('--out-dir', config.outDir.trim());
  }
  if (config.autoInstallDeps) {
    parts.push('--install');
  }
  return parts.join(' ');
}

export function wrapPngImagesAsMultiResIco(
  images: Array<{ size: number; pngBytes: Uint8Array }>
): Uint8Array {
  const count = images.length;
  const headerTotal = 6 + 16 * count;
  const payloadTotal = images.reduce((s, img) => s + img.pngBytes.length, 0);
  const out = new Uint8Array(headerTotal + payloadTotal);
  const view = new DataView(out.buffer);

  // ICONDIR (6 bytes)
  view.setUint16(0, 0, true);
  view.setUint16(2, 1, true);
  view.setUint16(4, count, true);

  let dataOffset = headerTotal;
  for (let i = 0; i < count; i++) {
    const img = images[i];
    const dimByte = img.size >= 256 ? 0 : img.size & 0xff;
    const entryOffset = 6 + i * 16;
    view.setUint8(entryOffset + 0, dimByte);
    view.setUint8(entryOffset + 1, dimByte);
    view.setUint8(entryOffset + 2, 0);
    view.setUint8(entryOffset + 3, 0);
    view.setUint16(entryOffset + 4, 1, true);
    view.setUint16(entryOffset + 6, 32, true);
    view.setUint32(entryOffset + 8, img.pngBytes.length, true);
    view.setUint32(entryOffset + 12, dataOffset, true);
    out.set(img.pngBytes, dataOffset);
    dataOffset += img.pngBytes.length;
  }

  return out;
}

export function wrapPngAsWindowsIco(pngBytes: Uint8Array, size = 64): Uint8Array {
  return wrapPngImagesAsMultiResIco([{ size, pngBytes }]);
}

export function buildMultiResAetherIco(sizes: number[] = [16, 32, 48, 64, 256]): Uint8Array {
  return wrapPngImagesAsMultiResIco(
    sizes.map((size) => ({
      size,
      pngBytes: generateAetherPngBytes(size),
    }))
  );
}

export function generateDesktopExeKitFiles(
  config: DesktopExeConfig,
  builderScriptSource: string,
  oneClickBatSource: string = ONE_CLICK_BUILD_BAT_FALLBACK,
  locale: 'de' | 'en' = 'de'
): DesktopKitFile[] {
  const isDe = locale === 'de';
  const safeName = sanitizeExeName(config.exeName);
  const cliCommand = buildExeCliCommand(config);

  const customizedBat =
    safeName === DEFAULT_EXE_NAME && config.mode === 'webview'
      ? oneClickBatSource
      : [
          '@echo off',
          'setlocal EnableExtensions',
          'cd /d "%~dp0"',
          'set "VENV_DIR=%~dp0.venv_build"',
          `echo [AETHER] 1-Click Build: ${safeName}.exe (Mode: ${config.mode})`,
          'where py >nul 2>&1 && (set "PY=py -3") || (set "PY=python")',
          'if not exist "%VENV_DIR%\\Scripts\\python.exe" %PY% -m venv "%VENV_DIR%"',
          '"%VENV_DIR%\\Scripts\\python.exe" -m pip install pyinstaller pywebview',
          `"%VENV_DIR%\\Scripts\\python.exe" ${cliCommand.replace(/^python\s+/, '')}`,
          'if errorlevel 1 (',
          '  echo [FEHLER] Build fehlgeschlagen. Bitte Python 3.10+ pruefen.',
          '  pause',
          '  exit /b 1',
          ')',
          `echo [OK] Bereit unter dist\\${safeName}.exe`,
          `start "" explorer.exe /select,"%~dp0dist\\${safeName}.exe"`,
          'pause',
          '',
        ].join('\r\n');

  const readmeContent = [
    `# AETHER Windows Desktop EXE Builder (${safeName}.exe)`,
    '',
    '## 1-Klick-Start unter Windows (Kein Terminal-Wissen nötig)',
    '1. ZIP vollständig in einen Ordner entpacken.',
    '2. Doppelklick auf `BUILD_AETHER_EXE.bat`.',
    `3. Fertig! Die portable Anwendung liegt unter \`dist\\${safeName}.exe\`.`,
    '',
    '## Enthalten im Paket / Bundle Contents',
    '- `BUILD_AETHER_EXE.bat`: 1-Klick-Builder (auto Python/winget Check, `.venv_build`, WebView2/App-Fallback, SHA-256 & Explorer).',
    '- `build_aether_exe.py`: Eigenständiger PyInstaller-Packager mit Multi-Size `.ico` (16–256 px), natives Win32 System-Tray-Icon, Windows-11-Autostart (HKCU Run / MSIX StartupTask) und 127.0.0.1-Microserver.',
    '- `aether_hygiene_engine.html`: Eigenständige Single-File-HTML-Engine (100% offline ohne CDNs).',
    '- `aether.ico`: Multi-Resolution Windows Icon (16, 32, 48, 64, 256 px).',
    '',
    '## System-Tray & Windows-11-Autostart',
    '- Schließen (`X`) minimiert AETHER standardmäßig sauber in den Windows-System-Tray.',
    '- Rechtsklick auf das Tray-Symbol öffnet Quick K3+K4 Safe-Clean, Emergency Panic, Autostart & Vollständig beenden.',
    '- Alle Einstellungen werden im Tab *Self-Test & Export* unter *Desktop, System-Tray & Windows-11-Autostart* in `%LOCALAPPDATA%\\AETHER\\settings.json` gespeichert.',
    '',
    '## CLI-Befehl (optional)',
    '```powershell',
    cliCommand,
    '```',
    '',
  ].join('\n');

  return [
    {
      path: 'BUILD_AETHER_EXE.bat',
      description: isDe
        ? '1-Klick Windows Batch-Builder (auto Python/winget + .venv_build + SHA-256)'
        : '1-Click Windows batch builder (auto Python/winget + .venv_build + SHA-256)',
      content: customizedBat,
    },
    {
      path: 'build_aether_exe.py',
      description: isDe
        ? 'Windows EXE Builder Skript (Multi-Size ICO + 127.0.0.1 Microserver + PyInstaller)'
        : 'Windows EXE builder script (multi-size ICO + 127.0.0.1 microserver + PyInstaller)',
      content: builderScriptSource,
    },
    {
      path: 'README_DESKTOP.md',
      description: isDe
        ? 'Installations- & Build-Anleitung für Windows 10/11'
        : 'Installation & build instructions for Windows 10/11',
      content: readmeContent,
    },
  ];
}

export function buildDesktopExeBuilderZip(params: {
  config: DesktopExeConfig;
  builderScriptSource: string;
  oneClickBatSource?: string;
  standaloneHtmlContent: string;
}): Uint8Array {
  const kitFiles = generateDesktopExeKitFiles(
    params.config,
    params.builderScriptSource,
    params.oneClickBatSource
  );
  const icoBytes = buildMultiResAetherIco([16, 32, 48, 64, 256]);
  const entries: Mv3FileEntry[] = [
    ...kitFiles,
    {
      path: 'aether_hygiene_engine.html',
      description: 'Standalone Single-File AETHER Engine HTML (100% Offline)',
      content: params.standaloneHtmlContent,
    },
    {
      path: 'aether.ico',
      description: 'Multi-Resolution Windows Icon (16, 32, 48, 64, 256 px)',
      content: icoBytes,
    },
  ];
  return buildUncompressedZip(entries);
}
