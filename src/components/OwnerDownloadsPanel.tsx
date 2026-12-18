import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Check, Copy, Download, FileCode, Monitor } from 'lucide-react';
import type { ExtensionTargetBrowser } from '../core/browserCompat';
import {
  buildDesktopExeBuilderZip,
  buildExeCliCommand,
  DEFAULT_EXE_NAME,
  generateDesktopExeKitFiles,
  ONE_CLICK_BAT_ASSET_PATH,
  ONE_CLICK_BUILD_BAT_FALLBACK,
  PYTHON_BUILDER_ASSET_PATH,
  STANDALONE_HTML_ASSET_PATH,
  type DesktopExeMode,
} from '../core/desktopExeBundle';
import {
  buildMv3ExtensionPackageEntries,
  buildUncompressedZip,
  generateMv3ExtensionFiles,
} from '../core/mv3Bundle';
import type { AppState } from '../core/schemas';

interface OwnerDownloadsPanelProps {
  state: AppState;
}

/**
 * Owner-only distribution & package generator UI (Browser Extensions + Windows EXE Builder).
 * Stripped at build time via Vite tree-shaking unless VITE_ENABLE_OWNER_DOWNLOADS="true".
 */
export const OwnerDownloadsPanel: React.FC<OwnerDownloadsPanelProps> = ({ state }) => {
  const isDe = state.locale === 'de';

  const [targetBrowser, setTargetBrowser] = useState<ExtensionTargetBrowser>('chromium');
  const mv3Files = useMemo(
    () =>
      generateMv3ExtensionFiles({
        whitelists: state.ledgerState.whitelists,
        dynamicRules: state.ledgerState.dynamicRules,
        locale: state.locale,
        adpcEnabled: state.consentAutopilot?.adpcEnabled ?? false,
        targetBrowser,
      }),
    [
      state.ledgerState.whitelists,
      state.ledgerState.dynamicRules,
      state.locale,
      state.consentAutopilot?.adpcEnabled,
      targetBrowser,
    ]
  );
  const [previewPath, setPreviewPath] = useState(mv3Files[0].path);

  const handleDownloadExtensionZip = (browserTarget: ExtensionTargetBrowser) => {
    const entries = buildMv3ExtensionPackageEntries({
      whitelists: state.ledgerState.whitelists,
      dynamicRules: state.ledgerState.dynamicRules,
      locale: state.locale,
      adpcEnabled: state.consentAutopilot?.adpcEnabled ?? false,
      targetBrowser: browserTarget,
    });
    const zipBytes = buildUncompressedZip(entries);
    const copy = new Uint8Array(zipBytes.length);
    copy.set(zipBytes);
    const blob = new Blob([copy.buffer], { type: 'application/zip' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download =
      browserTarget === 'firefox'
        ? 'aether-firefox-extension.zip'
        : 'aether-mv3-extension.zip';
    a.click();
    URL.revokeObjectURL(url);
  };

  const selectedFile = mv3Files.find((f) => f.path === previewPath) ?? mv3Files[0];

  // Windows 1-Click EXE Builder state
  const [exeMode, setExeMode] = useState<DesktopExeMode>('webview');
  const [exeName, setExeName] = useState(DEFAULT_EXE_NAME);
  const [autoInstallDeps, setAutoInstallDeps] = useState(true);
  const [builderScript, setBuilderScript] = useState<string>(
    '# Lade build_aether_exe.py aus lokalem Asset...\n'
  );
  const [oneClickBatScript, setOneClickBatScript] = useState<string>(
    ONE_CLICK_BUILD_BAT_FALLBACK
  );
  const [exePreviewPath, setExePreviewPath] = useState('BUILD_AETHER_EXE.bat');
  const [copiedCli, setCopiedCli] = useState(false);
  const [packagingExeKit, setPackagingExeKit] = useState(false);
  const icoCanvasRef = useRef<HTMLCanvasElement | null>(null);

  useEffect(() => {
    let active = true;
    const loadAssets = async () => {
      try {
        const res = await fetch(PYTHON_BUILDER_ASSET_PATH);
        if (res.ok) {
          const text = await res.text();
          if (active) setBuilderScript(text);
        }
      } catch {
        // Offline standalone fallback
      }

      try {
        const batRes = await fetch(ONE_CLICK_BAT_ASSET_PATH);
        if (batRes.ok && active) {
          setOneClickBatScript(await batRes.text());
        }
      } catch {
        // Fallback already populated
      }
    };
    void loadAssets();
    return () => {
      active = false;
    };
  }, []);

  const drawAetherDesktopIcon = (canvas: HTMLCanvasElement, size = 64) => {
    canvas.width = size;
    canvas.height = size;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    ctx.clearRect(0, 0, size, size);

    const r = size * 0.2;
    ctx.beginPath();
    ctx.roundRect(1, 1, size - 2, size - 2, r);
    ctx.fillStyle = '#07090E';
    ctx.fill();
    ctx.lineWidth = Math.max(1.5, size * 0.04);
    ctx.strokeStyle = '#0891b2';
    ctx.stroke();

    ctx.beginPath();
    ctx.moveTo(size * 0.5, size * 0.17);
    ctx.lineTo(size * 0.82, size * 0.79);
    ctx.lineTo(size * 0.18, size * 0.79);
    ctx.closePath();
    ctx.lineWidth = Math.max(2.2, size * 0.045);
    ctx.lineJoin = 'round';
    ctx.strokeStyle = '#22d3ee';
    ctx.stroke();

    ctx.beginPath();
    ctx.arc(size * 0.5, size * 0.59, size * 0.085, 0, Math.PI * 2);
    ctx.fillStyle = '#34d399';
    ctx.fill();
  };

  useEffect(() => {
    if (icoCanvasRef.current) {
      drawAetherDesktopIcon(icoCanvasRef.current, 64);
    }
  }, []);

  const exeConfig = useMemo(
    () => ({
      mode: exeMode,
      exeName,
      autoInstallDeps,
    }),
    [exeMode, exeName, autoInstallDeps]
  );

  const exeCliCommand = useMemo(() => buildExeCliCommand(exeConfig), [exeConfig]);
  const desktopKitFiles = useMemo(
    () => generateDesktopExeKitFiles(exeConfig, builderScript, oneClickBatScript, state.locale),
    [exeConfig, builderScript, oneClickBatScript, state.locale]
  );
  const selectedDesktopFile =
    desktopKitFiles.find((f) => f.path === exePreviewPath) ?? desktopKitFiles[0];

  const handleCopyCli = async () => {
    try {
      await navigator.clipboard.writeText(exeCliCommand);
      setCopiedCli(true);
      setTimeout(() => setCopiedCli(false), 1800);
    } catch {
      // Clipboard blocked in non-focused context
    }
  };

  const handleDownloadBuilderPy = () => {
    const blob = new Blob([builderScript], { type: 'text/x-python;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = 'build_aether_exe.py';
    a.click();
    URL.revokeObjectURL(url);
  };

  const handleDownloadExeKitZip = async () => {
    setPackagingExeKit(true);
    try {
      let standaloneHtml = '';
      try {
        const htmlRes = await fetch(STANDALONE_HTML_ASSET_PATH);
        if (htmlRes.ok) {
          standaloneHtml = await htmlRes.text();
        }
      } catch {
        // Fallback below
      }
      if (!standaloneHtml || !standaloneHtml.includes('<div id="root">')) {
        standaloneHtml = `<!doctype html>\n${document.documentElement.outerHTML}`;
      }

      const zipBytes = buildDesktopExeBuilderZip({
        config: exeConfig,
        builderScriptSource: builderScript,
        oneClickBatSource: oneClickBatScript,
        standaloneHtmlContent: standaloneHtml,
      });
      const copy = new Uint8Array(zipBytes.length);
      copy.set(zipBytes);
      const blob = new Blob([copy.buffer], { type: 'application/zip' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = 'aether-exe-builder.zip';
      a.click();
      URL.revokeObjectURL(url);
    } finally {
      setPackagingExeKit(false);
    }
  };

  return (
    <>
      {/* Cross-Browser Extension Package Generator (Chromium MV3 & Firefox WebExtension) */}
      <section className="p-5 bg-white dark:bg-[#0D121C] border border-slate-200 dark:border-slate-800 rounded-lg space-y-4">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <h2 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
              {isDe
                ? 'Cross-Browser Erweiterungspaket (Chrome / Edge / Brave & Firefox)'
                : 'Cross-Browser Extension Bundle (Chrome / Edge / Brave & Firefox)'}
            </h2>
            <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
              {isDe
                ? 'CSP-konformes Paket mit shared/browser-compat.js (browser ?? chrome), manifest.firefox.json (sidebar_action + webRequestBlocking), DNR, _locales & Ephemeral Tab-Close Purge.'
                : 'Strict-CSP bundle with shared/browser-compat.js (browser ?? chrome), manifest.firefox.json (sidebar_action + webRequestBlocking), DNR, _locales & Ephemeral Tab-Close Purge.'}
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <div className="flex gap-1 p-1 bg-slate-100 dark:bg-[#111827] border border-slate-200 dark:border-slate-800 rounded-md text-xs">
              <button
                type="button"
                onClick={() => setTargetBrowser('chromium')}
                aria-pressed={targetBrowser === 'chromium'}
                className={`px-2.5 py-1 font-semibold rounded transition-colors ${
                  targetBrowser === 'chromium'
                    ? 'bg-white dark:bg-slate-800 text-slate-900 dark:text-slate-100 shadow-sm'
                    : 'text-slate-600 dark:text-slate-400'
                }`}
              >
                Chromium MV3
              </button>
              <button
                type="button"
                onClick={() => setTargetBrowser('firefox')}
                aria-pressed={targetBrowser === 'firefox'}
                className={`px-2.5 py-1 font-semibold rounded transition-colors ${
                  targetBrowser === 'firefox'
                    ? 'bg-white dark:bg-slate-800 text-slate-900 dark:text-slate-100 shadow-sm'
                    : 'text-slate-600 dark:text-slate-400'
                }`}
              >
                Firefox WebExtension
              </button>
            </div>
            <button
              type="button"
              onClick={() => handleDownloadExtensionZip('chromium')}
              className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-semibold rounded-md bg-slate-900 dark:bg-slate-100 text-white dark:text-slate-900 hover:opacity-90 whitespace-nowrap"
            >
              <Download className="w-3.5 h-3.5" />
              <span>{isDe ? 'MV3-Extension (.zip)' : 'MV3 Extension (.zip)'}</span>
            </button>
            <button
              type="button"
              onClick={() => handleDownloadExtensionZip('firefox')}
              className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-semibold rounded-md bg-cyan-700 hover:bg-cyan-800 text-white whitespace-nowrap"
            >
              <Download className="w-3.5 h-3.5" />
              <span>{isDe ? 'Firefox-Extension (.zip)' : 'Firefox Extension (.zip)'}</span>
            </button>
          </div>
        </div>

        <div className="p-3 rounded-md bg-slate-50 dark:bg-[#111827] border border-slate-200 dark:border-slate-800 text-[11px] text-slate-600 dark:text-slate-300">
          {isDe ? (
            <>
              <strong>Schnelltest in Firefox:</strong> <code className="font-mono">aether-firefox-extension.zip</code> entpacken →{' '}
              <code className="font-mono">about:debugging#/runtime/this-firefox</code> öffnen →{' '}
              <em>„Temporäres Add-on laden…“</em> → <code className="font-mono">manifest.json</code> wählen · Side Panel via <code className="font-mono">Alt+Shift+S</code>.
            </>
          ) : (
            <>
              <strong>Quick Test in Firefox:</strong> Unzip <code className="font-mono">aether-firefox-extension.zip</code> → open{' '}
              <code className="font-mono">about:debugging#/runtime/this-firefox</code> →{' '}
              <em>“Load Temporary Add-on…”</em> → select <code className="font-mono">manifest.json</code> · Side Panel via <code className="font-mono">Alt+Shift+S</code>.
            </>
          )}
        </div>

        <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
          <div className="space-y-1">
            {mv3Files.map((file) => (
              <button
                key={file.path}
                type="button"
                onClick={() => setPreviewPath(file.path)}
                className={`w-full text-left px-3 py-2 rounded text-xs font-mono flex items-center gap-2 border transition-colors ${
                  previewPath === file.path
                    ? 'bg-cyan-50 dark:bg-cyan-950/40 border-cyan-500 text-slate-900 dark:text-slate-100'
                    : 'bg-slate-50 dark:bg-[#111827] border-slate-200 dark:border-slate-800 text-slate-600 dark:text-slate-300'
                }`}
              >
                <FileCode className="w-3.5 h-3.5 shrink-0" />
                <span className="truncate">{file.path}</span>
              </button>
            ))}
          </div>
          <div className="lg:col-span-2 bg-slate-50 dark:bg-[#07090E] border border-slate-200 dark:border-slate-800 rounded-md p-3 overflow-x-auto">
            <div className="text-[11px] text-slate-500 dark:text-slate-400 mb-2">
              {selectedFile.path} · {selectedFile.description}
            </div>
            <pre className="text-[11px] font-mono text-slate-800 dark:text-slate-200 leading-relaxed max-h-64 overflow-y-auto">
              {selectedFile.content}
            </pre>
          </div>
        </div>
      </section>

      {/* Windows 1-Click EXE Builder Card */}
      <section className="p-5 bg-white dark:bg-[#0D121C] border border-slate-200 dark:border-slate-800 rounded-lg space-y-4">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div className="flex items-start gap-3">
            <canvas
              ref={icoCanvasRef}
              aria-label="AETHER Desktop EXE Icon"
              className="w-12 h-12 rounded-lg border border-slate-200 dark:border-slate-800 shrink-0"
            />
            <div>
              <h2 className="text-sm font-semibold text-slate-900 dark:text-slate-100 flex items-center gap-2">
                <Monitor className="w-4 h-4 text-cyan-600 dark:text-cyan-400" />
                <span>
                  {isDe
                    ? '1-Click Windows EXE Builder (Entpacken & Doppelklicken)'
                    : '1-Click Windows EXE Builder (Unzip & Double-Click)'}
                </span>
              </h2>
              <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5 max-w-2xl">
                {isDe
                  ? 'Exportiert das komplette Paket `aether-exe-builder.zip` mit BUILD_AETHER_EXE.bat, build_aether_exe.py (Multi-Size .ico 16–256 px, Win32 --windowed Fallback, 127.0.0.1 Microserver) und offlinefähiger `aether_hygiene_engine.html`.'
                  : 'Exports the complete `aether-exe-builder.zip` kit with BUILD_AETHER_EXE.bat, build_aether_exe.py (multi-size .ico 16–256 px, Win32 --windowed fallback, 127.0.0.1 microserver), and offline `aether_hygiene_engine.html`.'}
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={handleDownloadBuilderPy}
              className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-semibold rounded-md border border-slate-300 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-800 whitespace-nowrap"
            >
              <Download className="w-3.5 h-3.5" />
              <span>{isDe ? 'Builder-Skript (.py)' : 'Builder Script (.py)'}</span>
            </button>
            <button
              type="button"
              onClick={() => void handleDownloadExeKitZip()}
              disabled={packagingExeKit}
              className="inline-flex items-center gap-2 px-4 py-2 text-xs font-semibold rounded-md bg-cyan-700 hover:bg-cyan-800 text-white whitespace-nowrap disabled:opacity-60"
            >
              <Download className="w-3.5 h-3.5" />
              <span>
                {packagingExeKit
                  ? isDe
                    ? 'Erstelle aether-exe-builder.zip…'
                    : 'Building aether-exe-builder.zip…'
                  : isDe
                    ? '1-Click Windows EXE Builder herunterladen (aether-exe-builder.zip)'
                    : 'Download 1-Click Windows EXE Builder (aether-exe-builder.zip)'}
              </span>
            </button>
          </div>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-3 gap-4 pt-2 border-t border-slate-200 dark:border-slate-800 text-xs">
          <div>
            <div className="text-slate-500 dark:text-slate-400 mb-1.5">
              {isDe ? 'Fenster-Modus (--mode)' : 'Window Mode (--mode)'}
            </div>
            <div className="flex gap-1 p-1 bg-slate-100 dark:bg-[#111827] border border-slate-200 dark:border-slate-800 rounded-md w-fit">
              <button
                type="button"
                onClick={() => setExeMode('webview')}
                className={`px-3 py-1 font-semibold rounded ${
                  exeMode === 'webview'
                    ? 'bg-white dark:bg-slate-800 text-slate-900 dark:text-slate-100 shadow-sm'
                    : 'text-slate-600 dark:text-slate-400'
                }`}
              >
                webview (WebView2)
              </button>
              <button
                type="button"
                onClick={() => setExeMode('app')}
                className={`px-3 py-1 font-semibold rounded ${
                  exeMode === 'app'
                    ? 'bg-white dark:bg-slate-800 text-slate-900 dark:text-slate-100 shadow-sm'
                    : 'text-slate-600 dark:text-slate-400'
                }`}
              >
                app (~7 MB)
              </button>
            </div>
          </div>

          <div>
            <label
              htmlFor="exe-name-input"
              className="block text-slate-500 dark:text-slate-400 mb-1.5"
            >
              {isDe ? 'EXE-Dateiname (--name)' : 'Executable Name (--name)'}
            </label>
            <input
              id="exe-name-input"
              type="text"
              value={exeName}
              onChange={(e) => setExeName(e.target.value)}
              className="w-full px-3 py-1.5 rounded-md border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-[#111827] font-mono text-xs text-slate-900 dark:text-slate-100 focus:outline-none focus:border-cyan-500"
            />
          </div>

          <div className="flex flex-col justify-between">
            <div className="text-slate-500 dark:text-slate-400 mb-1.5">
              {isDe ? 'Build-Optionen' : 'Build Options'}
            </div>
            <label className="inline-flex items-center gap-2 cursor-pointer select-none py-1.5">
              <input
                type="checkbox"
                checked={autoInstallDeps}
                onChange={(e) => setAutoInstallDeps(e.target.checked)}
                className="accent-cyan-600"
              />
              <span className="text-slate-700 dark:text-slate-300 font-mono">
                --install (pyinstaller{exeMode === 'webview' ? ' + pywebview' : ''})
              </span>
            </label>
          </div>
        </div>

        <div className="flex items-center justify-between gap-3 px-3 py-2 rounded-md bg-slate-50 dark:bg-[#07090E] border border-slate-200 dark:border-slate-800">
          <code className="text-xs font-mono text-slate-800 dark:text-cyan-300 truncate">
            {exeCliCommand}
          </code>
          <button
            type="button"
            onClick={() => void handleCopyCli()}
            className="inline-flex items-center gap-1.5 px-2.5 py-1 text-[11px] font-semibold rounded border border-slate-300 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-800 shrink-0"
          >
            {copiedCli ? <Check className="w-3.5 h-3.5 text-emerald-500" /> : <Copy className="w-3.5 h-3.5" />}
            <span>{copiedCli ? (isDe ? 'Kopiert' : 'Copied') : isDe ? 'Befehl kopieren' : 'Copy CLI'}</span>
          </button>
        </div>

        <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
          <div className="space-y-1">
            {desktopKitFiles.map((file) => (
              <button
                key={file.path}
                type="button"
                onClick={() => setExePreviewPath(file.path)}
                className={`w-full text-left px-3 py-2 rounded text-xs font-mono flex items-center gap-2 border ${
                  exePreviewPath === file.path
                    ? 'bg-cyan-50 dark:bg-cyan-950/40 border-cyan-500 text-slate-900 dark:text-slate-100'
                    : 'bg-slate-50 dark:bg-[#111827] border-slate-200 dark:border-slate-800 text-slate-600 dark:text-slate-300'
                }`}
              >
                <FileCode className="w-3.5 h-3.5 shrink-0" />
                <span className="truncate">{file.path}</span>
              </button>
            ))}
          </div>
          <div className="lg:col-span-2 bg-slate-50 dark:bg-[#07090E] border border-slate-200 dark:border-slate-800 rounded-md p-3 overflow-x-auto">
            <div className="text-[11px] text-slate-500 dark:text-slate-400 mb-2">
              {selectedDesktopFile.path} · {selectedDesktopFile.description}
            </div>
            <pre className="text-[11px] font-mono text-slate-800 dark:text-slate-200 leading-relaxed max-h-64 overflow-y-auto">
              {selectedDesktopFile.content}
            </pre>
          </div>
        </div>
      </section>
    </>
  );
};
