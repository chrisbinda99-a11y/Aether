import React, { useMemo, useState } from 'react';
import { CheckCircle2, Download, FileCode, Play, RotateCcw, XCircle } from 'lucide-react';
import { getT } from '../core/i18n';
import { buildUncompressedZip, generateMv3ExtensionFiles } from '../core/mv3Bundle';
import type { AppState, Locale, SelfTestAssertion, ThemeMode } from '../core/schemas';
import { runLabSelfTestSuite } from '../core/selfTest';

interface SelfTestSettingsViewProps {
  state: AppState;
  onSetLocale: (locale: Locale) => void;
  onSetTheme: (theme: ThemeMode) => void;
  onResetOnboarding: () => void;
  onExportReport: (format: 'json' | 'csv' | 'md') => void;
  onResetAllData: () => void;
}

export const SelfTestSettingsView: React.FC<SelfTestSettingsViewProps> = ({
  state,
  onSetLocale,
  onSetTheme,
  onResetOnboarding,
  onExportReport,
  onResetAllData,
}) => {
  const isDe = state.locale === 'de';
  const t = getT(state.locale);

  const [running, setRunning] = useState(false);
  const [testResults, setTestResults] = useState<SelfTestAssertion[] | null>(null);
  const mv3Files = useMemo(
    () =>
      generateMv3ExtensionFiles({
        whitelists: state.ledgerState.whitelists,
        dynamicRules: state.ledgerState.dynamicRules,
      }),
    [state.ledgerState.whitelists, state.ledgerState.dynamicRules]
  );
  const [previewPath, setPreviewPath] = useState(mv3Files[0].path);

  const handleRunTests = async () => {
    setRunning(true);
    try {
      const res = await runLabSelfTestSuite();
      setTestResults(res);
    } finally {
      setRunning(false);
    }
  };

  const generateIconPngBytes = async (size: number): Promise<Uint8Array> => {
    const canvas = document.createElement('canvas');
    canvas.width = size;
    canvas.height = size;
    const ctx = canvas.getContext('2d');
    if (ctx) {
      ctx.fillStyle = '#07090E';
      ctx.fillRect(0, 0, size, size);
      ctx.strokeStyle = '#06b6d4';
      ctx.lineWidth = Math.max(1.5, size * 0.08);
      ctx.beginPath();
      ctx.arc(size / 2, size / 2, size * 0.34, 0, Math.PI * 2);
      ctx.stroke();
      ctx.fillStyle = '#10b981';
      ctx.beginPath();
      ctx.arc(size / 2, size / 2, size * 0.14, 0, Math.PI * 2);
      ctx.fill();
    }
    const blob = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, 'image/png'));
    if (!blob) return new Uint8Array();
    const buffer = await blob.arrayBuffer();
    return new Uint8Array(buffer);
  };

  const handleDownloadMv3Zip = async () => {
    const iconEntries = await Promise.all(
      [16, 48, 128].map(async (size) => ({
        path: `icons/icon${size}.png`,
        description: `MV3 Extension PNG Icon (${size}x${size})`,
        content: await generateIconPngBytes(size),
      }))
    );
    const zipBytes = buildUncompressedZip([...mv3Files, ...iconEntries]);
    const copy = new Uint8Array(zipBytes.length);
    copy.set(zipBytes);
    const blob = new Blob([copy.buffer], { type: 'application/zip' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = 'aether-mv3-extension.zip';
    a.click();
    URL.revokeObjectURL(url);
  };

  const selectedFile = mv3Files.find((f) => f.path === previewPath) ?? mv3Files[0];

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4 pb-4 border-b border-slate-200 dark:border-slate-800">
        <div>
          <h1 className="text-xl font-bold tracking-tight text-slate-900 dark:text-slate-100">
            {isDe ? 'Lab Self-Test, Einstellungen & MV3-Paket' : 'Lab Self-Test, Settings & MV3 Bundle'}
          </h1>
          <p className="text-xs text-slate-500 dark:text-slate-400 mt-1">
            {isDe
              ? 'Automatisierte Verifikations-Suite für Hash-Chain, 2PC-Canary, Breakage-Oracle & Panic-Latenz sowie Berichts- und Extension-Export.'
              : 'Automated verification suite for hash chain, 2PC canary, Breakage Oracle & panic latency plus report and extension export.'}
          </p>
        </div>
      </div>

      {/* Lab Self-Test Suite */}
      <section className="p-5 bg-white dark:bg-[#0D121C] border border-slate-200 dark:border-slate-800 rounded-lg space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
              {isDe ? 'Integrierte Lab Self-Test-Suite' : 'Built-in Lab Self-Test Suite'}
            </h2>
            <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
              {isDe
                ? 'Führt 4 End-to-End-Protokollprüfungen gegen die echte Krypto-, Canary- und Oracle-Engine aus.'
                : 'Executes 4 end-to-end protocol assertions against the live crypto, canary, and oracle engine.'}
            </p>
          </div>
          <button
            type="button"
            onClick={handleRunTests}
            disabled={running}
            className="inline-flex items-center gap-2 px-4 py-2 text-xs font-semibold rounded-md bg-cyan-700 hover:bg-cyan-800 text-white transition-colors whitespace-nowrap disabled:opacity-60"
          >
            <Play className="w-3.5 h-3.5" />
            <span>{running ? (isDe ? 'Prüfe…' : 'Running…') : t.actions.runSelfTests}</span>
          </button>
        </div>

        {testResults ? (
          <div className="divide-y divide-slate-200 dark:divide-slate-800">
            {testResults.map((res) => (
              <div key={res.id} className="py-3 flex items-start justify-between gap-4 text-xs">
                <div className="flex items-start gap-2.5 min-w-0">
                  {res.passed ? (
                    <CheckCircle2 className="w-4 h-4 text-emerald-600 dark:text-emerald-400 shrink-0 mt-0.5" />
                  ) : (
                    <XCircle className="w-4 h-4 text-rose-600 dark:text-rose-400 shrink-0 mt-0.5" />
                  )}
                  <div className="min-w-0">
                    <div className="font-semibold text-slate-900 dark:text-slate-100">
                      {res.name}
                    </div>
                    <div className="text-slate-600 dark:text-slate-400 mt-0.5">{res.details}</div>
                  </div>
                </div>
                <div className="font-mono tabular-nums text-right shrink-0">
                  <span
                    className={`font-semibold ${
                      res.passed
                        ? 'text-emerald-700 dark:text-emerald-400'
                        : 'text-rose-700 dark:text-rose-400'
                    }`}
                  >
                    {res.passed ? 'PASS' : 'FAIL'}
                  </span>
                  <div className="text-[11px] text-slate-500">{res.durationMs} ms</div>
                </div>
              </div>
            ))}
          </div>
        ) : (
          <div className="py-4 text-xs text-slate-500 dark:text-slate-400">
            {isDe
              ? 'Klicken Sie auf "Alle Selbsttests starten", um alle Sicherheits- und Rollback-Invarianten zu verifizieren.'
              : 'Click "Run All Self-Tests" to verify all safety and rollback invariants.'}
          </div>
        )}
      </section>

      {/* Settings & Scientific Report Export */}
      <div className="grid grid-cols-1 xl:grid-cols-2 gap-6">
        <section className="p-5 bg-white dark:bg-[#0D121C] border border-slate-200 dark:border-slate-800 rounded-lg space-y-4">
          <h2 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
            {isDe ? 'Sprache, Theme & Onboarding' : 'Language, Theme & Onboarding'}
          </h2>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 text-xs">
            <div>
              <div className="text-slate-500 dark:text-slate-400 mb-1.5">
                {isDe ? 'Sprache (i18n)' : 'Language (i18n)'}
              </div>
              <div className="flex gap-1 p-1 bg-slate-100 dark:bg-[#111827] border border-slate-200 dark:border-slate-800 rounded-md w-fit">
                {(['de', 'en'] as Locale[]).map((loc) => (
                  <button
                    key={loc}
                    type="button"
                    onClick={() => onSetLocale(loc)}
                    className={`px-3 py-1 font-semibold rounded transition-colors ${
                      state.locale === loc
                        ? 'bg-white dark:bg-slate-800 text-slate-900 dark:text-slate-100 shadow-sm'
                        : 'text-slate-600 dark:text-slate-400'
                    }`}
                  >
                    {loc.toUpperCase()}
                  </button>
                ))}
              </div>
            </div>

            <div>
              <div className="text-slate-500 dark:text-slate-400 mb-1.5">Theme</div>
              <div className="flex gap-1 p-1 bg-slate-100 dark:bg-[#111827] border border-slate-200 dark:border-slate-800 rounded-md w-fit">
                {(['light', 'dark'] as ThemeMode[]).map((th) => (
                  <button
                    key={th}
                    type="button"
                    onClick={() => onSetTheme(th)}
                    className={`px-3 py-1 font-semibold rounded transition-colors ${
                      state.theme === th
                        ? 'bg-white dark:bg-slate-800 text-slate-900 dark:text-slate-100 shadow-sm'
                        : 'text-slate-600 dark:text-slate-400'
                    }`}
                  >
                    {th === 'light' ? (isDe ? 'Hell' : 'Light') : isDe ? 'Dunkel' : 'Dark'}
                  </button>
                ))}
              </div>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-3 pt-2 border-t border-slate-200 dark:border-slate-800">
            <button
              type="button"
              onClick={onResetOnboarding}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded border border-slate-300 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-800"
            >
              <RotateCcw className="w-3.5 h-3.5" />
              <span>{isDe ? 'Onboarding-Assistent öffnen' : 'Open Onboarding Wizard'}</span>
            </button>

            <button
              type="button"
              onClick={onResetAllData}
              className="px-3 py-1.5 text-xs font-medium rounded border border-rose-300 dark:border-rose-800 text-rose-700 dark:text-rose-400 hover:bg-rose-50 dark:hover:bg-rose-950/40"
            >
              {isDe ? 'Lab-Zustand zurücksetzen' : 'Reset Lab State'}
            </button>
          </div>
        </section>

        <section className="p-5 bg-white dark:bg-[#0D121C] border border-slate-200 dark:border-slate-800 rounded-lg space-y-4">
          <h2 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
            {isDe ? 'Wissenschaftlicher Audit-Export' : 'Scientific Audit Export'}
          </h2>
          <p className="text-xs text-slate-500 dark:text-slate-400">
            {isDe
              ? 'Exportieren Sie alle gemessenen Funde, SWDM-v4-Bilanzen und Transaktionen als JSON, CSV oder Markdown.'
              : 'Export all measured findings, SWDM v4 balances, and transactions as JSON, CSV, or Markdown.'}
          </p>
          <div className="flex flex-wrap gap-2">
            <button
              type="button"
              onClick={() => onExportReport('json')}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold rounded border border-slate-300 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-800"
            >
              <Download className="w-3.5 h-3.5" />
              <span>{t.actions.exportJson}</span>
            </button>
            <button
              type="button"
              onClick={() => onExportReport('csv')}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold rounded border border-slate-300 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-800"
            >
              <Download className="w-3.5 h-3.5" />
              <span>{t.actions.exportCsv}</span>
            </button>
            <button
              type="button"
              onClick={() => onExportReport('md')}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold rounded border border-slate-300 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-800"
            >
              <Download className="w-3.5 h-3.5" />
              <span>{t.actions.exportMd}</span>
            </button>
          </div>
        </section>
      </div>

      {/* Manifest V3 Chromium Extension Package Generator */}
      <section className="p-5 bg-white dark:bg-[#0D121C] border border-slate-200 dark:border-slate-800 rounded-lg space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
              {isDe ? 'Manifest-V3-Erweiterungspaket (Chrome / Edge / Brave)' : 'Manifest V3 Extension Bundle (Chrome / Edge / Brave)'}
            </h2>
            <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
              {isDe
                ? 'Direkt entpackbare MV3-Erweiterung mit manifest.json, _locales, Service Worker, Content Telemetry Agent und Side Panel.'
                : 'Ready-to-load MV3 extension bundle with manifest.json, _locales, service worker, content telemetry agent, and side panel.'}
            </p>
          </div>
          <button
            type="button"
            onClick={() => void handleDownloadMv3Zip()}
            className="inline-flex items-center gap-2 px-4 py-2 text-xs font-semibold rounded-md bg-slate-900 dark:bg-slate-100 text-white dark:text-slate-900 hover:opacity-90 whitespace-nowrap"
          >
            <Download className="w-3.5 h-3.5" />
            <span>{t.actions.downloadMv3}</span>
          </button>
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
    </div>
  );
};
