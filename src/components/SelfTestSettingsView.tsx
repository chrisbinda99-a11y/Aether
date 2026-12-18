import React, { useState } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  Download,
  Monitor,
  Play,
  Power,
  RotateCcw,
  XCircle,
} from 'lucide-react';
import type { DesktopSettingsPatch, DesktopStatusPayload } from '../core/desktopBridge';
import { getT } from '../core/i18n';
import type { AppState, Locale, SelfTestAssertion, ThemeMode } from '../core/schemas';
import { runLabSelfTestSuite } from '../core/selfTest';
import { OwnerDownloadsPanel } from './OwnerDownloadsPanel';

const OWNER_DOWNLOADS_ENABLED = import.meta.env.VITE_ENABLE_OWNER_DOWNLOADS === 'true';

interface SelfTestSettingsViewProps {
  state: AppState;
  desktopStatus: DesktopStatusPayload;
  onUpdateDesktopSettings: (patch: DesktopSettingsPatch) => Promise<void> | void;
  onQuitDesktopApp: () => Promise<void> | void;
  onSetLocale: (locale: Locale) => void;
  onSetTheme: (theme: ThemeMode) => void;
  onResetOnboarding: () => void;
  onExportReport: (format: 'json' | 'csv' | 'md') => void;
  onResetAllData: () => void;
}

export const SelfTestSettingsView: React.FC<SelfTestSettingsViewProps> = ({
  state,
  desktopStatus,
  onUpdateDesktopSettings,
  onQuitDesktopApp,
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

  const handleRunTests = async () => {
    setRunning(true);
    try {
      const res = await runLabSelfTestSuite();
      setTestResults(res);
    } finally {
      setRunning(false);
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4 pb-4 border-b border-slate-200 dark:border-slate-800">
        <div>
          <h1 className="text-xl font-bold tracking-tight text-slate-900 dark:text-slate-100">
            {isDe ? 'Lab Self-Test, Einstellungen & Export' : 'Lab Self-Test, Settings & Export'}
          </h1>
          <p className="text-xs text-slate-500 dark:text-slate-400 mt-1">
            {OWNER_DOWNLOADS_ENABLED
              ? isDe
                ? 'Automatisierte Verifikations-Suite für FIPS 180-4 SHA-256, 2PC-Canary, SWDM v4, Welch t-Test & Panic sowie MV3- & Windows-EXE-Export.'
                : 'Automated verification suite for FIPS 180-4 SHA-256, 2PC canary, SWDM v4, Welch t-test & panic plus MV3 and Windows EXE bundle export.'
              : isDe
                ? 'Automatisierte Verifikations-Suite für FIPS 180-4 SHA-256, 2PC-Canary, SWDM v4, Welch t-Test & Panic sowie wissenschaftlichen Audit-Export.'
                : 'Automated verification suite for FIPS 180-4 SHA-256, 2PC canary, SWDM v4, Welch t-test & panic plus scientific audit export.'}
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
                ? 'Führt 10 End-to-End-Protokollprüfungen gegen Krypto-Ledger, Canary, Oracle, SWDM v4, Welch t-Test, DSGVO-Consent-Autopilot, Cross-Browser-Compat (Firefox/Chromium) & Overlay-/Scroll-Unblock (Safe-Fallback 1×/10m) aus.'
                : 'Executes 10 end-to-end protocol assertions against crypto ledger, canary, oracle, SWDM v4, Welch t-test, GDPR Consent Autopilot, Cross-Browser Compat (Firefox/Chromium) & Overlay/Scroll Unblock (Safe-Fallback 1×/10m).'}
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
              ? 'Klicken Sie auf "Alle Selbsttests starten", um alle Sicherheits- und Mathematik-Invarianten zu verifizieren.'
              : 'Click "Run All Self-Tests" to verify all safety and mathematical invariants.'}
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
              <div className="text-slate-500 dark:text-slate-400 mb-1.5">
                {isDe ? 'Erscheinungsbild' : 'Theme'}
              </div>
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
              ? 'Exportieren Sie alle gemessenen Funde, SWDM-v4-Bilanzen (inkl. Green-Hosting- & Wiederkehrer-Parametern) und Transaktionen.'
              : 'Export all measured findings, SWDM v4 balances (with green hosting & return ratio parameters), and transactions.'}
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

      {/* Desktop, System-Tray & Windows-11-Autostart */}
      <section
        aria-label={t.desktop.sectionTitle}
        className="p-5 bg-white dark:bg-[#0D121C] border border-slate-200 dark:border-slate-800 rounded-lg space-y-4"
      >
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div>
            <h2 className="text-sm font-semibold text-slate-900 dark:text-slate-100 flex items-center gap-2">
              <Monitor className="w-4 h-4 text-cyan-600 dark:text-cyan-400 shrink-0" />
              <span>{t.desktop.sectionTitle}</span>
            </h2>
            <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
              {t.desktop.sectionSubtitle}
            </p>
          </div>

          <div className="text-right font-mono text-[11px] shrink-0">
            <div
              className={`font-semibold ${
                desktopStatus.isDesktop
                  ? 'text-emerald-700 dark:text-emerald-400'
                  : 'text-slate-600 dark:text-slate-300'
              }`}
            >
              {desktopStatus.isDesktop
                ? desktopStatus.isMsixPackaged
                  ? t.desktop.modeMsix
                  : t.desktop.modeDesktop
                : t.desktop.modeWeb}
            </div>
            <div className="text-slate-500 dark:text-slate-400">
              {desktopStatus.trayAvailable ? t.desktop.trayReady : t.desktop.trayPreview} · v
              {desktopStatus.appVersion}
            </div>
          </div>
        </div>

        {desktopStatus.autostartBlockedByWindows && (
          <div
            role="alert"
            className="p-3 rounded-md border border-amber-300 dark:border-amber-800 bg-amber-50 dark:bg-amber-950/30 text-xs text-amber-900 dark:text-amber-200 flex items-start gap-2.5"
          >
            <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5 text-amber-600 dark:text-amber-400" />
            <span>{t.desktop.blockedByWindows}</span>
          </div>
        )}

        <div className="divide-y divide-slate-200 dark:divide-slate-800 border border-slate-200 dark:border-slate-800 rounded-md">
          <label className="flex items-center justify-between gap-4 p-3.5 cursor-pointer hover:bg-slate-50 dark:hover:bg-[#111827] transition-colors">
            <div className="min-w-0">
              <div className="text-xs font-semibold text-slate-900 dark:text-slate-100">
                {t.desktop.autostartLabel}
              </div>
              <div className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5">
                {t.desktop.autostartDesc}
              </div>
            </div>
            <input
              type="checkbox"
              checked={desktopStatus.autostartEnabled}
              onChange={(e) => void onUpdateDesktopSettings({ autostartEnabled: e.target.checked })}
              className="w-4 h-4 accent-cyan-600 shrink-0"
            />
          </label>

          <label className="flex items-center justify-between gap-4 p-3.5 cursor-pointer hover:bg-slate-50 dark:hover:bg-[#111827] transition-colors">
            <div className="min-w-0">
              <div className="text-xs font-semibold text-slate-900 dark:text-slate-100">
                {t.desktop.startMinimizedLabel}
              </div>
              <div className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5">
                {t.desktop.startMinimizedDesc}
              </div>
            </div>
            <input
              type="checkbox"
              checked={desktopStatus.startMinimized}
              onChange={(e) => void onUpdateDesktopSettings({ startMinimized: e.target.checked })}
              className="w-4 h-4 accent-cyan-600 shrink-0"
            />
          </label>

          <label className="flex items-center justify-between gap-4 p-3.5 cursor-pointer hover:bg-slate-50 dark:hover:bg-[#111827] transition-colors">
            <div className="min-w-0">
              <div className="text-xs font-semibold text-slate-900 dark:text-slate-100">
                {t.desktop.minimizeOnCloseLabel}
              </div>
              <div className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5">
                {t.desktop.minimizeOnCloseDesc}
              </div>
            </div>
            <input
              type="checkbox"
              checked={desktopStatus.minimizeToTrayOnClose}
              onChange={(e) =>
                void onUpdateDesktopSettings({ minimizeToTrayOnClose: e.target.checked })
              }
              className="w-4 h-4 accent-cyan-600 shrink-0"
            />
          </label>
        </div>

        <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
          <span className="text-[11px] text-slate-500 dark:text-slate-400">
            {t.desktop.quitWebHint}
          </span>
          <button
            type="button"
            disabled={!desktopStatus.isDesktop}
            onClick={() => void onQuitDesktopApp()}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold rounded-md border border-rose-300 dark:border-rose-800 text-rose-700 dark:text-rose-400 hover:bg-rose-50 dark:hover:bg-rose-950/40 whitespace-nowrap disabled:opacity-50 disabled:cursor-not-allowed"
          >
            <Power className="w-3.5 h-3.5" />
            <span>{t.desktop.quitButton}</span>
          </button>
        </div>
      </section>

      {OWNER_DOWNLOADS_ENABLED ? <OwnerDownloadsPanel state={state} /> : null}
    </div>
  );
};
