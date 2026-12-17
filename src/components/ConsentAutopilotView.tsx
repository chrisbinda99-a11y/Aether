import React, { useMemo, useState } from 'react';
import {
  Activity,
  Check,
  CheckCircle2,
  Copy,
  Download,
  FileText,
  Flame,
  Lock,
  Play,
  RefreshCw,
  Shield,
  ShieldAlert,
  ShieldCheck,
  Trash2,
} from 'lucide-react';
import { detectBrowserRuntimeMode } from '../core/browserCompat';
import {
  createInitialConsentAutopilotState,
  deriveActiveMeasuresForRecord,
  generateArticle21Dossier,
  SUPPORTED_CMP_VENDORS,
} from '../core/consentAutopilot';
import type {
  ActiveDomainMeasure,
  AppState,
  ConsentAutopilotRecord,
  StallDiagnosticReason,
} from '../core/schemas';

interface ConsentAutopilotViewProps {
  state: AppState;
  liveTickEnabled: boolean;
  runningCycle: boolean;
  onToggleAutopilot: () => void;
  onToggleGpc: () => void;
  onToggleAdpc: () => void;
  onToggleThirdPartyRefererOnly: () => void;
  onToggleLiveTick: () => void;
  onRunAutopilotCycle: () => void;
  onSimulateTabClosePurge: (origin: string) => void;
  onToggleWhitelistOrigin: (origin: string) => void;
}

export const ConsentAutopilotView: React.FC<ConsentAutopilotViewProps> = ({
  state,
  liveTickEnabled,
  runningCycle,
  onToggleAutopilot,
  onToggleGpc,
  onToggleAdpc,
  onToggleThirdPartyRefererOnly,
  onToggleLiveTick,
  onRunAutopilotCycle,
  onSimulateTabClosePurge,
  onToggleWhitelistOrigin,
}) => {
  const isDe = state.locale === 'de';
  const autopilot = state.consentAutopilot ?? createInitialConsentAutopilotState();
  const records = autopilot.records;
  const hostRuntimeMode = useMemo(() => detectBrowserRuntimeMode(), []);

  const [selectedRecordOrigin, setSelectedRecordOrigin] = useState<string>(
    () =>
      records.find((r) => r.cfi.score < 85)?.origin ??
      records.find((r) => r.action !== 'NO_OP')?.origin ??
      records[0]?.origin ??
      'regio-news.example.de'
  );
  const [copiedDossier, setCopiedDossier] = useState(false);

  const selectedRecord: ConsentAutopilotRecord | null = useMemo(() => {
    if (records.length === 0) return null;
    return (
      records.find((r) => r.origin === selectedRecordOrigin) ??
      records.find((r) => r.cfi.score < 85) ??
      records[0]
    );
  }, [records, selectedRecordOrigin]);

  const dossierText = useMemo(() => {
    if (!selectedRecord) return '';
    return generateArticle21Dossier(selectedRecord, state.locale);
  }, [selectedRecord, state.locale]);

  const avgCfi = useMemo(() => {
    if (records.length === 0) return 100;
    return Math.round(records.reduce((s, r) => s + r.cfi.score, 0) / records.length);
  }, [records]);

  const stats = useMemo(() => {
    return {
      autoRejected: records.filter((r) => r.action === 'AUTO_REJECT').length,
      healedOrEphemeral: records.filter(
        (r) =>
          r.action === 'AUTO_HEAL_SCOPED_UNBLOCK' ||
          r.action === 'AUTO_ARM_EPHEMERAL' ||
          r.action === 'AUTO_PURGE_EXECUTED'
      ).length,
      ephemeralPurged: records.filter((r) => r.ephemeralPurged).length,
      resolvedLocks: records.reduce((s, r) => s + (r.resolvedLocksCount ?? 0), 0),
      safeProtected: records.filter((r) => r.pageState === 'SAFE_DOMAIN').length,
    };
  }, [records]);

  const handleDownloadDossier = () => {
    if (!selectedRecord || !dossierText) return;
    const blob = new Blob([dossierText], { type: 'text/markdown;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `aether-art21-dossier-${selectedRecord.origin}.md`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const handleCopyDossier = async () => {
    if (!dossierText) return;
    try {
      await navigator.clipboard.writeText(dossierText);
      setCopiedDossier(true);
      setTimeout(() => setCopiedDossier(false), 1800);
    } catch {
      // Clipboard blocked in headless/non-focused context
    }
  };

  const stallBadgeLabel = (reason?: StallDiagnosticReason) => {
    switch (reason) {
      case 'blocker_collision':
        return isDe ? 'Diagnose: Blocker-Kollision' : 'Diagnosis: Blocker Collision';
      case 'missing_element_timeout':
        return isDe ? 'Diagnose: Element-Timeout' : 'Diagnosis: Element Timeout';
      case 'anti_breakage_fallback':
        return 'Safe-Fallback (1×/10m)';
      default:
        return null;
    }
  };

  const badgeForMeasure = (measure: ActiveDomainMeasure) => {
    switch (measure) {
      case 'NO_OP':
        return 'bg-emerald-50 text-emerald-700 border-emerald-300 dark:bg-emerald-950/50 dark:text-emerald-300 dark:border-emerald-800';
      case 'CMP_HEAL':
      case 'OVERLAY_UNBLOCK':
      case 'SCROLL_UNLOCK':
      case 'STALL_RECOVERY':
        return 'bg-cyan-50 text-cyan-700 border-cyan-300 dark:bg-cyan-950/50 dark:text-cyan-300 dark:border-cyan-800';
      case 'PURGE_SCHEDULED':
        return 'bg-amber-50 text-amber-800 border-amber-300 dark:bg-amber-950/50 dark:text-amber-300 dark:border-amber-800';
      default:
        return 'bg-slate-100 text-slate-700 border-slate-300 dark:bg-slate-800 dark:text-slate-300 dark:border-slate-700';
    }
  };

  const badgeForAction = (action: ConsentAutopilotRecord['action']) => {
    switch (action) {
      case 'AUTO_REJECT':
        return 'bg-emerald-100 text-emerald-800 dark:bg-emerald-950/60 dark:text-emerald-300 border-emerald-300 dark:border-emerald-800';
      case 'AUTO_HEAL_SCOPED_UNBLOCK':
        return 'bg-cyan-100 text-cyan-800 dark:bg-cyan-950/60 dark:text-cyan-300 border-cyan-300 dark:border-cyan-800';
      case 'AUTO_ARM_EPHEMERAL':
      case 'AUTO_PURGE_EXECUTED':
        return 'bg-amber-100 text-amber-800 dark:bg-amber-950/60 dark:text-amber-300 border-amber-300 dark:border-amber-800';
      case 'ORACLE_ROLLBACK':
        return 'bg-rose-100 text-rose-800 dark:bg-rose-950/60 dark:text-rose-300 border-rose-300 dark:border-rose-800';
      case 'NO_OP':
        return 'bg-slate-100 text-slate-800 dark:bg-slate-800 dark:text-slate-200 border-slate-300 dark:border-slate-700';
      default:
        return 'bg-slate-100 text-slate-700 dark:bg-slate-800 dark:text-slate-300 border-slate-300 dark:border-slate-700';
    }
  };

  return (
    <div className="space-y-6">
      {/* Header + Master Autopilot Switch */}
      <div className="flex flex-wrap items-start justify-between gap-4 pb-4 border-b border-slate-200 dark:border-slate-800">
        <div className="max-w-3xl">
          <div className="flex items-center gap-2.5">
            <ShieldCheck className="w-5 h-5 text-cyan-600 dark:text-cyan-400 shrink-0" />
            <h1 className="text-xl font-bold tracking-tight text-slate-900 dark:text-slate-100">
              {isDe
                ? 'DSGVO & Consent-Autopilot (MAPE-K Closed Loop)'
                : 'GDPR & Consent Autopilot (MAPE-K Closed Loop)'}
            </h1>
          </div>
          <p className="text-xs text-slate-500 dark:text-slate-400 mt-1">
            {isDe
              ? '100 % legales Datenschutz-Automatisierungssystem nach Art. 21 Abs. 5 DSGVO (GPC/ADPC), Art. 7 Abs. 3, TDDDG § 25 & EDPB 03/2022 / 08/2024. Keine Paywall-Umgehung: Proaktive 1P-Referer-Hygiene, Scoped CMP-Auto-Heal (max. 1× Reload / 10 Min.) und Ephemeral Auto-Purge beim Tab-Schließen.'
              : '100% legal privacy automation per GDPR Art. 21(5) (GPC/ADPC), Art. 7(3), TDDDG § 25 & EDPB 03/2022 / 08/2024. Zero paywall bypass: proactive 1P Referer hygiene, Scoped CMP Auto-Heal (max 1x reload / 10 min), and Ephemeral Auto-Purge on tab close.'}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5 shrink-0">
          <button
            type="button"
            onClick={onToggleAutopilot}
            aria-pressed={autopilot.autopilotEnabled}
            className={`inline-flex items-center gap-2 px-3.5 py-2 text-xs font-semibold rounded-md border transition-colors ${
              autopilot.autopilotEnabled
                ? 'bg-emerald-700 hover:bg-emerald-800 border-emerald-700 text-white'
                : 'bg-slate-100 dark:bg-slate-800 border-slate-300 dark:border-slate-700 text-slate-700 dark:text-slate-300'
            }`}
          >
            <Shield className="w-3.5 h-3.5" />
            <span>
              {isDe
                ? `Wissenschaftlicher DSGVO-Autopilot (MAPE-K): ${autopilot.autopilotEnabled ? 'AN' : 'AUS'}`
                : `Scientific GDPR Autopilot (MAPE-K): ${autopilot.autopilotEnabled ? 'ON' : 'OFF'}`}
            </span>
          </button>

          <button
            type="button"
            onClick={onToggleLiveTick}
            aria-pressed={liveTickEnabled}
            className={`inline-flex items-center gap-1.5 px-3 py-2 text-xs font-semibold rounded-md border transition-colors ${
              liveTickEnabled
                ? 'bg-cyan-700 border-cyan-700 text-white'
                : 'border-slate-300 dark:border-slate-700 text-slate-700 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800'
            }`}
          >
            <Activity className={`w-3.5 h-3.5 ${liveTickEnabled ? 'animate-pulse' : ''}`} />
            <span>{isDe ? `Live-Takt: ${liveTickEnabled ? 'AN' : 'AUS'}` : `Live Tick: ${liveTickEnabled ? 'ON' : 'OFF'}`}</span>
          </button>

          <button
            type="button"
            onClick={onRunAutopilotCycle}
            disabled={runningCycle || !autopilot.autopilotEnabled}
            className="inline-flex items-center gap-2 px-4 py-2 text-xs font-semibold rounded-md bg-cyan-700 hover:bg-cyan-800 text-white transition-colors disabled:opacity-50"
          >
            {runningCycle ? (
              <RefreshCw className="w-3.5 h-3.5 animate-spin" />
            ) : (
              <Play className="w-3.5 h-3.5" />
            )}
            <span>{isDe ? 'Autopilot-Zyklus starten' : 'Run Autopilot Cycle'}</span>
          </button>
        </div>
      </div>

      {/* KPI Summary & Legal Signal Toggles */}
      <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4">
        <div className="p-4 bg-white dark:bg-[#0D121C] border border-slate-200 dark:border-slate-800 rounded-lg">
          <div className="text-xs text-slate-500 dark:text-slate-400">
            {isDe ? 'Mittlerer Consent-Fairness-Index (CFI)' : 'Mean Consent Fairness Index (CFI)'}
          </div>
          <div className="mt-1 flex items-baseline gap-2">
            <span className="text-2xl font-bold font-mono tabular-nums text-slate-900 dark:text-slate-100">
              {avgCfi}
            </span>
            <span className="text-xs font-mono text-slate-400">/ 100</span>
          </div>
          <div className="mt-2 text-[11px] text-slate-500 dark:text-slate-400">
            EDPB 03/2022 & 08/2024 · Δk, N_pre, Nudging
          </div>
        </div>

        <div className="p-4 bg-white dark:bg-[#0D121C] border border-slate-200 dark:border-slate-800 rounded-lg">
          <div className="text-xs text-slate-500 dark:text-slate-400">
            {isDe ? 'Auto-Reject & Scroll-Repair' : 'Auto-Reject & Scroll-Repair'}
          </div>
          <div className="mt-1 text-2xl font-bold font-mono tabular-nums text-emerald-700 dark:text-emerald-400">
            {stats.autoRejected}
          </div>
          <div className="mt-2 text-[11px] text-slate-500 dark:text-slate-400">
            {isDe ? 'Negative-Guard: 0× Akzeptieren/Abo geklickt' : 'Negative-Guard: 0x Accept/Subscribe clicks'}
          </div>
        </div>

        <div className="p-4 bg-white dark:bg-[#0D121C] border border-slate-200 dark:border-slate-800 rounded-lg">
          <div className="text-xs text-slate-500 dark:text-slate-400">
            {isDe ? 'Auto-Heal & Ephemeral Auto-Purge' : 'Auto-Heal & Ephemeral Auto-Purge'}
          </div>
          <div className="mt-1 text-2xl font-bold font-mono tabular-nums text-cyan-700 dark:text-cyan-400">
            {stats.healedOrEphemeral}
          </div>
          <div className="mt-2 text-[11px] text-slate-500 dark:text-slate-400">
            {isDe
              ? `${stats.resolvedLocks} Sperren gelöst · ${stats.ephemeralPurged} Tab-Close-Purge(s) · 1×/10m`
              : `${stats.resolvedLocks} locks resolved · ${stats.ephemeralPurged} tab-close purge(s) · 1x/10m`}
          </div>
        </div>

        <div className="p-4 bg-white dark:bg-[#0D121C] border border-slate-200 dark:border-slate-800 rounded-lg">
          <div className="text-xs text-slate-500 dark:text-slate-400">
            {isDe ? 'Safe-Domain & K1-Anker-Schutz' : 'Safe-Domain & K1 Anchor Protection'}
          </div>
          <div className="mt-1 text-2xl font-bold font-mono tabular-nums text-slate-900 dark:text-slate-100">
            {stats.safeProtected}
          </div>
          <div className="mt-2 text-[11px] text-slate-500 dark:text-slate-400">
            {isDe ? '100 % unangetastet (NO_OP)' : '100% untouched (NO_OP)'}
          </div>
        </div>
      </div>

      {/* Phase 1 Legal Signals & Anti-Breakage DNR Controls */}
      <section className="p-5 bg-white dark:bg-[#0D121C] border border-slate-200 dark:border-slate-800 rounded-lg space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h2 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
            {isDe
              ? 'Phase 1 (Monitor) — Standardisierte DSGVO Art. 21(5) Signale & 1P-Referer-Hygiene'
              : 'Phase 1 (Monitor) — Standardized GDPR Art. 21(5) Signals & 1P Referer Hygiene'}
          </h2>
          <span className="text-[11px] font-mono text-slate-500 dark:text-slate-400">
            Runtime: {hostRuntimeMode} · Ruleset: aether_privacy_signals.json
          </span>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-3 gap-3 text-xs">
          <label className="flex items-start justify-between gap-3 p-3.5 rounded-md border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-[#111827] cursor-pointer">
            <div>
              <div className="font-semibold text-slate-900 dark:text-slate-100">
                Sec-GPC: 1 & navigator.globalPrivacyControl
              </div>
              <div className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5">
                {isDe
                  ? 'Automatisiertes Widerspruchssignal nach Art. 21 Abs. 5 DSGVO (MAIN-World + DNR).'
                  : 'Automated objection signal under GDPR Art. 21(5) (MAIN-world + DNR).'}
              </div>
            </div>
            <input
              type="checkbox"
              checked={autopilot.gpcEnabled}
              onChange={onToggleGpc}
              className="mt-1 accent-cyan-600 shrink-0"
            />
          </label>

          <label className="flex items-start justify-between gap-3 p-3.5 rounded-md border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-[#111827] cursor-pointer">
            <div>
              <div className="font-semibold text-slate-900 dark:text-slate-100">
                ADPC (withdraw=*, object=*) — Optional
              </div>
              <div className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5">
                {isDe
                  ? 'Experimenteller Forschungs-Header (Spezifikation in Weiterentwicklung; optional für MV3-Export).'
                  : 'Experimental research header (evolving specification; optional in MV3 export).'}
              </div>
            </div>
            <input
              type="checkbox"
              checked={autopilot.adpcEnabled}
              onChange={onToggleAdpc}
              className="mt-1 accent-cyan-600 shrink-0"
            />
          </label>

          <label className="flex items-start justify-between gap-3 p-3.5 rounded-md border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-[#111827] cursor-pointer">
            <div>
              <div className="font-semibold text-slate-900 dark:text-slate-100">
                {isDe ? '1P-Referer erhalten (nur thirdParty strippen)' : 'Preserve 1P Referer (strip thirdParty only)'}
              </div>
              <div className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5">
                {isDe
                  ? 'Verhindert weiße/blockierte Verlagsseiten & Login-Fehler (domainType: "thirdParty").'
                  : 'Prevents blank/blocked publisher pages & login breaks (domainType: "thirdParty").'}
              </div>
            </div>
            <input
              type="checkbox"
              checked={autopilot.thirdPartyRefererStripOnly}
              onChange={onToggleThirdPartyRefererOnly}
              className="mt-1 accent-cyan-600 shrink-0"
            />
          </label>
        </div>
      </section>

      {/* Live MAPE-K Scenario Results */}
      <section className="p-5 bg-white dark:bg-[#0D121C] border border-slate-200 dark:border-slate-800 rounded-lg space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
              {isDe
                ? 'Live MAPE-K Regelkreis-Protokoll & Szenario-Monitor'
                : 'Live MAPE-K Closed-Loop Protocol & Scenario Monitor'}
            </h2>
            <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
              {isDe
                ? 'Jeder Durchlauf berechnet den CFI, prüft Safe-Domains & Negative-Guard und versiegelt die Entscheidung im SHA-256-Ledger.'
                : 'Each pass computes CFI, enforces Safe-Domains & Negative-Guard, and seals the decision in the SHA-256 ledger.'}
            </p>
          </div>
          {autopilot.lastCycleAt && (
            <span className="text-[11px] font-mono text-slate-500 dark:text-slate-400">
              {isDe ? 'Letzter Zyklus' : 'Last Cycle'}:{' '}
              {new Date(autopilot.lastCycleAt).toLocaleTimeString()}
            </span>
          )}
        </div>

        <div className="space-y-3">
          {records.map((rec) => {
            const isSelected = selectedRecord?.origin === rec.origin;
            const isWhitelisted = state.ledgerState.whitelists.includes(rec.origin);
            const isArmed = Boolean(autopilot.ephemeralOrigins[rec.origin]);
            const activeMeasures =
              rec.activeMeasures ??
              deriveActiveMeasuresForRecord({
                pageState: rec.pageState,
                action: rec.action,
                scrollRepaired: rec.scrollRepaired,
                overlayUnblocked: rec.overlayUnblocked,
                stallRecovered: rec.dynamicSectionRecovered,
                thirdPartyRefererStripOnly: autopilot.thirdPartyRefererStripOnly,
                ephemeralArmed: isArmed,
              });
            const diagLabel = stallBadgeLabel(rec.stallDiagnosis);
            const recRuntime = rec.runtimeMode ?? hostRuntimeMode;
            return (
              <div
                key={rec.id}
                className={`p-4 rounded-lg border transition-colors ${
                  isSelected
                    ? 'border-cyan-500 bg-cyan-50/40 dark:bg-cyan-950/20'
                    : 'border-slate-200 dark:border-slate-800 bg-slate-50/60 dark:bg-[#111827]'
                }`}
              >
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div className="min-w-0 space-y-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="font-mono text-xs font-bold text-slate-900 dark:text-slate-100">
                        {rec.origin}
                      </span>
                      <span
                        className={`px-2 py-0.5 text-[11px] font-mono font-semibold rounded border ${badgeForAction(
                          rec.action
                        )}`}
                      >
                        {rec.action}
                      </span>
                      <span className="px-2 py-0.5 text-[11px] font-mono rounded border border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300">
                        {rec.pageState}
                      </span>
                      <span className="px-2 py-0.5 text-[11px] font-mono rounded bg-slate-200/70 dark:bg-slate-800 text-slate-700 dark:text-slate-300">
                        CMP: {rec.cmpVendor}
                      </span>
                      <span className="px-2 py-0.5 text-[11px] font-mono rounded border border-slate-200 dark:border-slate-700 text-slate-500 dark:text-slate-400">
                        {recRuntime}
                      </span>
                      {diagLabel && (
                        <span className="px-2 py-0.5 text-[11px] font-mono font-semibold rounded border border-amber-300 dark:border-amber-800 bg-amber-50 dark:bg-amber-950/40 text-amber-800 dark:text-amber-300">
                          {diagLabel}
                        </span>
                      )}
                    </div>
                    <div className="text-xs font-medium text-slate-700 dark:text-slate-300">
                      {isDe ? rec.scenarioLabelDe : rec.scenarioLabelEn}
                    </div>
                    <div className="flex flex-wrap items-center gap-1.5 pt-0.5">
                      {activeMeasures.map((measure) => (
                        <span
                          key={measure}
                          className={`px-1.5 py-0.5 text-[10px] font-mono font-semibold rounded border ${badgeForMeasure(
                            measure
                          )}`}
                        >
                          {measure}
                        </span>
                      ))}
                    </div>
                  </div>

                  {/* CFI Gauge */}
                  <div className="flex items-center gap-3 shrink-0">
                    <div className="text-right">
                      <div className="text-[11px] text-slate-500 dark:text-slate-400">CFI-Score</div>
                      <div
                        className={`text-lg font-bold font-mono tabular-nums ${
                          rec.cfi.score >= 85
                            ? 'text-emerald-600 dark:text-emerald-400'
                            : rec.cfi.score >= 55
                              ? 'text-amber-600 dark:text-amber-400'
                              : 'text-rose-600 dark:text-rose-400'
                        }`}
                      >
                        {rec.cfi.score}/100 ({rec.cfi.grade})
                      </div>
                    </div>
                  </div>
                </div>

                {/* Telemetry & Invariant Badges */}
                <div className="mt-3 flex flex-wrap items-center gap-3 text-[11px] font-mono text-slate-600 dark:text-slate-400">
                  <span>Δk={rec.clickAsymmetryDeltaK}</span>
                  <span>N_pre={rec.preConsentThirdPartyCount}</span>
                  {rec.selectedButtonLabel && (
                    <span className="text-emerald-700 dark:text-emerald-400">
                      ✓ Klick: „{rec.selectedButtonLabel}“
                    </span>
                  )}
                  {rec.negativeGuardBlockedCount > 0 && (
                    <span className="text-cyan-700 dark:text-cyan-400">
                      Negative-Guard: {rec.negativeGuardBlockedCount} blockiert
                    </span>
                  )}
                  {rec.scrollRepaired && (
                    <span className="text-emerald-700 dark:text-emerald-400">
                      Scroll-Repair ✓
                    </span>
                  )}
                  {rec.overlayUnblocked && (
                    <span className="text-cyan-700 dark:text-cyan-400">
                      Overlay-Unblock ✓
                    </span>
                  )}
                  {(rec.resolvedLocksCount ?? 0) > 0 && (
                    <span className="text-emerald-700 dark:text-emerald-400">
                      {isDe
                        ? `Sperren gelöst: ${rec.resolvedLocksCount}`
                        : `Locks resolved: ${rec.resolvedLocksCount}`}
                    </span>
                  )}
                  {rec.dynamicSectionRecovered && (
                    <span className="text-cyan-700 dark:text-cyan-400">
                      {isDe ? 'Dynamische Rubrik entsperrt ✓' : 'Dynamic section recovered ✓'}
                    </span>
                  )}
                  {(rec.safeFallbackActive || rec.reloadLimitReached) && (
                    <span className="text-amber-700 dark:text-amber-300 font-semibold">
                      Safe-Fallback (1×/10m Limit)
                    </span>
                  )}
                  {rec.sameSiteRefererPreserved && (
                    <span className="text-emerald-700 dark:text-emerald-400">
                      {isDe ? 'Same-Site 1P-Referer ✓' : 'Same-Site 1P Referer ✓'}
                    </span>
                  )}
                  {rec.contentLoopActive && (
                    <span className="text-slate-500 dark:text-slate-400">
                      Loop: {isDe ? 'Aktiv' : 'Active'}
                      {rec.lastTickAt ? ` · ${new Date(rec.lastTickAt).toLocaleTimeString()}` : ''}
                    </span>
                  )}
                  {isArmed && (
                    <span className="inline-flex items-center gap-1 text-amber-700 dark:text-amber-300 font-semibold">
                      <Flame className="w-3 h-3" />
                      {isDe
                        ? 'Pay-or-Okay erkannt • Auto-Purge beim Schließen aktiv'
                        : 'Pay-or-Okay detected • Auto-Purge on close active'}
                    </span>
                  )}
                  {rec.ephemeralPurged && (
                    <span className="inline-flex items-center gap-1 text-emerald-700 dark:text-emerald-400 font-semibold">
                      <CheckCircle2 className="w-3 h-3" />
                      {isDe ? 'Tab-Close Auto-Purge versiegelt' : 'Tab-Close Auto-Purge sealed'}
                    </span>
                  )}
                  {rec.sha256Hash !== 'passive-no-mutation' && (
                    <span className="inline-flex items-center gap-1 text-slate-500">
                      <Lock className="w-3 h-3" />
                      SHA-256: {rec.sha256Hash.slice(0, 12)}…
                    </span>
                  )}
                </div>

                <p className="mt-2 text-xs text-slate-600 dark:text-slate-300">
                  {isDe ? rec.notesDe : rec.notesEn}
                </p>

                <div className="mt-3 flex flex-wrap items-center gap-2">
                  <button
                    type="button"
                    onClick={() => setSelectedRecordOrigin(rec.origin)}
                    className={`inline-flex items-center gap-1.5 px-2.5 py-1 text-[11px] font-semibold rounded border transition-colors ${
                      isSelected
                        ? 'bg-cyan-700 border-cyan-700 text-white'
                        : 'border-slate-300 dark:border-slate-700 text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800'
                    }`}
                  >
                    <FileText className="w-3 h-3" />
                    <span>{isDe ? 'Art.-21-Dossier wählen' : 'Select Art. 21 Dossier'}</span>
                  </button>

                  <button
                    type="button"
                    onClick={() => onToggleWhitelistOrigin(rec.origin)}
                    className={`inline-flex items-center gap-1.5 px-2.5 py-1 text-[11px] font-semibold rounded border transition-colors ${
                      isWhitelisted
                        ? 'bg-emerald-700 border-emerald-700 text-white'
                        : 'border-slate-300 dark:border-slate-700 text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800'
                    }`}
                  >
                    <Shield className="w-3 h-3" />
                    <span>
                      {isWhitelisted
                        ? isDe
                          ? 'Safe-Domain aktiv'
                          : 'Safe-Domain Active'
                        : isDe
                          ? 'Als Safe-Domain schützen'
                          : 'Protect as Safe-Domain'}
                    </span>
                  </button>

                  {isArmed && (
                    <button
                      type="button"
                      onClick={() => onSimulateTabClosePurge(rec.origin)}
                      className="inline-flex items-center gap-1.5 px-2.5 py-1 text-[11px] font-semibold rounded bg-amber-600 hover:bg-amber-700 text-white"
                    >
                      <Trash2 className="w-3 h-3" />
                      <span>
                        {isDe ? 'Tab-Close Auto-Purge ausführen' : 'Run Tab-Close Auto-Purge'}
                      </span>
                    </button>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      </section>

      {/* Zero-PII Art. 21 Objection & Proof Export + Formula Reference */}
      <div className="grid grid-cols-1 xl:grid-cols-2 gap-6">
        <section className="p-5 bg-white dark:bg-[#0D121C] border border-slate-200 dark:border-slate-800 rounded-lg space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h2 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                {isDe
                  ? 'Zero-PII Art.-21-Widerspruchs- & Nachweis-Export'
                  : 'Zero-PII Art. 21 Objection & Evidence Export'}
              </h2>
              <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                {isDe
                  ? 'Technischer Messbefund + Muster-Widerspruch nach Art. 21 Abs. 1 & 2 DSGVO (nur neutrale Platzhalter [Ihr Name], 0 persönliche Daten).'
                  : 'Technical audit finding + GDPR Art. 21(1) & (2) objection template (neutral [Your Name] placeholders only, 0 PII).'}
              </p>
            </div>
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => void handleCopyDossier()}
                disabled={!dossierText}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold rounded border border-slate-300 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-800 disabled:opacity-50"
              >
                {copiedDossier ? (
                  <Check className="w-3.5 h-3.5 text-emerald-500" />
                ) : (
                  <Copy className="w-3.5 h-3.5" />
                )}
                <span>{copiedDossier ? (isDe ? 'Kopiert' : 'Copied') : isDe ? 'Kopieren' : 'Copy'}</span>
              </button>
              <button
                type="button"
                onClick={handleDownloadDossier}
                disabled={!dossierText}
                className="inline-flex items-center gap-1.5 px-3.5 py-1.5 text-xs font-semibold rounded bg-cyan-700 hover:bg-cyan-800 text-white disabled:opacity-50"
              >
                <Download className="w-3.5 h-3.5" />
                <span>{isDe ? 'Art.-21-Dossier (.md)' : 'Art. 21 Dossier (.md)'}</span>
              </button>
            </div>
          </div>

          <pre className="p-3 rounded-md bg-slate-50 dark:bg-[#07090E] border border-slate-200 dark:border-slate-800 text-[11px] font-mono text-slate-800 dark:text-slate-200 leading-relaxed max-h-72 overflow-y-auto whitespace-pre-wrap">
            {dossierText ||
              (isDe
                ? 'Starten Sie einen Autopilot-Zyklus, um ein Domain-Dossier zu erzeugen.'
                : 'Run an autopilot cycle to generate a domain dossier.')}
          </pre>
        </section>

        <section className="p-5 bg-white dark:bg-[#0D121C] border border-slate-200 dark:border-slate-800 rounded-lg space-y-4">
          <h2 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
            {isDe
              ? 'Offene CFI-Formel & Unterstützte CMP-Systeme (DACH & Global)'
              : 'Open CFI Formula & Supported CMP Vendors (DACH & Global)'}
          </h2>

          <div className="p-3 rounded-md bg-slate-50 dark:bg-[#07090E] border border-slate-200 dark:border-slate-800 font-mono text-[11px] text-slate-800 dark:text-cyan-300 overflow-x-auto">
            CFI = clamp[0,100](100 − 15·max(0, Δk) − 25·1_noFirstLayerReject − 20·min(2, N_pre) − 10·1_visualNudging − 15·1_payOrOkay)
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 text-xs">
            {SUPPORTED_CMP_VENDORS.map((vendor) => (
              <div
                key={vendor.id}
                className="px-3 py-2 rounded border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-[#111827]"
              >
                <div className="font-semibold text-slate-900 dark:text-slate-100">
                  {vendor.name}
                </div>
                <div className="font-mono text-[10px] text-slate-500 dark:text-slate-400 truncate">
                  {vendor.signals.join(' · ')}
                </div>
              </div>
            ))}
          </div>

          <div className="p-3 rounded-md border border-amber-300 dark:border-amber-800 bg-amber-50 dark:bg-amber-950/30 text-[11px] text-amber-900 dark:text-amber-200 flex items-start gap-2">
            <ShieldAlert className="w-4 h-4 shrink-0 mt-0.5" />
            <span>
              {isDe
                ? 'Hinweis: AETHER ist ein technisches Datenschutz-Werkzeug und keine Rechtsberatung. Es implementiert ausschließlich legale Selbstbestimmungsrechte (DSGVO Art. 21 Abs. 5, Art. 7 Abs. 3, TDDDG § 25) ohne Paywall- oder Pur-Abo-Umgehung.'
                : 'Notice: AETHER is a technical privacy auditing & automation tool and does not constitute legal advice. It enforces exclusively lawful user rights (GDPR Art. 21(5), Art. 7(3), TDDDG § 25) without bypassing paywalls.'}
            </span>
          </div>
        </section>
      </div>
    </div>
  );
};
