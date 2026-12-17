import React from 'react';
import { Monitor, Shield, X, Zap } from 'lucide-react';
import { detectBrowserRuntimeMode } from '../core/browserCompat';
import { deriveActiveMeasuresForRecord } from '../core/consentAutopilot';
import type { DesktopStatusPayload } from '../core/desktopBridge';
import { getT } from '../core/i18n';
import { checkSafeDomainProtection } from '../core/safeDomains';
import type { ActiveDomainMeasure, AppState, AuditFinding, StallDiagnosticReason } from '../core/schemas';

interface SidePanelCockpitProps {
  open: boolean;
  onClose: () => void;
  state: AppState;
  desktopStatus: DesktopStatusPayload;
  onDryRunFinding: (finding: AuditFinding) => void;
  onToggleWhitelistOrigin: (origin: string) => void;
  onToggleAutopilot: () => void;
  onToggleDeepCoverage: () => void;
  onQuickCleanOrigin: (origin: string) => void;
  onTriggerPanic: () => void;
}

export const SidePanelCockpit: React.FC<SidePanelCockpitProps> = ({
  open,
  onClose,
  state,
  desktopStatus,
  onDryRunFinding,
  onToggleWhitelistOrigin,
  onToggleAutopilot,
  onToggleDeepCoverage,
  onQuickCleanOrigin,
  onTriggerPanic,
}) => {
  if (!open) return null;

  const isDe = state.locale === 'de';
  const t = getT(state.locale);
  const tab = state.tabs.find((x) => x.tabId === state.selectedTabId) ?? state.tabs[0];
  const originFindings = state.findings
    .filter((f) => f.origin === tab.origin && f.status === 'open' && f.classification !== 'essential')
    .sort((a, b) => b.impactScore - a.impactScore)
    .slice(0, 3);

  const safeCheck = checkSafeDomainProtection(
    tab.origin,
    state.ledgerState.whitelists,
    state.ledgerState.domainPolicies,
    tab
  );
  const isWhitelisted = state.ledgerState.whitelists.includes(tab.origin);
  const autopilot = state.consentAutopilot;
  const autopilotEnabled = autopilot?.autopilotEnabled ?? true;
  const matchingRecord =
    autopilot?.records.find((r) => r.origin === tab.origin) ?? autopilot?.records[0] ?? null;

  const runtimeMode = matchingRecord?.runtimeMode ?? detectBrowserRuntimeMode();
  const isEphemeralArmed = Boolean(
    matchingRecord && autopilot?.ephemeralOrigins?.[matchingRecord.origin]
  );
  const activeMeasures: ActiveDomainMeasure[] = matchingRecord
    ? matchingRecord.activeMeasures ??
      deriveActiveMeasuresForRecord({
        pageState: matchingRecord.pageState,
        action: matchingRecord.action,
        scrollRepaired: matchingRecord.scrollRepaired,
        overlayUnblocked: matchingRecord.overlayUnblocked,
        stallRecovered: matchingRecord.dynamicSectionRecovered,
        thirdPartyRefererStripOnly: autopilot?.thirdPartyRefererStripOnly ?? true,
        ephemeralArmed: isEphemeralArmed,
      })
    : safeCheck.protected
      ? ['NO_OP']
      : ['REFERER_HYGIENE'];
  const stallDiagnosis: StallDiagnosticReason = matchingRecord?.stallDiagnosis ?? 'none';
  const resolvedLocksCount = matchingRecord?.resolvedLocksCount ?? 0;
  const contentLoopActive = matchingRecord?.contentLoopActive ?? autopilotEnabled;
  const safeFallbackActive = Boolean(
    matchingRecord?.safeFallbackActive || matchingRecord?.reloadLimitReached
  );
  const lastTickTime = matchingRecord?.lastTickAt
    ? new Date(matchingRecord.lastTickAt).toLocaleTimeString()
    : autopilot?.lastCycleAt
      ? new Date(autopilot.lastCycleAt).toLocaleTimeString()
      : isDe
        ? 'Bereit'
        : 'Ready';

  const formatStallLabel = (reason: StallDiagnosticReason) => {
    switch (reason) {
      case 'blocker_collision':
        return isDe ? 'Blocker-Kollision' : 'Blocker Collision';
      case 'missing_element_timeout':
        return isDe ? 'Element-Timeout' : 'Element Timeout';
      case 'anti_breakage_fallback':
        return 'Safe-Fallback (1×/10m)';
      default:
        return isDe ? 'Nominal (0 Stalls)' : 'Nominal (0 Stalls)';
    }
  };

  const sidePanelStatusLabel = safeCheck.protected
    ? 'SAFE-DOMAIN'
    : !autopilotEnabled
      ? isDe
        ? 'PAUSIERT'
        : 'PAUSED'
      : safeFallbackActive
        ? 'SAFE-FALLBACK (1×/10m)'
        : matchingRecord?.action === 'AUTO_REJECT'
          ? 'AUTO-REJECTED'
          : matchingRecord?.action === 'AUTO_HEAL_SCOPED_UNBLOCK'
            ? 'AUTO-HEALED'
            : matchingRecord?.action === 'AUTO_ARM_EPHEMERAL' ||
                matchingRecord?.action === 'AUTO_PURGE_EXECUTED'
              ? 'EPHEMERAL ARMED'
              : 'PASSIVE GPC';

  return (
    <div
      className="fixed inset-0 z-50 flex justify-end"
      role="dialog"
      aria-modal="true"
      aria-label="AETHER Side Panel Cockpit"
    >
      <div className="fixed inset-0 bg-slate-950/40" onClick={onClose} aria-hidden="true" />
      <aside className="relative z-10 w-full max-w-sm h-full bg-white dark:bg-[#0B0F17] border-l border-slate-200 dark:border-slate-800 p-5 flex flex-col justify-between overflow-y-auto">
        <div className="space-y-5">
          <div className="flex items-center justify-between pb-3 border-b border-slate-200 dark:border-slate-800">
            <div>
              <div className="flex items-center gap-2">
                <h2 className="text-sm font-bold text-slate-900 dark:text-slate-100">
                  AETHER Side Panel Cockpit
                </h2>
                <span
                  data-testid="sidepanel-runtime-badge"
                  className="px-1.5 py-0.5 text-[10px] font-mono font-semibold rounded border border-slate-300 dark:border-slate-700 bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-300"
                >
                  {runtimeMode}
                </span>
              </div>
              <div className="text-[11px] font-mono text-slate-500 dark:text-slate-400">
                {tab.origin}
              </div>
            </div>
            <button
              type="button"
              onClick={onClose}
              aria-label={isDe ? 'Side Panel schließen' : 'Close Side Panel'}
              className="p-1.5 text-slate-500 hover:text-slate-900 dark:hover:text-slate-100 rounded"
            >
              <X className="w-4 h-4" />
            </button>
          </div>

          {/* Live Health Score */}
          <div className="p-4 bg-slate-50 dark:bg-[#111827] border border-slate-200 dark:border-slate-800 rounded-lg">
            <div className="flex items-center justify-between text-xs text-slate-500 dark:text-slate-400">
              <span>{isDe ? 'Tab-Health-Score' : 'Tab Health Score'}</span>
              <span className="font-mono">
                {state.activeCanaries.length > 0
                  ? `${state.activeCanaries.length} Canary`
                  : t.status.nominal}
              </span>
            </div>
            <div className="mt-1 flex items-baseline gap-2">
              <span className="text-3xl font-bold font-mono tabular-nums text-slate-900 dark:text-slate-100">
                {tab.healthScore}
              </span>
              <span className="text-xs font-mono text-slate-400">/ 100</span>
            </div>
            <div className="mt-2 text-[11px] font-mono tabular-nums text-slate-500 dark:text-slate-400">
              LoAF {tab.loafBlockingMs} ms · RAM {tab.memoryMb} MB · DOM {tab.domNodes}
            </div>
          </div>

          {/* Consent-Autopilot Live Status */}
          <div className="p-3.5 bg-slate-50 dark:bg-[#111827] border border-slate-200 dark:border-slate-800 rounded-lg space-y-2 text-xs">
            <div className="flex items-center justify-between gap-2">
              <span className="font-semibold text-slate-900 dark:text-slate-100">
                {isDe ? 'DSGVO-Autopilot (MAPE-K)' : 'GDPR Autopilot (MAPE-K)'}
              </span>
              <span className="px-2 py-0.5 text-[10px] font-mono font-bold rounded bg-cyan-950/60 text-cyan-300 border border-cyan-800">
                {sidePanelStatusLabel}
              </span>
            </div>
            <div className="grid grid-cols-2 gap-2 text-[11px] font-mono tabular-nums text-slate-600 dark:text-slate-300">
              <div>
                <span className="text-slate-500 block">CMP</span>
                <strong>{matchingRecord?.cmpVendor ?? 'NONE'}</strong>
              </div>
              <div className="text-right">
                <span className="text-slate-500 block">CFI-Score</span>
                <strong>{matchingRecord ? `${matchingRecord.cfi.score} / 100` : '100 / 100'}</strong>
              </div>
              <div>
                <span className="text-slate-500 block">Content-Loop</span>
                <strong
                  data-testid="sidepanel-content-loop"
                  className={
                    contentLoopActive
                      ? 'text-emerald-700 dark:text-emerald-400'
                      : 'text-slate-500'
                  }
                >
                  {contentLoopActive ? (isDe ? 'Aktiv' : 'Active') : isDe ? 'Pausiert' : 'Paused'} ·{' '}
                  {lastTickTime}
                </strong>
              </div>
              <div className="text-right">
                <span className="text-slate-500 block">
                  {isDe ? 'Sperren gelöst' : 'Locks Resolved'}
                </span>
                <strong data-testid="sidepanel-resolved-locks">{resolvedLocksCount}</strong>
              </div>
            </div>
            <div className="space-y-1 pt-1 border-t border-slate-200 dark:border-slate-800">
              <div className="flex items-center justify-between text-[11px] font-mono text-slate-500 dark:text-slate-400">
                <span>{isDe ? 'Diagnose' : 'Diagnosis'}:</span>
                <strong
                  data-testid="sidepanel-stall-diagnosis"
                  className={
                    stallDiagnosis === 'none'
                      ? 'text-emerald-700 dark:text-emerald-400'
                      : 'text-amber-700 dark:text-amber-300'
                  }
                >
                  {formatStallLabel(stallDiagnosis)}
                </strong>
              </div>
              <div
                data-testid="sidepanel-active-measures"
                className="flex flex-wrap gap-1 pt-0.5"
              >
                {activeMeasures.map((measure) => (
                  <span
                    key={measure}
                    className={`px-1.5 py-0.5 text-[10px] font-mono font-semibold rounded border ${
                      measure === 'NO_OP'
                        ? 'border-emerald-300 dark:border-emerald-800 bg-emerald-50 dark:bg-emerald-950/50 text-emerald-700 dark:text-emerald-300'
                        : measure === 'CMP_HEAL' ||
                            measure === 'OVERLAY_UNBLOCK' ||
                            measure === 'SCROLL_UNLOCK' ||
                            measure === 'STALL_RECOVERY'
                          ? 'border-cyan-300 dark:border-cyan-800 bg-cyan-50 dark:bg-cyan-950/50 text-cyan-700 dark:text-cyan-300'
                          : 'border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-700 dark:text-slate-300'
                    }`}
                  >
                    {measure}
                  </span>
                ))}
              </div>
            </div>
            <div className="text-[10px] font-mono text-slate-500 dark:text-slate-400 truncate">
              SHA-256:{' '}
              {matchingRecord && matchingRecord.sha256Hash !== 'passive-no-mutation'
                ? `${matchingRecord.sha256Hash.slice(0, 14)}…`
                : 'Sec-GPC: 1 active'}
            </div>
            <button
              type="button"
              onClick={onToggleAutopilot}
              className={`w-full py-1.5 px-2.5 text-[11px] font-semibold rounded border transition-colors ${
                autopilotEnabled
                  ? 'bg-emerald-700 text-white border-emerald-700'
                  : 'border-slate-300 dark:border-slate-700 text-slate-700 dark:text-slate-300'
              }`}
            >
              {isDe
                ? `Autopilot: ${autopilotEnabled ? 'AN' : 'AUS'}`
                : `Autopilot: ${autopilotEnabled ? 'ON' : 'OFF'}`}
            </button>
          </div>

          {/* Domain Whitelist Toggle */}
          <div className="flex items-center justify-between p-3 border border-slate-200 dark:border-slate-800 rounded-md text-xs">
            <div className="flex items-center gap-2">
              <Shield className="w-4 h-4 text-emerald-600 dark:text-emerald-400" />
              <div>
                <div className="font-medium text-slate-900 dark:text-slate-100">
                  {isDe ? 'Domain-Whitelist' : 'Domain Whitelist'}
                </div>
                <div className="text-[11px] text-slate-500">
                  {safeCheck.protected
                    ? isDe
                      ? 'Geschützt vor Eingriffen'
                      : 'Protected from auto-fixes'
                    : isDe
                      ? 'Überwachter Modus'
                      : 'Monitored mode'}
                </div>
              </div>
            </div>
            <button
              type="button"
              onClick={() => onToggleWhitelistOrigin(tab.origin)}
              className={`px-3 py-1.5 text-[11px] font-semibold rounded border transition-colors ${
                isWhitelisted
                  ? 'bg-emerald-700 text-white border-emerald-700'
                  : 'border-slate-300 dark:border-slate-700 text-slate-700 dark:text-slate-300'
              }`}
            >
              {isWhitelisted ? (isDe ? 'Aktiv' : 'On') : isDe ? 'Aus' : 'Off'}
            </button>
          </div>

          {/* Quick Switches: CDP Coverage & Quick-Clean */}
          <div className="grid grid-cols-2 gap-2 text-xs">
            <button
              type="button"
              onClick={onToggleDeepCoverage}
              className={`px-3 py-2 font-semibold rounded-md border transition-colors ${
                state.deepCoverageEnabled
                  ? 'bg-cyan-700 text-white border-cyan-700'
                  : 'border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800'
              }`}
            >
              CDP {state.deepCoverageEnabled ? (isDe ? 'Aktiv' : 'On') : isDe ? 'Aus' : 'Off'}
            </button>
            <button
              type="button"
              onClick={() => onQuickCleanOrigin(tab.origin)}
              className="px-3 py-2 font-semibold rounded-md bg-emerald-700 hover:bg-emerald-800 text-white transition-colors"
            >
              Quick-Clean
            </button>
          </div>

          {/* Desktop Tray & Windows 11 Autostart Quick Status */}
          <div className="p-3 border border-slate-200 dark:border-slate-800 rounded-md text-xs space-y-1.5">
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2 font-medium text-slate-900 dark:text-slate-100">
                <Monitor className="w-3.5 h-3.5 text-cyan-600 dark:text-cyan-400 shrink-0" />
                <span>{isDe ? 'Desktop & Win11-Tray' : 'Desktop & Win11 Tray'}</span>
              </div>
              <span className="font-mono text-[11px] text-slate-500 dark:text-slate-400">
                {desktopStatus.isDesktop
                  ? desktopStatus.isMsixPackaged
                    ? 'MSIX'
                    : 'Win32'
                  : isDe
                    ? 'Web'
                    : 'Web'}
              </span>
            </div>
            <div className="flex items-center justify-between text-[11px] font-mono tabular-nums text-slate-500 dark:text-slate-400">
              <span>
                Autostart:{' '}
                <strong className="text-slate-800 dark:text-slate-200">
                  {desktopStatus.autostartEnabled ? (isDe ? 'AN' : 'ON') : isDe ? 'AUS' : 'OFF'}
                </strong>
              </span>
              <span>
                Close→Tray:{' '}
                <strong className="text-slate-800 dark:text-slate-200">
                  {desktopStatus.minimizeToTrayOnClose ? (isDe ? 'AN' : 'ON') : isDe ? 'AUS' : 'OFF'}
                </strong>
              </span>
            </div>
          </div>

          {/* Top 3 Offenders */}
          <div className="space-y-2.5">
            <h3 className="text-xs font-semibold text-slate-700 dark:text-slate-300">
              {isDe ? 'Top-3 Bloat- & Fehler-Verursacher' : 'Top 3 Bloat & Error Offenders'}
            </h3>
            {originFindings.length === 0 ? (
              <p className="text-xs text-slate-500 dark:text-slate-400 py-2">
                {isDe ? 'Keine offenen Probleme auf dieser Seite.' : 'No open issues on this origin.'}
              </p>
            ) : (
              <div className="space-y-2">
                {originFindings.map((f) => (
                  <div
                    key={f.id}
                    className="p-3 border border-slate-200 dark:border-slate-800 rounded-md space-y-2 text-xs"
                  >
                    <div className="font-mono text-[11px] text-slate-900 dark:text-slate-100 truncate">
                      {f.resourceUrl}
                    </div>
                    <div className="flex items-center justify-between text-[11px] text-slate-500 font-mono tabular-nums">
                      <span>
                        Impact {f.impactScore} · {f.metrics.loafBlockingMs} ms
                      </span>
                      {f.recommendedAction && (
                        <button
                          type="button"
                          onClick={() => onDryRunFinding(f)}
                          className="inline-flex items-center gap-1 px-2 py-1 rounded bg-cyan-700 hover:bg-cyan-800 text-white font-sans font-semibold"
                        >
                          <Zap className="w-3 h-3" />
                          <span>Safe-Fix</span>
                        </button>
                      )}
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>

        {/* Emergency Panic Footer */}
        <div className="pt-4 border-t border-slate-200 dark:border-slate-800 space-y-2">
          {state.lastPanicLatencyMs !== null && (
            <div className="text-[11px] font-mono tabular-nums text-slate-500 dark:text-slate-400 text-center">
              {isDe ? 'Letzte Panic-Reaktion' : 'Last Panic Latency'}: {state.lastPanicLatencyMs} ms
            </div>
          )}
          <button
            type="button"
            onClick={onTriggerPanic}
            className={`w-full py-2.5 px-4 text-xs font-semibold rounded-md text-white transition-colors ${
              state.panicModeActive
                ? 'bg-emerald-700 hover:bg-emerald-800'
                : 'bg-rose-600 hover:bg-rose-700'
            }`}
          >
            {state.panicModeActive ? t.actions.panicResume : t.actions.panic} (Alt+Shift+R)
          </button>
        </div>
      </aside>
    </div>
  );
};
