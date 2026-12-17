import React, { useState } from 'react';
import { Play, Plus, Trash2 } from 'lucide-react';
import { getT } from '../core/i18n';
import type { AppState, ScientificProfile } from '../core/schemas';

interface FixBenchmarkCenterViewProps {
  state: AppState;
  onUpdateScheduler: (patch: Partial<AppState['scheduler']>) => void;
  onRunAutoProfileNow: () => void;
  onAddWhitelist: (domain: string) => void;
  onRemoveWhitelist: (domain: string) => void;
  onToggleRule: (ruleId: number) => void;
  onDeleteRule: (ruleId: number) => void;
  onAddCustomRule: (rule: {
    description: string;
    urlFilter: string;
    actionType: 'block' | 'redirect' | 'modifyHeaders';
    priority: number;
    origin: string;
  }) => void;
  onRunAbBenchmark: (origin: string, seed?: number) => void;
}

export const FixBenchmarkCenterView: React.FC<FixBenchmarkCenterViewProps> = ({
  state,
  onUpdateScheduler,
  onRunAutoProfileNow,
  onAddWhitelist,
  onRemoveWhitelist,
  onToggleRule,
  onDeleteRule,
  onAddCustomRule,
  onRunAbBenchmark,
}) => {
  const isDe = state.locale === 'de';
  const t = getT(state.locale);
  const [newWhitelist, setNewWhitelist] = useState('');
  const [benchmarkOrigin, setBenchmarkOrigin] = useState(
    state.tabs.find((tab) => tab.tabId === state.selectedTabId)?.origin ?? 'news-wire.example'
  );
  const [showCustomRuleForm, setShowCustomRuleForm] = useState(false);
  const [ruleDesc, setRuleDesc] = useState('');
  const [ruleFilter, setRuleFilter] = useState('||tracker.example^');
  const [ruleOrigin, setRuleOrigin] = useState('news-wire.example');
  const [ruleAction, setRuleAction] = useState<'block' | 'redirect' | 'modifyHeaders'>('block');
  const [rulePriority, setRulePriority] = useState(1);
  const [benchmarkSeed, setBenchmarkSeed] = useState(133742);

  const latestBenchmark =
    state.abBenchmarks.find((b) => b.origin === benchmarkOrigin) ?? state.abBenchmarks[0] ?? null;

  const handleWhitelistSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const cleaned = newWhitelist.trim().toLowerCase();
    if (!cleaned) return;
    onAddWhitelist(cleaned);
    setNewWhitelist('');
  };

  const handleCustomRuleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!ruleDesc.trim() || !ruleFilter.trim()) return;
    onAddCustomRule({
      description: ruleDesc.trim(),
      urlFilter: ruleFilter.trim(),
      actionType: ruleAction,
      priority: Math.max(1, Math.min(100, Number(rulePriority) || 1)),
      origin: ruleOrigin.trim() || 'global',
    });
    setRuleDesc('');
    setShowCustomRuleForm(false);
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4 pb-4 border-b border-slate-200 dark:border-slate-800">
        <div>
          <h1 className="text-xl font-bold tracking-tight text-slate-900 dark:text-slate-100">
            {isDe ? 'Fix-, Regel-, Scheduler- & A/B-Benchmark-Center' : 'Fix, Rule, Scheduler & A/B Benchmark Center'}
          </h1>
          <p className="text-xs text-slate-500 dark:text-slate-400 mt-1">
            {isDe
              ? 'Wissenschafts-Profile, automatischer Hygiene-Scheduler, DNR-Regel-Manager & reproduzierbare A/B-Experimente.'
              : 'Scientific profiles, automated hygiene scheduler, DNR rule manager & reproducible A/B experiments.'}
          </p>
        </div>

        <button
          type="button"
          onClick={onRunAutoProfileNow}
          className="inline-flex items-center gap-2 px-4 py-2 text-xs font-semibold rounded-md bg-cyan-700 hover:bg-cyan-800 text-white transition-colors whitespace-nowrap"
        >
          <Play className="w-3.5 h-3.5" />
          <span>
            {isDe
              ? `Profil "${state.scheduler.profile}" jetzt ausführen`
              : `Run "${state.scheduler.profile}" Profile Now`}
          </span>
        </button>
      </div>

      {/* Scientific Profiles & Scheduler */}
      <div className="grid grid-cols-1 xl:grid-cols-2 gap-6">
        <section className="p-5 bg-white dark:bg-[#0D121C] border border-slate-200 dark:border-slate-800 rounded-lg space-y-4">
          <div className="flex items-center justify-between">
            <h2 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
              {isDe ? 'Wissenschafts-Profil & Automations-Modus' : 'Scientific Profile & Automation Mode'}
            </h2>
            <label className="inline-flex items-center gap-2 text-xs cursor-pointer">
              <input
                type="checkbox"
                checked={state.scheduler.autoMode}
                onChange={(e) => onUpdateScheduler({ autoMode: e.target.checked })}
                className="rounded border-slate-300 text-cyan-700 focus:ring-cyan-500"
              />
              <span className="font-medium text-slate-700 dark:text-slate-300">
                {isDe ? 'Auto-Modus aktiv' : 'Auto Mode Enabled'}
              </span>
            </label>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            {(
              [
                [
                  'conservative',
                  isDe ? 'Konservativ' : 'Conservative',
                  isDe
                    ? 'Zero-Breakage: 4xx/5xx-Loops stoppen, utm_*/fbclid strippen, Duplikate markieren.'
                    : 'Zero-Breakage: stop 4xx/5xx loops, strip utm_*/fbclid, flag duplicate tabs.',
                ],
                [
                  'balanced',
                  isDe ? 'Ausgewogen' : 'Balanced',
                  isDe
                    ? 'Empfohlen: zusätzlich chirurgische Mixed-Tracker-Entschärfung & verwaiste Cookies.'
                    : 'Recommended: adds surgical mixed-tracker sanitization & stale cookie cleanup.',
                ],
                [
                  'strict',
                  isDe ? 'Strikt' : 'Strict',
                  isDe
                    ? 'Maximale Hygiene: aggressives LoAF-/FP-Blocking & Zombie-Timer-Drosselung.'
                    : 'Maximum Hygiene: aggressive LoAF/FP blocking & zombie timer throttling.',
                ],
              ] as Array<[ScientificProfile, string, string]>
            ).map(([id, title, desc]) => {
              const selected = state.scheduler.profile === id;
              return (
                <button
                  key={id}
                  type="button"
                  onClick={() => onUpdateScheduler({ profile: id })}
                  className={`p-3.5 text-left rounded-md border transition-colors ${
                    selected
                      ? 'bg-cyan-50 dark:bg-cyan-950/40 border-cyan-500 text-slate-900 dark:text-slate-100'
                      : 'bg-slate-50 dark:bg-[#111827] border-slate-200 dark:border-slate-800 text-slate-700 dark:text-slate-300 hover:border-slate-300 dark:hover:border-slate-700'
                  }`}
                >
                  <div className="text-xs font-semibold">{title}</div>
                  <p className="text-[11px] text-slate-500 dark:text-slate-400 mt-1 leading-relaxed">
                    {desc}
                  </p>
                </button>
              );
            })}
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 pt-2 border-t border-slate-200 dark:border-slate-800 text-xs">
            <div>
              <label htmlFor="sched-interval" className="block text-slate-500 dark:text-slate-400 mb-1">
                {isDe ? 'Zeitplan-Intervall' : 'Schedule Interval'}
              </label>
              <select
                id="sched-interval"
                value={state.scheduler.interval}
                onChange={(e) =>
                  onUpdateScheduler({
                    interval: e.target.value as AppState['scheduler']['interval'],
                  })
                }
                className="w-full bg-slate-50 dark:bg-[#111827] border border-slate-200 dark:border-slate-700 rounded px-2.5 py-1.5 font-mono"
              >
                <option value="hourly">{isDe ? 'Stündlich' : 'Hourly'}</option>
                <option value="daily">{isDe ? 'Täglich' : 'Daily'}</option>
                <option value="weekly">{isDe ? 'Wöchentlich' : 'Weekly'}</option>
              </select>
            </div>

            <div>
              <label htmlFor="sched-tabs" className="block text-slate-500 dark:text-slate-400 mb-1">
                {isDe ? 'Max-Tab-Schwelle' : 'Max Tabs Threshold'}
              </label>
              <input
                id="sched-tabs"
                type="number"
                min={3}
                max={100}
                value={state.scheduler.maxTabsThreshold}
                onChange={(e) =>
                  onUpdateScheduler({ maxTabsThreshold: Number(e.target.value) || 12 })
                }
                className="w-full bg-slate-50 dark:bg-[#111827] border border-slate-200 dark:border-slate-700 rounded px-2.5 py-1.5 font-mono tabular-nums"
              />
            </div>

            <div>
              <label htmlFor="sched-canary" className="block text-slate-500 dark:text-slate-400 mb-1">
                {isDe ? 'Canary-Fenster (s)' : 'Canary Window (s)'}
              </label>
              <input
                id="sched-canary"
                type="number"
                min={5}
                max={300}
                value={state.scheduler.canaryWindowSeconds}
                onChange={(e) =>
                  onUpdateScheduler({ canaryWindowSeconds: Number(e.target.value) || 30 })
                }
                className="w-full bg-slate-50 dark:bg-[#111827] border border-slate-200 dark:border-slate-700 rounded px-2.5 py-1.5 font-mono tabular-nums"
              />
            </div>
          </div>
        </section>

        {/* A/B Scientific Benchmark Runner */}
        <section className="p-5 bg-white dark:bg-[#0D121C] border border-slate-200 dark:border-slate-800 rounded-lg space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h2 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
              {isDe ? 'Wissenschaftlicher A/B-Benchmark' : 'Scientific A/B Benchmark Lab'}
            </h2>
            <div className="flex flex-wrap items-center gap-2">
              <select
                aria-label={isDe ? 'Benchmark-Origin wählen' : 'Select benchmark origin'}
                value={benchmarkOrigin}
                onChange={(e) => setBenchmarkOrigin(e.target.value)}
                className="text-xs font-mono bg-slate-50 dark:bg-[#111827] border border-slate-200 dark:border-slate-700 rounded px-2.5 py-1.5"
              >
                {Array.from(new Set(state.tabs.map((tab) => tab.origin))).map((orig) => (
                  <option key={orig} value={orig}>
                    {orig}
                  </option>
                ))}
              </select>
              <label className="inline-flex items-center gap-1.5 text-xs font-mono bg-slate-50 dark:bg-[#111827] border border-slate-200 dark:border-slate-700 rounded px-2 py-1">
                <span className="text-slate-500 dark:text-slate-400">Seed</span>
                <input
                  type="number"
                  value={benchmarkSeed}
                  onChange={(e) => setBenchmarkSeed(Number(e.target.value) || 133742)}
                  aria-label={isDe ? 'Mulberry32 PRNG Seed' : 'Mulberry32 PRNG Seed'}
                  className="w-20 bg-transparent text-slate-900 dark:text-slate-100 tabular-nums focus:outline-none"
                />
              </label>
              <button
                type="button"
                onClick={() => onRunAbBenchmark(benchmarkOrigin, benchmarkSeed)}
                className="px-3 py-1.5 text-xs font-semibold rounded bg-slate-900 dark:bg-slate-100 text-white dark:text-slate-900 hover:opacity-90 whitespace-nowrap"
              >
                {t.actions.runBenchmark}
              </button>
            </div>
          </div>

          {latestBenchmark ? (
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse text-xs">
                <thead>
                  <tr className="border-b border-slate-200 dark:border-slate-800 text-[11px] font-mono text-slate-500 dark:text-slate-400">
                    <th className="py-2 pr-3">{isDe ? 'Metrik' : 'Metric'}</th>
                    <th className="py-2 px-3 text-right">Baseline</th>
                    <th className="py-2 px-3 text-right">{isDe ? 'Optimiert' : 'Optimized'}</th>
                    <th className="py-2 pl-3 text-right">Delta (Δ)</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-200 dark:divide-slate-800 font-mono tabular-nums">
                  {[
                    [
                      'LoAF Blocking (ms)',
                      latestBenchmark.baseline.loafBlockingMs,
                      latestBenchmark.optimized.loafBlockingMs,
                      latestBenchmark.delta.loafBlockingMs,
                    ],
                    [
                      'Transfer (KB)',
                      latestBenchmark.baseline.transferKb,
                      latestBenchmark.optimized.transferKb,
                      latestBenchmark.delta.transferKb,
                    ],
                    [
                      'DOM Nodes',
                      latestBenchmark.baseline.domNodes,
                      latestBenchmark.optimized.domNodes,
                      latestBenchmark.delta.domNodes,
                    ],
                    [
                      'Network Requests',
                      latestBenchmark.baseline.requestsCount,
                      latestBenchmark.optimized.requestsCount,
                      latestBenchmark.delta.requestsCount,
                    ],
                    [
                      'SWDM v4 (gCO2e)',
                      latestBenchmark.baseline.co2Grams,
                      latestBenchmark.optimized.co2Grams,
                      latestBenchmark.delta.co2Grams,
                    ],
                  ].map(([label, baseVal, optVal, deltaVal]) => (
                    <tr key={String(label)}>
                      <td className="py-2 pr-3 font-sans text-slate-700 dark:text-slate-300">
                        {label}
                      </td>
                      <td className="py-2 px-3 text-right text-slate-600 dark:text-slate-400">
                        {baseVal}
                      </td>
                      <td className="py-2 px-3 text-right text-slate-900 dark:text-slate-100 font-semibold">
                        {optVal}
                      </td>
                      <td
                        className={`py-2 pl-3 text-right font-semibold ${
                          Number(deltaVal) < 0
                            ? 'text-emerald-700 dark:text-emerald-400'
                            : 'text-slate-500'
                        }`}
                      >
                        {Number(deltaVal) > 0 ? `+${deltaVal}` : deltaVal}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>

              {/* Welch's t-test, Effect Size (Cohen's d / Hedges' g), 95% CI & P95 Latency */}
              <div className="mt-4 pt-3 border-t border-slate-200 dark:border-slate-800 grid grid-cols-2 sm:grid-cols-3 gap-3 text-[11px] font-mono tabular-nums">
                <div className="p-2 bg-slate-50 dark:bg-[#111827] border border-slate-200 dark:border-slate-800 rounded">
                  <div className="text-slate-500 dark:text-slate-400">
                    {isDe ? 'Stichprobe & Seed' : 'Sample & Seed'}
                  </div>
                  <div className="mt-0.5 font-semibold text-slate-900 dark:text-slate-100">
                    n = {latestBenchmark.sampleSize} · #{latestBenchmark.seed}
                  </div>
                </div>
                <div className="p-2 bg-slate-50 dark:bg-[#111827] border border-slate-200 dark:border-slate-800 rounded">
                  <div className="text-slate-500 dark:text-slate-400">
                    {isDe ? 'P95 LoAF-Latenz' : 'P95 LoAF Latency'}
                  </div>
                  <div className="mt-0.5 font-semibold text-slate-900 dark:text-slate-100">
                    {latestBenchmark.p95BaselineMs} → {latestBenchmark.p95OptimizedMs} ms
                  </div>
                </div>
                <div className="p-2 bg-slate-50 dark:bg-[#111827] border border-slate-200 dark:border-slate-800 rounded">
                  <div className="text-slate-500 dark:text-slate-400">
                    Welch t-Test (ν = {latestBenchmark.degreesOfFreedom})
                  </div>
                  <div className="mt-0.5 font-semibold text-slate-900 dark:text-slate-100">
                    t = {latestBenchmark.tStat} · p {latestBenchmark.pValue}
                  </div>
                </div>
                <div className="p-2 bg-slate-50 dark:bg-[#111827] border border-slate-200 dark:border-slate-800 rounded">
                  <div className="text-slate-500 dark:text-slate-400">
                    {isDe ? "Effektstärke (Cohen's d / g)" : "Effect Size (Cohen's d / g)"}
                  </div>
                  <div className="mt-0.5 font-semibold text-slate-900 dark:text-slate-100">
                    d = {latestBenchmark.cohensD} · g = {latestBenchmark.hedgesG}
                  </div>
                </div>
                <div className="p-2 bg-slate-50 dark:bg-[#111827] border border-slate-200 dark:border-slate-800 rounded">
                  <div className="text-slate-500 dark:text-slate-400">
                    {isDe ? '95%-KI Differenz (ms)' : '95% CI Diff (ms)'}
                  </div>
                  <div className="mt-0.5 font-semibold text-slate-900 dark:text-slate-100">
                    [{latestBenchmark.ci95Lower}, {latestBenchmark.ci95Upper}] ms
                  </div>
                </div>
                <div className="p-2 bg-slate-50 dark:bg-[#111827] border border-slate-200 dark:border-slate-800 rounded">
                  <div className="text-slate-500 dark:text-slate-400">
                    {isDe ? 'Signifikanz' : 'Significance'}
                  </div>
                  <div
                    className={`mt-0.5 font-semibold ${
                      latestBenchmark.significant
                        ? 'text-emerald-700 dark:text-emerald-400'
                        : 'text-amber-700 dark:text-amber-400'
                    }`}
                  >
                    {latestBenchmark.significant
                      ? isDe
                        ? 'p < 0.05 (Signifikant)'
                        : 'p < 0.05 (Significant)'
                      : isDe
                        ? 'Nicht signifikant'
                        : 'Inconclusive'}
                  </div>
                </div>
              </div>
            </div>
          ) : (
            <p className="text-xs text-slate-500 dark:text-slate-400 py-6">
              {isDe
                ? 'Starten Sie ein A/B-Experiment, um Baseline- und optimierte Werte direkt zu vergleichen.'
                : 'Run an A/B experiment to compare baseline vs. optimized metrics.'}
            </p>
          )}
        </section>
      </div>

      {/* Safe-Domain Whitelist & Active DNR Rule Editor */}
      <div className="grid grid-cols-1 xl:grid-cols-3 gap-6">
        <section className="p-5 bg-white dark:bg-[#0D121C] border border-slate-200 dark:border-slate-800 rounded-lg space-y-4">
          <h2 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
            {isDe ? 'Safe-Domain-Whitelist' : 'Safe-Domain Whitelist'}
          </h2>
          <form onSubmit={handleWhitelistSubmit} className="flex gap-2">
            <input
              type="text"
              value={newWhitelist}
              onChange={(e) => setNewWhitelist(e.target.value)}
              placeholder="domain.example"
              aria-label={isDe ? 'Domain zur Whitelist hinzufügen' : 'Add domain to whitelist'}
              className="flex-1 text-xs font-mono bg-slate-50 dark:bg-[#111827] border border-slate-200 dark:border-slate-700 rounded px-2.5 py-1.5"
            />
            <button
              type="submit"
              aria-label={isDe ? 'Whitelist hinzufügen' : 'Add to whitelist'}
              className="px-3 py-1.5 text-xs font-semibold rounded bg-cyan-700 hover:bg-cyan-800 text-white inline-flex items-center gap-1"
            >
              <Plus className="w-3.5 h-3.5" />
              <span>{isDe ? 'Schützen' : 'Protect'}</span>
            </button>
          </form>

          <div className="divide-y divide-slate-200 dark:divide-slate-800 text-xs">
            {state.ledgerState.whitelists.map((domain) => (
              <div key={domain} className="py-2 flex items-center justify-between gap-2">
                <span className="font-mono text-slate-800 dark:text-slate-200">{domain}</span>
                <button
                  type="button"
                  onClick={() => onRemoveWhitelist(domain)}
                  aria-label={`${isDe ? 'Entfernen' : 'Remove'} ${domain}`}
                  className="text-slate-400 hover:text-rose-600 p-1"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                </button>
              </div>
            ))}
          </div>
        </section>

        <section className="xl:col-span-2 p-5 bg-white dark:bg-[#0D121C] border border-slate-200 dark:border-slate-800 rounded-lg space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h2 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                {isDe ? 'Verankerte declarativeNetRequest-Regeln' : 'Anchored declarativeNetRequest Rules'}
              </h2>
              <div className="text-[11px] font-mono tabular-nums text-slate-500 dark:text-slate-400 mt-0.5">
                2PC Coordinator: Phase 1 Prepare ({state.activeCanaries.length}) → Phase 2 Commit ({state.ledgerState.dynamicRules.filter((r) => r.phase === 'committed').length}) · Aborted ({state.quarantineList.length})
              </div>
            </div>
            <div className="flex items-center gap-2">
              <span className="text-xs font-mono tabular-nums text-slate-500 dark:text-slate-400">
                {state.ledgerState.dynamicRules.length} {isDe ? 'Regeln' : 'rules'}
              </span>
              <button
                type="button"
                onClick={() => setShowCustomRuleForm((v) => !v)}
                className="inline-flex items-center gap-1 px-3 py-1.5 text-xs font-semibold rounded bg-cyan-700 hover:bg-cyan-800 text-white whitespace-nowrap"
              >
                <Plus className="w-3.5 h-3.5" />
                <span>{isDe ? 'Eigene DNR-Regel' : 'Add Custom DNR Rule'}</span>
              </button>
            </div>
          </div>

          {showCustomRuleForm && (
            <form
              onSubmit={handleCustomRuleSubmit}
              className="p-4 bg-slate-50 dark:bg-[#111827] border border-slate-200 dark:border-slate-800 rounded-md space-y-3 text-xs"
            >
              <div className="font-semibold text-slate-900 dark:text-slate-100">
                {isDe ? 'Neue benutzerdefinierte DNR-Regel definieren' : 'Create Custom DNR Rule'}
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label htmlFor="custom-rule-desc" className="block text-slate-500 dark:text-slate-400 mb-1">
                    {isDe ? 'Regelname / Beschreibung' : 'Rule Name / Description'}
                  </label>
                  <input
                    id="custom-rule-desc"
                    type="text"
                    required
                    value={ruleDesc}
                    onChange={(e) => setRuleDesc(e.target.value)}
                    placeholder={isDe ? 'z. B. Analytics Beacon blockieren' : 'e.g. Block analytics beacon'}
                    className="w-full bg-white dark:bg-[#0D121C] border border-slate-200 dark:border-slate-700 rounded px-2.5 py-1.5"
                  />
                </div>
                <div>
                  <label htmlFor="custom-rule-filter" className="block text-slate-500 dark:text-slate-400 mb-1">
                    URL Filter Pattern
                  </label>
                  <input
                    id="custom-rule-filter"
                    type="text"
                    required
                    value={ruleFilter}
                    onChange={(e) => setRuleFilter(e.target.value)}
                    placeholder="||tracker.example^"
                    className="w-full font-mono bg-white dark:bg-[#0D121C] border border-slate-200 dark:border-slate-700 rounded px-2.5 py-1.5"
                  />
                </div>
                <div>
                  <label htmlFor="custom-rule-origin" className="block text-slate-500 dark:text-slate-400 mb-1">
                    {isDe ? 'Origin-Bereich' : 'Origin Scope'}
                  </label>
                  <input
                    id="custom-rule-origin"
                    type="text"
                    value={ruleOrigin}
                    onChange={(e) => setRuleOrigin(e.target.value)}
                    className="w-full font-mono bg-white dark:bg-[#0D121C] border border-slate-200 dark:border-slate-700 rounded px-2.5 py-1.5"
                  />
                </div>
                <div className="grid grid-cols-2 gap-2">
                  <div>
                    <label htmlFor="custom-rule-action" className="block text-slate-500 dark:text-slate-400 mb-1">
                      {isDe ? 'Aktionstyp' : 'Action'}
                    </label>
                    <select
                      id="custom-rule-action"
                      value={ruleAction}
                      onChange={(e) => setRuleAction(e.target.value as 'block' | 'redirect' | 'modifyHeaders')}
                      className="w-full font-mono bg-white dark:bg-[#0D121C] border border-slate-200 dark:border-slate-700 rounded px-2 py-1.5"
                    >
                      <option value="block">block</option>
                      <option value="redirect">redirect</option>
                      <option value="modifyHeaders">modifyHeaders</option>
                    </select>
                  </div>
                  <div>
                    <label htmlFor="custom-rule-priority" className="block text-slate-500 dark:text-slate-400 mb-1">
                      {isDe ? 'Priorität' : 'Priority'}
                    </label>
                    <input
                      id="custom-rule-priority"
                      type="number"
                      min={1}
                      max={100}
                      value={rulePriority}
                      onChange={(e) => setRulePriority(Number(e.target.value) || 1)}
                      className="w-full font-mono tabular-nums bg-white dark:bg-[#0D121C] border border-slate-200 dark:border-slate-700 rounded px-2 py-1.5"
                    />
                  </div>
                </div>
              </div>
              <div className="flex justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setShowCustomRuleForm(false)}
                  className="px-3 py-1.5 rounded border border-slate-300 dark:border-slate-700 text-slate-600 dark:text-slate-300"
                >
                  {isDe ? 'Abbrechen' : 'Cancel'}
                </button>
                <button
                  type="submit"
                  className="px-3 py-1.5 rounded bg-emerald-700 hover:bg-emerald-800 text-white font-semibold"
                >
                  {isDe ? 'Regel verankern' : 'Save Rule'}
                </button>
              </div>
            </form>
          )}

          {state.ledgerState.dynamicRules.length === 0 ? (
            <p className="text-xs text-slate-500 dark:text-slate-400 py-4">
              {isDe
                ? 'Noch keine DNR-Regeln aktiv. Führen Sie ein Profil aus oder fügen Sie eine eigene Regel hinzu.'
                : 'No DNR rules active yet. Run a profile or add a custom DNR rule.'}
            </p>
          ) : (
            <div className="divide-y divide-slate-200 dark:divide-slate-800 text-xs">
              {state.ledgerState.dynamicRules.map((rule) => (
                <div key={rule.id} className="py-3 flex flex-wrap items-center justify-between gap-3">
                  <div className="min-w-0">
                    <div className="font-mono text-slate-900 dark:text-slate-100">
                      #{rule.id} · {rule.action.type} · {rule.condition.urlFilter}
                    </div>
                    <div className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5">
                      {rule.origin} · Phase: {rule.phase} · {rule.description}
                    </div>
                  </div>
                  <div className="flex items-center gap-2 shrink-0">
                    <button
                      type="button"
                      onClick={() => onToggleRule(rule.id)}
                      className={`px-2.5 py-1 text-[11px] font-semibold rounded border ${
                        rule.enabled
                          ? 'border-emerald-300 dark:border-emerald-800 text-emerald-700 dark:text-emerald-400'
                          : 'border-slate-300 dark:border-slate-700 text-slate-500'
                      }`}
                    >
                      {rule.enabled ? (isDe ? 'Aktiv' : 'Enabled') : isDe ? 'Pausiert' : 'Paused'}
                    </button>
                    <button
                      type="button"
                      onClick={() => onDeleteRule(rule.id)}
                      aria-label={`Delete rule ${rule.id}`}
                      className="p-1 text-slate-400 hover:text-rose-600"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>
                </div>
              ))}
            </div>
          )}
        </section>
      </div>
    </div>
  );
};
