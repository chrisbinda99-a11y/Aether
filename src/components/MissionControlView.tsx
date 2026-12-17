import React from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  Cpu,
  Leaf,
  Lock,
  ShieldCheck,
} from 'lucide-react';
import type { LiveTelemetrySnapshot } from '../core/auditEngine';
import { checkSafeDomainProtection } from '../core/safeDomains';
import type { AppState, AuditFinding } from '../core/schemas';
import { computeGlobalHealthIndex, summarizeEcoSavings } from '../core/swdm';

interface MissionControlViewProps {
  state: AppState;
  liveTelemetry: LiveTelemetrySnapshot | null;
  onNavigateAudit: (origin?: string) => void;
  onDryRunFinding: (finding: AuditFinding) => void;
  onCommitCanary: (txId: string) => void;
  onSimulateCanaryBreakage: (txId: string) => void;
  onToggleGreenHosting: () => void;
  onChangeReturnVisitorRatio: (ratio: number) => void;
  onSafeCleanK3K4: () => void;
}

export const MissionControlView: React.FC<MissionControlViewProps> = ({
  state,
  liveTelemetry,
  onNavigateAudit,
  onDryRunFinding,
  onCommitCanary,
  onSimulateCanaryBreakage,
  onToggleGreenHosting,
  onChangeReturnVisitorRatio,
  onSafeCleanK3K4,
}) => {
  const isDe = state.locale === 'de';
  const healthIndex = computeGlobalHealthIndex(state.tabs, state.findings);
  const eco = summarizeEcoSavings(state.findings, {
    greenHosting: state.greenHosting,
    returnVisitorRatio: state.returnVisitorRatio,
    dataCacheRatio: state.dataCacheRatio,
  });
  const activeSwdm = eco.savedSwdm.co2Grams > 0 ? eco.savedSwdm : eco.wastedSwdm;
  const totalSeg = Math.max(0.0001, activeSwdm.co2Grams);
  const segDcPct = Math.round((activeSwdm.segments.opDcGrams / totalSeg) * 100);
  const segNetPct = Math.round((activeSwdm.segments.opNetGrams / totalSeg) * 100);
  const segDevPct = Math.round((activeSwdm.segments.opDevGrams / totalSeg) * 100);
  const segEmbPct = Math.max(0, 100 - segDcPct - segNetPct - segDevPct);

  const baselineHealth = Math.max(24, healthIndex - Math.min(28, state.transactions.length * 4));
  const sparkPoints = [
    Math.max(18, baselineHealth - 4),
    baselineHealth,
    Math.min(100, Math.round((baselineHealth + healthIndex) / 2)),
    Math.min(100, Math.max(baselineHealth, healthIndex - 2)),
    healthIndex,
  ];
  const sparkPolyline = sparkPoints
    .map((val, idx) => {
      const x = 12 + idx * 69;
      const y = Math.round(52 - ((val - 15) / 85) * 40);
      return `${x},${Math.max(6, Math.min(54, y))}`;
    })
    .join(' ');
  const totalMemoryMb = state.tabs.reduce((sum, t) => sum + t.memoryMb, 0);
  const openRedundant = state.findings.filter(
    (f) => f.status === 'open' && f.classification === 'redundant_or_broken'
  );
  const activeTab = state.tabs.find((t) => t.tabId === state.selectedTabId) ?? state.tabs[0];

  const statusText = state.panicModeActive
    ? isDe
      ? '■ Panic-Modus aktiv (Regeln pausiert)'
      : '■ Panic Mode Active (Rules Paused)'
    : state.activeCanaries.length > 0
      ? isDe
        ? `▲ ${state.activeCanaries.length} Canary-Test(s) unter Watchdog-Beobachtung`
        : `▲ ${state.activeCanaries.length} Canary Trial(s) under Watchdog Observation`
      : isDe
        ? '● Systemstatus Nominal'
        : '● System Status Nominal';

  return (
    <div className="space-y-6">
      {/* Operational Status Ribbon */}
      <div className="flex flex-wrap items-center justify-between gap-3 pb-4 border-b border-slate-200 dark:border-slate-800">
        <div>
          <h1 className="text-xl sm:text-2xl font-bold tracking-tight text-slate-900 dark:text-slate-100 text-balance">
            {isDe ? 'Wissenschaftliche Browser-Telemetrie & Hygiene' : 'Scientific Browser Telemetry & Hygiene'}
          </h1>
          <p className="text-xs text-slate-500 dark:text-slate-400 mt-1">
            <span
              className={`font-medium ${
                state.panicModeActive
                  ? 'text-rose-600 dark:text-rose-400'
                  : state.activeCanaries.length > 0
                    ? 'text-amber-600 dark:text-amber-400'
                    : 'text-emerald-700 dark:text-emerald-400'
              }`}
            >
              {statusText}
            </span>
            <span className="mx-2" aria-hidden="true">·</span>
            <span className="font-mono tabular-nums">
              {isDe ? 'Profil' : 'Profile'}: {state.scheduler.profile}
            </span>
            <span className="mx-2" aria-hidden="true">·</span>
            <span className="font-mono tabular-nums">
              {isDe ? 'Transaktionen' : 'Transactions'}: {state.transactions.length}
            </span>
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2 shrink-0">
          <button
            type="button"
            onClick={onSafeCleanK3K4}
            className="px-3.5 py-2 text-xs font-semibold rounded-md bg-emerald-700 hover:bg-emerald-800 text-white transition-colors whitespace-nowrap"
          >
            {isDe ? 'K3+K4 Safe-Clean' : 'K3+K4 Safe-Clean'}
          </button>

          <button
            type="button"
            onClick={() => onNavigateAudit()}
            className="px-3.5 py-2 text-xs font-semibold rounded-md border border-slate-200 dark:border-slate-700 bg-white dark:bg-[#111827] text-slate-800 dark:text-slate-100 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors whitespace-nowrap"
          >
            {isDe ? `Alle ${state.findings.filter((f) => f.status === 'open').length} offenen Funde prüfen` : `Inspect ${state.findings.filter((f) => f.status === 'open').length} Open Findings`}
          </button>
        </div>
      </div>

      {/* Primary KPI Grid (4 columns, clean 1px hairline borders, tabular numerals) */}
      <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4">
        <div className="p-5 bg-white dark:bg-[#0D121C] border border-slate-200 dark:border-slate-800 rounded-lg">
          <div className="flex items-center justify-between text-xs text-slate-500 dark:text-slate-400">
            <span>{isDe ? 'Browser-Health-Index' : 'Browser Health Index'}</span>
            <ShieldCheck className="w-4 h-4 text-cyan-600 dark:text-cyan-400" />
          </div>
          <div className="mt-2 flex items-baseline gap-1.5">
            <span className="text-3xl font-bold font-mono tabular-nums text-slate-900 dark:text-slate-100">
              {healthIndex}
            </span>
            <span className="text-xs font-mono text-slate-400">/ 100</span>
          </div>
          <p className="mt-2 text-xs text-slate-500 dark:text-slate-400 font-mono tabular-nums">
            {openRedundant.length} {isDe ? 'kritische Blocker offen' : 'critical blockers open'}
          </p>
        </div>

        <div className="p-5 bg-white dark:bg-[#0D121C] border border-slate-200 dark:border-slate-800 rounded-lg">
          <div className="flex items-center justify-between text-xs text-slate-500 dark:text-slate-400">
            <span>{isDe ? 'SWDM v4 Öko-Bilanz' : 'SWDM v4 Eco Balance'}</span>
            <Leaf className="w-4 h-4 text-emerald-600 dark:text-emerald-400" />
          </div>
          <div className="mt-2 flex items-baseline gap-1.5">
            <span className="text-3xl font-bold font-mono tabular-nums text-slate-900 dark:text-slate-100">
              {eco.savedSwdm.co2Grams > 0
                ? eco.savedSwdm.co2Grams.toFixed(2)
                : eco.wastedSwdm.co2Grams.toFixed(2)}
            </span>
            <span className="text-xs font-mono text-slate-400">gCO2e</span>
          </div>
          <p className="mt-2 text-xs text-slate-500 dark:text-slate-400 font-mono tabular-nums">
            {eco.savedSwdm.co2Grams > 0
              ? isDe
                ? `Eingespart: ${eco.savedSwdm.megabytes.toFixed(2)} MB · ${eco.savedSwdm.energyWh.toFixed(3)} Wh`
                : `Saved: ${eco.savedSwdm.megabytes.toFixed(2)} MB · ${eco.savedSwdm.energyWh.toFixed(3)} Wh`
              : isDe
                ? `Einsparpotenzial: ${eco.wastedSwdm.megabytes.toFixed(2)} MB`
                : `Potential saving: ${eco.wastedSwdm.megabytes.toFixed(2)} MB`}
          </p>
        </div>

        <div className="p-5 bg-white dark:bg-[#0D121C] border border-slate-200 dark:border-slate-800 rounded-lg">
          <div className="flex items-center justify-between text-xs text-slate-500 dark:text-slate-400">
            <span>{isDe ? 'Main-Thread LoAF-Last' : 'Main-Thread LoAF Load'}</span>
            <Cpu className="w-4 h-4 text-amber-600 dark:text-amber-400" />
          </div>
          <div className="mt-2 flex items-baseline gap-1.5">
            <span className="text-3xl font-bold font-mono tabular-nums text-slate-900 dark:text-slate-100">
              {activeTab?.loafBlockingMs ?? 0}
            </span>
            <span className="text-xs font-mono text-slate-400">ms</span>
          </div>
          <p className="mt-2 text-xs text-slate-500 dark:text-slate-400 font-mono tabular-nums">
            {activeTab?.origin} · INP {activeTab?.inpMs ?? 0} ms
          </p>
        </div>

        <div className="p-5 bg-white dark:bg-[#0D121C] border border-slate-200 dark:border-slate-800 rounded-lg">
          <div className="flex items-center justify-between text-xs text-slate-500 dark:text-slate-400">
            <span>{isDe ? 'Speicher & Aktive Regeln' : 'Memory & Active Rules'}</span>
            <Lock className="w-4 h-4 text-slate-500 dark:text-slate-400" />
          </div>
          <div className="mt-2 flex items-baseline gap-1.5">
            <span className="text-3xl font-bold font-mono tabular-nums text-slate-900 dark:text-slate-100">
              {totalMemoryMb}
            </span>
            <span className="text-xs font-mono text-slate-400">MB</span>
          </div>
          <p className="mt-2 text-xs text-slate-500 dark:text-slate-400 font-mono tabular-nums">
            {state.tabs.length} Tabs · {state.ledgerState.dynamicRules.filter((r) => r.enabled).length} {isDe ? 'DNR-Regeln' : 'DNR Rules'}
          </p>
        </div>
      </div>

      {/* SWDM v4 4-Segment Breakdown & Hygiene Index Trajectory */}
      <div className="grid grid-cols-1 xl:grid-cols-3 gap-6">
        <section className="xl:col-span-2 p-5 bg-white dark:bg-[#0D121C] border border-slate-200 dark:border-slate-800 rounded-lg space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <h2 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                {isDe ? 'SWDM v4 4-Segment-CO2e-Aufschlüsselung' : 'SWDM v4 4-Segment Carbon Breakdown'}
              </h2>
              <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5 font-mono tabular-nums">
                494 gCO2e/kWh · {isDe ? 'Wiederkehrer' : 'Return Visitors'}{' '}
                {Math.round(state.returnVisitorRatio * 100)}% · Cache{' '}
                {Math.round(state.dataCacheRatio * 100)}%
              </p>
            </div>
            <div className="flex flex-wrap items-center gap-3">
              <label className="inline-flex items-center gap-2 text-xs px-3 py-1.5 rounded-md border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-[#111827]">
                <span className="text-slate-600 dark:text-slate-300 whitespace-nowrap">
                  {isDe ? 'Wiederkehrer:' : 'Return Ratio:'}
                </span>
                <input
                  type="range"
                  min={0}
                  max={100}
                  step={5}
                  value={Math.round(state.returnVisitorRatio * 100)}
                  onChange={(e) => onChangeReturnVisitorRatio(Number(e.target.value) / 100)}
                  aria-label={isDe ? 'Wiederkehrer-Anteil in Prozent' : 'Return visitor ratio percentage'}
                  className="w-24 accent-cyan-600 cursor-pointer"
                />
                <span className="font-mono tabular-nums font-semibold text-slate-800 dark:text-slate-200 w-9 text-right">
                  {Math.round(state.returnVisitorRatio * 100)}%
                </span>
              </label>

              <label className="inline-flex items-center gap-2 text-xs cursor-pointer select-none px-3 py-1.5 rounded-md border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-[#111827]">
                <input
                  type="checkbox"
                  checked={state.greenHosting}
                  onChange={onToggleGreenHosting}
                  aria-label={isDe ? 'Green Hosting aktivieren' : 'Enable Green Hosting'}
                  className="rounded border-slate-300 text-emerald-600 focus:ring-emerald-500"
                />
                <span className="font-medium text-slate-800 dark:text-slate-200">
                  {isDe ? 'Green Hosting (0 g DC Ops)' : 'Green Hosting (0 g DC Ops)'}
                </span>
              </label>
            </div>
          </div>

          <div
            className="w-full h-3.5 rounded-sm overflow-hidden flex bg-slate-100 dark:bg-slate-800"
            role="img"
            aria-label={isDe ? 'SWDM v4 Segmentverteilung' : 'SWDM v4 segment distribution'}
          >
            {segDcPct > 0 && (
              <div
                style={{ width: `${segDcPct}%` }}
                className="bg-cyan-600 dark:bg-cyan-500 h-full"
                title={`DC Ops: ${activeSwdm.segments.opDcGrams.toFixed(4)} gCO2e`}
              />
            )}
            <div
              style={{ width: `${segNetPct}%` }}
              className="bg-sky-600 dark:bg-sky-500 h-full"
              title={`Network: ${activeSwdm.segments.opNetGrams.toFixed(4)} gCO2e`}
            />
            <div
              style={{ width: `${segDevPct}%` }}
              className="bg-amber-500 dark:bg-amber-400 h-full"
              title={`Device: ${activeSwdm.segments.opDevGrams.toFixed(4)} gCO2e`}
            />
            <div
              style={{ width: `${segEmbPct}%` }}
              className="bg-slate-500 dark:bg-slate-400 h-full"
              title={`Embodied: ${activeSwdm.segments.embodiedGrams.toFixed(4)} gCO2e`}
            />
          </div>

          <dl className="grid grid-cols-2 sm:grid-cols-4 gap-3 text-xs">
            <div className="p-2.5 bg-slate-50 dark:bg-[#111827] border border-slate-200 dark:border-slate-800 rounded-md">
              <dt className="text-slate-500 dark:text-slate-400 flex items-center gap-1.5">
                <span className="w-2 h-2 rounded-full bg-cyan-600 dark:bg-cyan-500 inline-block" />
                <span>DC Ops</span>
              </dt>
              <dd className="mt-1 font-mono tabular-nums font-semibold text-slate-900 dark:text-slate-100">
                {activeSwdm.segments.opDcGrams.toFixed(3)} g ({segDcPct}%)
              </dd>
            </div>
            <div className="p-2.5 bg-slate-50 dark:bg-[#111827] border border-slate-200 dark:border-slate-800 rounded-md">
              <dt className="text-slate-500 dark:text-slate-400 flex items-center gap-1.5">
                <span className="w-2 h-2 rounded-full bg-sky-600 dark:bg-sky-500 inline-block" />
                <span>Network</span>
              </dt>
              <dd className="mt-1 font-mono tabular-nums font-semibold text-slate-900 dark:text-slate-100">
                {activeSwdm.segments.opNetGrams.toFixed(3)} g ({segNetPct}%)
              </dd>
            </div>
            <div className="p-2.5 bg-slate-50 dark:bg-[#111827] border border-slate-200 dark:border-slate-800 rounded-md">
              <dt className="text-slate-500 dark:text-slate-400 flex items-center gap-1.5">
                <span className="w-2 h-2 rounded-full bg-amber-500 dark:bg-amber-400 inline-block" />
                <span>Device</span>
              </dt>
              <dd className="mt-1 font-mono tabular-nums font-semibold text-slate-900 dark:text-slate-100">
                {activeSwdm.segments.opDevGrams.toFixed(3)} g ({segDevPct}%)
              </dd>
            </div>
            <div className="p-2.5 bg-slate-50 dark:bg-[#111827] border border-slate-200 dark:border-slate-800 rounded-md">
              <dt className="text-slate-500 dark:text-slate-400 flex items-center gap-1.5">
                <span className="w-2 h-2 rounded-full bg-slate-500 dark:bg-slate-400 inline-block" />
                <span>Embodied</span>
              </dt>
              <dd className="mt-1 font-mono tabular-nums font-semibold text-slate-900 dark:text-slate-100">
                {activeSwdm.segments.embodiedGrams.toFixed(3)} g ({segEmbPct}%)
              </dd>
            </div>
          </dl>
        </section>

        <section className="p-5 bg-white dark:bg-[#0D121C] border border-slate-200 dark:border-slate-800 rounded-lg flex flex-col justify-between space-y-3">
          <div className="flex items-center justify-between gap-2">
            <h2 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
              {isDe ? 'Hygiene-Index-Verlauf' : 'Hygiene Index Trajectory'}
            </h2>
            <span className="text-xs font-mono tabular-nums text-emerald-700 dark:text-emerald-400 font-semibold">
              {healthIndex - baselineHealth >= 0 ? `+${healthIndex - baselineHealth}` : healthIndex - baselineHealth} pts
            </span>
          </div>
          <svg
            viewBox="0 0 300 60"
            className="w-full h-16 bg-slate-50 dark:bg-[#07090E] border border-slate-200 dark:border-slate-800 rounded"
            role="img"
            aria-label={isDe ? 'Verlauf des Browser-Hygiene-Index' : 'Browser hygiene index trajectory'}
          >
            <polyline
              fill="none"
              stroke="#0891b2"
              strokeWidth="2"
              points={sparkPolyline}
            />
            {sparkPoints.map((val, idx) => {
              const x = 12 + idx * 69;
              const y = Math.max(6, Math.min(54, Math.round(52 - ((val - 15) / 85) * 40)));
              return <circle key={idx} cx={x} cy={y} r="3" fill="#06b6d4" />;
            })}
          </svg>
          <div className="text-[11px] font-mono tabular-nums text-slate-500 dark:text-slate-400 flex justify-between">
            <span>{isDe ? 'Ausgangswert' : 'Start'}: {baselineHealth}</span>
            <span>{isDe ? 'Aktuell' : 'Current'}: {healthIndex}/100</span>
          </div>
        </section>
      </div>

      {/* Active Canary Trials Banner (if any) */}
      {state.activeCanaries.length > 0 && (
        <section
          aria-label={isDe ? 'Laufende Canary-Überwachung' : 'Active Canary Monitoring'}
          className="p-5 bg-white dark:bg-[#0D121C] border border-amber-300 dark:border-amber-700/70 rounded-lg space-y-3"
        >
          <div className="flex items-center justify-between gap-4">
            <div className="flex items-center gap-2 text-sm font-semibold text-amber-800 dark:text-amber-300">
              <AlertTriangle className="w-4 h-4 shrink-0" />
              <span>
                {isDe
                  ? 'Phase 1 Canary-Trial aktiv — Watchdog prüft Breakage-Invarianten'
                  : 'Phase 1 Canary Trial Active — Watchdog Monitoring Breakage Invariants'}
              </span>
            </div>
            <span className="text-xs font-mono tabular-nums text-slate-500 dark:text-slate-400">
              {state.activeCanaries.length} {isDe ? 'aktiv' : 'active'}
            </span>
          </div>

          <div className="divide-y divide-slate-200 dark:divide-slate-800">
            {state.activeCanaries.map((canary) => (
              <div
                key={canary.txId}
                className="py-3 flex flex-wrap items-center justify-between gap-3"
              >
                <div className="min-w-0">
                  <div className="text-sm font-medium text-slate-900 dark:text-slate-100 truncate">
                    {canary.origin} — {canary.actionSummary}
                  </div>
                  <div className="text-xs font-mono tabular-nums text-slate-500 dark:text-slate-400 mt-0.5">
                    TX {canary.txId} · Rule #{canary.ruleId ?? 'runtime'} · Tab #{canary.tabId}
                  </div>
                </div>
                <div className="flex items-center gap-2 shrink-0">
                  <button
                    type="button"
                    onClick={() => onCommitCanary(canary.txId)}
                    className="px-3 py-1.5 text-xs font-semibold rounded-md bg-emerald-700 hover:bg-emerald-800 text-white transition-colors whitespace-nowrap"
                  >
                    {isDe ? 'Oracle Pass → Verankern' : 'Oracle Pass → Commit'}
                  </button>
                  <button
                    type="button"
                    onClick={() => onSimulateCanaryBreakage(canary.txId)}
                    className="px-3 py-1.5 text-xs font-semibold rounded-md border border-rose-300 dark:border-rose-800 text-rose-700 dark:text-rose-300 hover:bg-rose-50 dark:hover:bg-rose-950/50 transition-colors whitespace-nowrap"
                  >
                    {isDe ? 'Breakage simulieren' : 'Simulate Breakage'}
                  </button>
                </div>
              </div>
            ))}
          </div>
        </section>
      )}

      {/* Two-Column Split: Open Browser Tabs Inventory & Live Host Telemetry */}
      <div className="grid grid-cols-1 xl:grid-cols-3 gap-6 items-start">
        {/* Tab & Safe-Domain Inventory */}
        <section className="xl:col-span-2 bg-white dark:bg-[#0D121C] border border-slate-200 dark:border-slate-800 rounded-lg overflow-hidden">
          <div className="px-5 py-4 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between gap-4">
            <h2 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
              {isDe ? 'Tab- & Safe-Domain-Inventar' : 'Tab & Safe-Domain Inventory'}
            </h2>
            <span className="text-xs font-mono tabular-nums text-slate-500 dark:text-slate-400">
              {state.tabs.length} {isDe ? 'geöffnete Tabs' : 'open tabs'}
            </span>
          </div>

          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="border-b border-slate-200 dark:border-slate-800 text-[11px] font-mono text-slate-500 dark:text-slate-400">
                  <th className="py-2.5 px-4 font-medium">Origin / Tab</th>
                  <th className="py-2.5 px-3 font-medium text-right">LoAF</th>
                  <th className="py-2.5 px-3 font-medium text-right">RAM</th>
                  <th className="py-2.5 px-3 font-medium text-right">DOM</th>
                  <th className="py-2.5 px-3 font-medium text-right">Health</th>
                  <th className="py-2.5 px-4 font-medium">{isDe ? 'Schutzstatus' : 'Protection'}</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200 dark:divide-slate-800 text-xs">
                {state.tabs.map((tab) => {
                  const safe = checkSafeDomainProtection(
                    tab.origin,
                    state.ledgerState.whitelists,
                    state.ledgerState.domainPolicies,
                    tab
                  );
                  return (
                    <tr
                      key={tab.tabId}
                      className="hover:bg-slate-50 dark:hover:bg-slate-900/50 transition-colors"
                    >
                      <td className="py-3 px-4">
                        <button
                          type="button"
                          onClick={() => onNavigateAudit(tab.origin)}
                          className="text-left font-medium text-slate-900 dark:text-slate-100 hover:text-cyan-700 dark:hover:text-cyan-400"
                        >
                          {tab.origin}
                        </button>
                        <div className="text-[11px] text-slate-500 dark:text-slate-400 truncate max-w-[260px]">
                          #{tab.tabId} · {tab.title}
                        </div>
                      </td>
                      <td className="py-3 px-3 text-right font-mono tabular-nums text-slate-700 dark:text-slate-300">
                        {tab.loafBlockingMs} ms
                      </td>
                      <td className="py-3 px-3 text-right font-mono tabular-nums text-slate-700 dark:text-slate-300">
                        {tab.memoryMb} MB
                      </td>
                      <td className="py-3 px-3 text-right font-mono tabular-nums text-slate-700 dark:text-slate-300">
                        {tab.domNodes}
                      </td>
                      <td className="py-3 px-3 text-right font-mono tabular-nums font-semibold">
                        <span
                          className={
                            tab.healthScore >= 80
                              ? 'text-emerald-700 dark:text-emerald-400'
                              : tab.healthScore >= 55
                                ? 'text-amber-700 dark:text-amber-400'
                                : 'text-rose-700 dark:text-rose-400'
                          }
                        >
                          {tab.healthScore}
                        </span>
                      </td>
                      <td className="py-3 px-4 text-xs">
                        {safe.protected ? (
                          <span className="text-emerald-700 dark:text-emerald-400 font-medium">
                            ● {isDe ? 'Geschützt' : 'Protected'} ({safe.reasons[0]})
                          </span>
                        ) : tab.duplicateOfTabId ? (
                          <span className="text-amber-700 dark:text-amber-400 font-medium">
                            ▲ {isDe ? `Duplikat von #${tab.duplicateOfTabId}` : `Duplicate of #${tab.duplicateOfTabId}`}
                          </span>
                        ) : (
                          <span className="text-slate-500 dark:text-slate-400">
                            {isDe ? 'Überwacht' : 'Monitored'}
                          </span>
                        )}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </section>

        {/* Live Host Telemetry & Top Actionable Blockers */}
        <div className="space-y-4">
          <section className="p-5 bg-white dark:bg-[#0D121C] border border-slate-200 dark:border-slate-800 rounded-lg">
            <h2 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
              {isDe ? 'Echte Host-Browser-Telemetrie' : 'Live Host Browser Telemetry'}
            </h2>
            <p className="text-xs text-slate-500 dark:text-slate-400 mt-1">
              {isDe
                ? 'Direkt über Performance API, DOM-Walker & StorageManager gemessen.'
                : 'Measured directly via Performance API, DOM walker & StorageManager.'}
            </p>
            <dl className="mt-4 grid grid-cols-2 gap-3 text-xs">
              <div className="p-2.5 bg-slate-50 dark:bg-[#111827] border border-slate-200 dark:border-slate-800 rounded-md">
                <dt className="text-slate-500 dark:text-slate-400">
                  {isDe ? 'DOM-Knoten / Tiefe' : 'DOM Nodes / Depth'}
                </dt>
                <dd className="mt-1 font-mono tabular-nums font-semibold text-slate-900 dark:text-slate-100">
                  {liveTelemetry?.domNodes ?? '—'} / {liveTelemetry?.domDepth ?? '—'}
                </dd>
              </div>
              <div className="p-2.5 bg-slate-50 dark:bg-[#111827] border border-slate-200 dark:border-slate-800 rounded-md">
                <dt className="text-slate-500 dark:text-slate-400">
                  {isDe ? 'Ressourcen / KB' : 'Resources / KB'}
                </dt>
                <dd className="mt-1 font-mono tabular-nums font-semibold text-slate-900 dark:text-slate-100">
                  {liveTelemetry?.resourceCount ?? '—'} / {liveTelemetry ? Math.round(liveTelemetry.transferBytes / 1024) : '—'}
                </dd>
              </div>
              <div className="p-2.5 bg-slate-50 dark:bg-[#111827] border border-slate-200 dark:border-slate-800 rounded-md">
                <dt className="text-slate-500 dark:text-slate-400">
                  {isDe ? 'Speicherschätzung' : 'Storage Estimate'}
                </dt>
                <dd className="mt-1 font-mono tabular-nums font-semibold text-slate-900 dark:text-slate-100">
                  {liveTelemetry ? `${liveTelemetry.storageUsageMb} MB` : '—'}
                </dd>
              </div>
              <div className="p-2.5 bg-slate-50 dark:bg-[#111827] border border-slate-200 dark:border-slate-800 rounded-md">
                <dt className="text-slate-500 dark:text-slate-400">
                  {isDe ? 'JS-Fehler (Live)' : 'JS Errors (Live)'}
                </dt>
                <dd className="mt-1 font-mono tabular-nums font-semibold text-slate-900 dark:text-slate-100">
                  {liveTelemetry?.liveErrors ?? 0}
                </dd>
              </div>
            </dl>
          </section>

          <section className="p-5 bg-white dark:bg-[#0D121C] border border-slate-200 dark:border-slate-800 rounded-lg">
            <h2 className="text-sm font-semibold text-slate-900 dark:text-slate-100 mb-3">
              {isDe ? 'Top-Priorität Reparaturen' : 'Top Priority Remediations'}
            </h2>
            {openRedundant.length === 0 ? (
              <div className="py-4 flex items-center gap-2 text-xs text-emerald-700 dark:text-emerald-400">
                <CheckCircle2 className="w-4 h-4 shrink-0" />
                <span>
                  {isDe
                    ? 'Alle kritischen Redundanz- und Fehlerfunde wurden behoben.'
                    : 'All critical redundant and broken findings are resolved.'}
                </span>
              </div>
            ) : (
              <div className="divide-y divide-slate-200 dark:divide-slate-800">
                {openRedundant.slice(0, 3).map((finding) => (
                  <div key={finding.id} className="py-2.5 flex items-center justify-between gap-2">
                    <div className="min-w-0">
                      <div className="text-xs font-medium text-slate-900 dark:text-slate-100 truncate">
                        {finding.resourceUrl}
                      </div>
                      <div className="text-[11px] font-mono tabular-nums text-slate-500 dark:text-slate-400">
                        {finding.origin} · Impact {finding.impactScore} · {finding.metrics.loafBlockingMs} ms
                      </div>
                    </div>
                    {finding.recommendedAction && (
                      <button
                        type="button"
                        onClick={() => onDryRunFinding(finding)}
                        className="px-2.5 py-1 text-[11px] font-semibold rounded bg-cyan-700 hover:bg-cyan-800 text-white whitespace-nowrap shrink-0"
                      >
                        Dry-Run
                      </button>
                    )}
                  </div>
                ))}
              </div>
            )}
          </section>

          <section className="p-5 bg-white dark:bg-[#0D121C] border border-slate-200 dark:border-slate-800 rounded-lg">
            <div className="flex items-center justify-between mb-3">
              <h2 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                {isDe ? 'System-Event-Stream' : 'System Event Stream'}
              </h2>
              <span className="text-[11px] font-mono tabular-nums text-slate-500 dark:text-slate-400">
                {state.eventLogs.length} {isDe ? 'Ereignisse' : 'events'}
              </span>
            </div>
            {state.eventLogs.length === 0 ? (
              <p className="text-xs text-slate-500 dark:text-slate-400">
                {isDe ? 'Keine aktuellen Systemereignisse.' : 'No recent system events.'}
              </p>
            ) : (
              <div className="space-y-2 max-h-44 overflow-y-auto pr-1">
                {state.eventLogs.slice(0, 8).map((ev) => (
                  <div
                    key={ev.id}
                    className="text-[11px] border-b border-slate-100 dark:border-slate-800/80 pb-2 last:border-0 last:pb-0"
                  >
                    <div className="flex items-center justify-between font-mono text-slate-500 dark:text-slate-400">
                      <span>[{ev.category}]</span>
                      <span className="tabular-nums">{ev.time}</span>
                    </div>
                    <div className="text-slate-700 dark:text-slate-300 mt-0.5">
                      {isDe ? ev.messageDe : ev.messageEn}
                    </div>
                  </div>
                ))}
              </div>
            )}
          </section>
        </div>
      </div>
    </div>
  );
};
