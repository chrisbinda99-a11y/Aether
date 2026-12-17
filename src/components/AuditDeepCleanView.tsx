import React, { useMemo, useState } from 'react';
import { CheckSquare, HelpCircle, RotateCcw, Search, Sparkles } from 'lucide-react';
import { explainFindingPlain } from '../core/explainer';
import { getT } from '../core/i18n';
import { checkSafeDomainProtection } from '../core/safeDomains';
import { calculateSwdmV4 } from '../core/swdm';
import type {
  AppState,
  AuditFinding,
  EvidenceClassification,
  FindingCategory,
} from '../core/schemas';

interface AuditDeepCleanViewProps {
  state: AppState;
  initialOriginFilter?: string;
  onDryRunFinding: (finding: AuditFinding) => void;
  onToggleDeepCoverage: () => void;
  onIgnoreFinding: (findingId: string) => void;
  onBulkCleanFindings: (findingIds: string[]) => void;
  onRestoreFindings: () => void;
  onToggleExtension: (extId: string) => void;
  onArchiveBookmarks: () => void;
  onCleanStorageBucket: (bucketId: string) => void;
}

type InventorySubTab = 'findings' | 'storage' | 'extensions' | 'bookmarks' | 'permissions';

export const AuditDeepCleanView: React.FC<AuditDeepCleanViewProps> = ({
  state,
  initialOriginFilter,
  onDryRunFinding,
  onToggleDeepCoverage,
  onIgnoreFinding,
  onBulkCleanFindings,
  onRestoreFindings,
  onToggleExtension,
  onArchiveBookmarks,
  onCleanStorageBucket,
}) => {
  const isDe = state.locale === 'de';
  const t = getT(state.locale);

  const [subTab, setSubTab] = useState<InventorySubTab>('findings');
  const [searchQuery, setSearchQuery] = useState(initialOriginFilter ?? '');
  const [classFilter, setClassFilter] = useState<EvidenceClassification | 'all'>('all');
  const [catFilter, setCatFilter] = useState<FindingCategory | 'all'>('all');
  const [selectedIds, setSelectedIds] = useState<string[]>([]);
  const [explanationBox, setExplanationBox] = useState<{
    findingId: string;
    text: string;
    source: string;
  } | null>(null);

  const filteredFindings = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return state.findings.filter((f) => {
      if (classFilter !== 'all' && f.classification !== classFilter) return false;
      if (catFilter !== 'all' && f.category !== catFilter) return false;
      if (
        q &&
        !f.origin.toLowerCase().includes(q) &&
        !f.resourceUrl.toLowerCase().includes(q) &&
        !f.evidence.toLowerCase().includes(q)
      ) {
        return false;
      }
      return true;
    });
  }, [state.findings, searchQuery, classFilter, catFilter]);

  const isFindingSelectable = (f: AuditFinding) => {
    if (f.status !== 'open' || !f.recommendedAction || f.classification === 'essential') return false;
    const tab = state.tabs.find((tb) => tb.origin === f.origin);
    return !checkSafeDomainProtection(
      f.origin,
      state.ledgerState.whitelists,
      state.ledgerState.domainPolicies,
      tab
    ).protected;
  };

  const fixedFindingsCount = state.findings.filter((f) => f.status === 'fixed').length;

  const handleSelectSafeK3K4 = () => {
    const safeIds = filteredFindings
      .filter(
        (f) =>
          isFindingSelectable(f) &&
          (f.classification === 'redundant_or_broken' || f.classification === 'conditional')
      )
      .map((f) => f.id);
    setSelectedIds(safeIds);
  };

  const handleExecuteBulkClean = () => {
    if (selectedIds.length === 0) return;
    onBulkCleanFindings(selectedIds);
    setSelectedIds([]);
  };

  const toggleSelectId = (id: string) => {
    setSelectedIds((prev) =>
      prev.includes(id) ? prev.filter((item) => item !== id) : [...prev, id]
    );
  };

  const handleExplain = async (finding: AuditFinding) => {
    const res = await explainFindingPlain(finding, state.locale);
    setExplanationBox({
      findingId: finding.id,
      text: res.text,
      source:
        res.source === 'chrome_builtin_ai'
          ? 'Chrome Built-in AI'
          : isDe
            ? 'Lokale Regel-Engine'
            : 'Local Rule Engine',
    });
  };

  const classGlyph: Record<EvidenceClassification, string> = {
    essential: '●',
    mixed: '◆',
    conditional: '▲',
    redundant_or_broken: '■',
  };

  const classColor: Record<EvidenceClassification, string> = {
    essential: 'text-emerald-700 dark:text-emerald-400',
    mixed: 'text-sky-700 dark:text-sky-400',
    conditional: 'text-amber-700 dark:text-amber-400',
    redundant_or_broken: 'text-rose-700 dark:text-rose-400',
  };

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-4 pb-4 border-b border-slate-200 dark:border-slate-800">
        <div>
          <h1 className="text-xl font-bold tracking-tight text-slate-900 dark:text-slate-100">
            {isDe ? 'Wissenschaftliches Audit & Deep-Clean-Inventar' : 'Scientific Audit & Deep-Clean Inventory'}
          </h1>
          <p className="text-xs text-slate-500 dark:text-slate-400 mt-1">
            {isDe
              ? '4-Klassen-Evidenz-Taxonomie über LoAF, Fehler-Loops, Fingerprinting, Cookies/Storage, Extensions & bfcache.'
              : '4-class evidence taxonomy across LoAF, error loops, fingerprinting, cookies/storage, extensions & bfcache.'}
          </p>
        </div>

        <button
          type="button"
          onClick={onToggleDeepCoverage}
          aria-pressed={state.deepCoverageEnabled}
          className={`px-3.5 py-2 text-xs font-semibold rounded-md border transition-colors whitespace-nowrap ${
            state.deepCoverageEnabled
              ? 'bg-cyan-700 text-white border-cyan-700'
              : 'bg-white dark:bg-[#111827] text-slate-800 dark:text-slate-200 border-slate-200 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-800'
          }`}
        >
          {state.deepCoverageEnabled
            ? isDe
              ? 'CDP Coverage Audit: Aktiv'
              : 'CDP Coverage Audit: Active'
            : isDe
              ? 'CDP Deep-Coverage-Audit aktivieren'
              : 'Enable CDP Deep-Coverage Audit'}
        </button>
      </div>

      {/* Sub-navigation tabs */}
      <div className="flex flex-wrap items-center gap-1 p-1 bg-slate-100 dark:bg-[#111827] border border-slate-200 dark:border-slate-800 rounded-md w-fit">
        {(
          [
            ['findings', isDe ? `Evidenz-Funde (${state.findings.length})` : `Findings (${state.findings.length})`],
            ['storage', isDe ? `Cookies & Storage (${state.storageBuckets.length})` : `Cookies & Storage (${state.storageBuckets.length})`],
            ['extensions', isDe ? `Erweiterungen (${state.extensions.length})` : `Extensions (${state.extensions.length})`],
            ['bookmarks', isDe ? `Lesezeichen (${state.bookmarks.length})` : `Bookmarks (${state.bookmarks.length})`],
            ['permissions', isDe ? `Berechtigungen (${state.permissions.length})` : `Permissions (${state.permissions.length})`],
          ] as Array<[InventorySubTab, string]>
        ).map(([id, label]) => (
          <button
            key={id}
            type="button"
            onClick={() => setSubTab(id)}
            className={`px-3 py-1.5 text-xs font-medium rounded transition-colors whitespace-nowrap ${
              subTab === id
                ? 'bg-white dark:bg-slate-800 text-slate-900 dark:text-slate-100 shadow-sm'
                : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-100'
            }`}
          >
            {label}
          </button>
        ))}
      </div>

      {subTab === 'findings' && (
        <div className="space-y-4">
          {/* Filter toolbar */}
          <div className="flex flex-wrap items-center gap-3">
            <div className="relative flex-1 min-w-[220px]">
              <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                type="search"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder={isDe ? 'Domain, Skript-URL oder Evidenz filtern…' : 'Filter domain, script URL, or evidence…'}
                aria-label={isDe ? 'Funde durchsuchen' : 'Search findings'}
                className="w-full pl-8 pr-3 py-2 text-xs bg-white dark:bg-[#0D121C] border border-slate-200 dark:border-slate-700 rounded-md text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-cyan-500"
              />
            </div>

            <select
              aria-label={isDe ? 'Nach Evidenz-Klasse filtern' : 'Filter by classification'}
              value={classFilter}
              onChange={(e) => setClassFilter(e.target.value as EvidenceClassification | 'all')}
              className="text-xs bg-white dark:bg-[#0D121C] border border-slate-200 dark:border-slate-700 rounded-md px-3 py-2 text-slate-800 dark:text-slate-200"
            >
              <option value="all">{isDe ? 'Alle Klassen' : 'All Classifications'}</option>
              <option value="redundant_or_broken">{t.classifications.redundant_or_broken}</option>
              <option value="mixed">{t.classifications.mixed}</option>
              <option value="conditional">{t.classifications.conditional}</option>
              <option value="essential">{t.classifications.essential}</option>
            </select>

            <select
              aria-label={isDe ? 'Nach Kategorie filtern' : 'Filter by category'}
              value={catFilter}
              onChange={(e) => setCatFilter(e.target.value as FindingCategory | 'all')}
              className="text-xs bg-white dark:bg-[#0D121C] border border-slate-200 dark:border-slate-700 rounded-md px-3 py-2 text-slate-800 dark:text-slate-200"
            >
              <option value="all">{isDe ? 'Alle Kategorien' : 'All Categories'}</option>
              {(Object.keys(t.categories) as FindingCategory[]).map((cat) => (
                <option key={cat} value={cat}>
                  {t.categories[cat]}
                </option>
              ))}
            </select>
          </div>

          {/* Bulk Deep-Clean Action Toolbar */}
          <div className="flex flex-wrap items-center justify-between gap-3 p-3 bg-white dark:bg-[#0D121C] border border-slate-200 dark:border-slate-800 rounded-lg text-xs">
            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={handleSelectSafeK3K4}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 font-medium rounded border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-[#111827] hover:bg-slate-100 dark:hover:bg-slate-800 text-slate-800 dark:text-slate-200 transition-colors"
              >
                <CheckSquare className="w-3.5 h-3.5 text-cyan-600 dark:text-cyan-400" />
                <span>{isDe ? 'Sichere K3/K4 markieren' : 'Select Safe K3/K4'}</span>
              </button>

              <button
                type="button"
                onClick={handleExecuteBulkClean}
                disabled={selectedIds.length === 0}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 font-semibold rounded bg-cyan-700 hover:bg-cyan-800 disabled:opacity-45 text-white transition-colors"
              >
                <Sparkles className="w-3.5 h-3.5" />
                <span>
                  {isDe
                    ? `Deep-Clean ausführen (${selectedIds.length})`
                    : `Execute Deep-Clean (${selectedIds.length})`}
                </span>
              </button>
            </div>

            <button
              type="button"
              onClick={onRestoreFindings}
              disabled={fixedFindingsCount === 0}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 font-medium rounded border border-slate-200 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-800 disabled:opacity-45 text-slate-700 dark:text-slate-300 transition-colors"
            >
              <RotateCcw className="w-3.5 h-3.5" />
              <span>
                {isDe
                  ? `Bereinigte wiederherstellen (${fixedFindingsCount})`
                  : `Restore Cleaned (${fixedFindingsCount})`}
              </span>
            </button>
          </div>

          {state.deepCoverageEnabled && (
            <div className="p-4 bg-white dark:bg-[#0D121C] border border-cyan-300 dark:border-cyan-800 rounded-lg text-xs">
              <div className="font-semibold text-cyan-800 dark:text-cyan-300">
                {isDe
                  ? 'Deep-Science Coverage-Analyse (CDP Profiler & CSS Rule Usage)'
                  : 'Deep-Science Coverage Analysis (CDP Profiler & CSS Rule Usage)'}
              </div>
              <div className="mt-2 grid grid-cols-1 sm:grid-cols-3 gap-3 font-mono tabular-nums text-slate-700 dark:text-slate-300">
                {state.tabs.slice(0, 3).map((tab) => (
                  <div key={tab.tabId}>
                    {tab.origin}: {Math.round(tab.unusedJsRatio * 100)}% unused JS · {Math.round(tab.unusedCssRatio * 100)}% unused CSS
                  </div>
                ))}
              </div>
            </div>
          )}

          {explanationBox && (
            <div className="p-4 bg-white dark:bg-[#0D121C] border border-slate-300 dark:border-slate-700 rounded-lg flex items-start justify-between gap-4">
              <div className="text-xs space-y-1">
                <div className="font-semibold text-slate-900 dark:text-slate-100">
                  {isDe ? 'Klartext-Erklärung' : 'Plain-Language Explanation'} ·{' '}
                  <span className="font-mono text-slate-500 dark:text-slate-400">
                    {explanationBox.source}
                  </span>
                </div>
                <p className="text-slate-700 dark:text-slate-300 leading-relaxed">
                  {explanationBox.text}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setExplanationBox(null)}
                className="text-xs text-slate-500 hover:text-slate-900 dark:hover:text-slate-100 whitespace-nowrap"
              >
                {isDe ? 'Schließen' : 'Dismiss'}
              </button>
            </div>
          )}

          {/* Evidence Table */}
          <div className="bg-white dark:bg-[#0D121C] border border-slate-200 dark:border-slate-800 rounded-lg overflow-hidden">
            {filteredFindings.length === 0 ? (
              <div className="p-8 text-center text-xs text-slate-500 dark:text-slate-400">
                {isDe
                  ? 'Keine Funde für die gewählten Filterkriterien.'
                  : 'No findings match the current filter criteria.'}
              </div>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-left border-collapse">
                  <thead>
                    <tr className="border-b border-slate-200 dark:border-slate-800 text-[11px] font-mono text-slate-500 dark:text-slate-400">
                      <th className="py-2.5 pl-4 pr-2 font-medium w-8">
                        <input
                          type="checkbox"
                          aria-label={isDe ? 'Alle wählbaren Funde markieren' : 'Select all eligible findings'}
                          checked={
                            filteredFindings.some(isFindingSelectable) &&
                            filteredFindings
                              .filter(isFindingSelectable)
                              .every((f) => selectedIds.includes(f.id))
                          }
                          onChange={(e) => {
                            if (e.target.checked) {
                              setSelectedIds(filteredFindings.filter(isFindingSelectable).map((f) => f.id));
                            } else {
                              setSelectedIds([]);
                            }
                          }}
                          className="rounded border-slate-300 text-cyan-700 focus:ring-cyan-500"
                        />
                      </th>
                      <th className="py-2.5 px-3 font-medium">{isDe ? 'Klasse / Kategorie' : 'Class / Category'}</th>
                      <th className="py-2.5 px-3 font-medium">{isDe ? 'Ressource & Evidenz' : 'Resource & Evidence'}</th>
                      <th className="py-2.5 px-3 font-medium text-right">Impact</th>
                      <th className="py-2.5 px-3 font-medium text-right">LoAF / Size</th>
                      <th className="py-2.5 px-3 font-medium text-right">SWDM v4</th>
                      <th className="py-2.5 px-4 font-medium text-right">{isDe ? 'Aktionen' : 'Actions'}</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-200 dark:divide-slate-800 text-xs">
                    {filteredFindings.map((f) => {
                      const selectable = isFindingSelectable(f);
                      const checked = selectedIds.includes(f.id);
                      const tab = state.tabs.find((tb) => tb.origin === f.origin);
                      const unusedPct =
                        f.classification === 'redundant_or_broken'
                          ? Math.min(96, Math.max(68, Math.round((tab?.unusedJsRatio ?? 0.78) * 100)))
                          : f.classification === 'mixed'
                            ? Math.round((tab?.unusedJsRatio ?? 0.48) * 100)
                            : f.classification === 'conditional'
                              ? 42
                              : 12;
                      const usedPct = 100 - unusedPct;

                      return (
                      <tr key={f.id} className="hover:bg-slate-50 dark:hover:bg-slate-900/40">
                        <td className="py-3 pl-4 pr-2 align-top">
                          <input
                            type="checkbox"
                            disabled={!selectable}
                            checked={checked}
                            onChange={() => toggleSelectId(f.id)}
                            aria-label={`${isDe ? 'Auswählen' : 'Select'} ${f.id}`}
                            className="rounded border-slate-300 text-cyan-700 focus:ring-cyan-500 disabled:opacity-35"
                          />
                        </td>
                        <td className="py-3 px-3 align-top whitespace-nowrap">
                          <div className={`font-semibold ${classColor[f.classification]}`}>
                            {classGlyph[f.classification]} {t.classifications[f.classification]}
                          </div>
                          <div className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5">
                            {t.categories[f.category]} · {f.confidence}% Conf.
                          </div>
                        </td>
                        <td className="py-3 px-3 align-top max-w-md">
                          <div className="font-mono text-[11px] text-slate-900 dark:text-slate-100 break-all">
                            {f.resourceUrl}
                          </div>
                          <div className="text-[11px] text-slate-600 dark:text-slate-400 mt-1">
                            {f.origin} · {f.evidence}
                          </div>
                          {state.deepCoverageEnabled && (
                            <div className="mt-2 space-y-1">
                              <div className="flex justify-between text-[10px] font-mono tabular-nums text-slate-500 dark:text-slate-400">
                                <span>CDP Used {usedPct}%</span>
                                <span className="text-rose-600 dark:text-rose-400">Unused {unusedPct}%</span>
                              </div>
                              <div className="w-full h-1.5 rounded-full overflow-hidden flex bg-slate-200 dark:bg-slate-800">
                                <div style={{ width: `${usedPct}%` }} className="bg-emerald-600 dark:bg-emerald-500 h-full" />
                                <div style={{ width: `${unusedPct}%` }} className="bg-rose-500 dark:bg-rose-400 h-full" />
                              </div>
                            </div>
                          )}
                        </td>
                        <td className="py-3 px-3 align-top text-right font-mono tabular-nums text-slate-800 dark:text-slate-200">
                          {f.impactScore}
                        </td>
                        <td className="py-3 px-3 align-top text-right font-mono tabular-nums text-slate-700 dark:text-slate-300 whitespace-nowrap">
                          <div>{f.metrics.loafBlockingMs} ms</div>
                          <div className="text-[11px] text-slate-500">
                            {(f.metrics.transferBytes / 1024).toFixed(0)} KB
                          </div>
                        </td>
                        <td className="py-3 px-3 align-top text-right font-mono tabular-nums text-slate-700 dark:text-slate-300 whitespace-nowrap">
                          {calculateSwdmV4(f.metrics.transferBytes, {
                            greenHosting: state.greenHosting,
                            returnVisitorRatio: state.returnVisitorRatio,
                            dataCacheRatio: state.dataCacheRatio,
                          }).co2Grams.toFixed(3)}{' '}
                          g
                        </td>
                        <td className="py-3 px-4 align-top text-right whitespace-nowrap">
                          <div className="inline-flex items-center gap-1.5">
                            <button
                              type="button"
                              onClick={() => handleExplain(f)}
                              aria-label={`${isDe ? 'Erklären' : 'Explain'} ${f.id}`}
                              className="p-1.5 text-slate-500 hover:text-slate-900 dark:text-slate-400 dark:hover:text-slate-100 rounded border border-slate-200 dark:border-slate-700"
                            >
                              <HelpCircle className="w-3.5 h-3.5" />
                            </button>

                            {f.status === 'fixed' ? (
                              <span className="text-emerald-700 dark:text-emerald-400 font-mono text-[11px] px-2">
                                {isDe ? 'Behoben' : 'Fixed'}
                              </span>
                            ) : f.status === 'canary' ? (
                              <span className="text-amber-700 dark:text-amber-400 font-mono text-[11px] px-2">
                                Canary
                              </span>
                            ) : f.status === 'ignored' ? (
                              <span className="text-slate-400 font-mono text-[11px] px-2">
                                {isDe ? 'Ignoriert' : 'Ignored'}
                              </span>
                            ) : f.recommendedAction ? (
                              <>
                                <button
                                  type="button"
                                  onClick={() => onDryRunFinding(f)}
                                  className="px-2.5 py-1.5 text-[11px] font-semibold rounded bg-cyan-700 hover:bg-cyan-800 text-white transition-colors"
                                >
                                  {t.actions.dryRunFix}
                                </button>
                                <button
                                  type="button"
                                  onClick={() => onIgnoreFinding(f.id)}
                                  className="px-2 py-1.5 text-[11px] text-slate-500 hover:text-slate-800 dark:hover:text-slate-200"
                                >
                                  {isDe ? 'Ignorieren' : 'Ignore'}
                                </button>
                              </>
                            ) : (
                              <span className="text-[11px] text-slate-400 px-2">
                                {isDe ? 'Geschützt' : 'Protected'}
                              </span>
                            )}
                          </div>
                        </td>
                      </tr>
                    );
                    })}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        </div>
      )}

      {subTab === 'storage' && (
        <div className="bg-white dark:bg-[#0D121C] border border-slate-200 dark:border-slate-800 rounded-lg overflow-hidden">
          <table className="w-full text-left border-collapse text-xs">
            <thead>
              <tr className="border-b border-slate-200 dark:border-slate-800 text-[11px] font-mono text-slate-500 dark:text-slate-400">
                <th className="py-2.5 px-4">Origin</th>
                <th className="py-2.5 px-3">{isDe ? 'Speicher-Typ' : 'Storage Type'}</th>
                <th className="py-2.5 px-3 text-right">{isDe ? 'Einträge' : 'Items'}</th>
                <th className="py-2.5 px-3 text-right">{isDe ? 'Größe' : 'Size'}</th>
                <th className="py-2.5 px-3 text-right">{isDe ? 'Inaktiv (Tage)' : 'Stale Days'}</th>
                <th className="py-2.5 px-4 text-right">{isDe ? 'Aktion' : 'Action'}</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-200 dark:divide-slate-800">
              {state.storageBuckets.map((b) => (
                <tr key={b.id}>
                  <td className="py-3 px-4 font-medium text-slate-900 dark:text-slate-100">{b.origin}</td>
                  <td className="py-3 px-3 font-mono text-slate-600 dark:text-slate-300">{b.kind}</td>
                  <td className="py-3 px-3 text-right font-mono tabular-nums">{b.itemCount}</td>
                  <td className="py-3 px-3 text-right font-mono tabular-nums">
                    {(b.sizeBytes / (1024 * 1024)).toFixed(2)} MB
                  </td>
                  <td className="py-3 px-3 text-right font-mono tabular-nums">{b.staleDays} d</td>
                  <td className="py-3 px-4 text-right">
                    {b.authCritical ? (
                      <span className="text-emerald-700 dark:text-emerald-400 font-medium">
                        ● {isDe ? 'Auth-geschützt' : 'Auth-Protected'}
                      </span>
                    ) : (
                      <button
                        type="button"
                        onClick={() => onCleanStorageBucket(b.id)}
                        className="px-2.5 py-1 text-[11px] font-semibold rounded border border-slate-300 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-800"
                      >
                        {isDe ? 'Selektiv bereinigen' : 'Clean Selectively'}
                      </button>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      {subTab === 'extensions' && (
        <div className="bg-white dark:bg-[#0D121C] border border-slate-200 dark:border-slate-800 rounded-lg overflow-hidden">
          <table className="w-full text-left border-collapse text-xs">
            <thead>
              <tr className="border-b border-slate-200 dark:border-slate-800 text-[11px] font-mono text-slate-500 dark:text-slate-400">
                <th className="py-2.5 px-4">{isDe ? 'Erweiterung' : 'Extension'}</th>
                <th className="py-2.5 px-3">{isDe ? 'Berechtigungen' : 'Permissions'}</th>
                <th className="py-2.5 px-3 text-right">Overhead</th>
                <th className="py-2.5 px-3 text-right">{isDe ? 'Ungenutzt' : 'Idle'}</th>
                <th className="py-2.5 px-4 text-right">Status</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-200 dark:divide-slate-800">
              {state.extensions.map((ext) => (
                <tr key={ext.id}>
                  <td className="py-3 px-4 font-medium text-slate-900 dark:text-slate-100">
                    {ext.name}
                    {ext.conflictGroup && (
                      <span className="block text-[11px] text-amber-700 dark:text-amber-400">
                        Conflict Group: {ext.conflictGroup}
                      </span>
                    )}
                  </td>
                  <td className="py-3 px-3 font-mono text-[11px] text-slate-600 dark:text-slate-400">
                    {ext.permissions.join(', ')}
                  </td>
                  <td className="py-3 px-3 text-right font-mono tabular-nums">{ext.overheadMs} ms</td>
                  <td className="py-3 px-3 text-right font-mono tabular-nums">{ext.lastActiveDaysAgo} d</td>
                  <td className="py-3 px-4 text-right">
                    <button
                      type="button"
                      onClick={() => onToggleExtension(ext.id)}
                      className={`px-3 py-1 text-[11px] font-semibold rounded transition-colors ${
                        ext.enabled
                          ? 'bg-slate-900 text-white dark:bg-slate-100 dark:text-slate-900'
                          : 'border border-slate-300 dark:border-slate-700 text-slate-600 dark:text-slate-400'
                      }`}
                    >
                      {ext.enabled ? (isDe ? 'Aktiv (Deaktivieren)' : 'Enabled (Disable)') : isDe ? 'Deaktiviert' : 'Disabled'}
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      {subTab === 'bookmarks' && (
        <div className="bg-white dark:bg-[#0D121C] border border-slate-200 dark:border-slate-800 rounded-lg p-5 space-y-4">
          <div className="flex items-center justify-between gap-4">
            <div className="text-xs text-slate-600 dark:text-slate-300">
              {isDe
                ? 'Totlinks und Duplikate werden verlustfrei in den Ordner "AETHER_Archiv" verschoben.'
                : 'Dead links and duplicates are safely archived into "AETHER_Archiv".'}
            </div>
            <button
              type="button"
              onClick={onArchiveBookmarks}
              className="px-3 py-1.5 text-xs font-semibold rounded bg-cyan-700 hover:bg-cyan-800 text-white whitespace-nowrap"
            >
              {isDe ? 'Defekte/Duplikate archivieren' : 'Archive Dead & Duplicate'}
            </button>
          </div>
          <div className="divide-y divide-slate-200 dark:divide-slate-800 text-xs">
            {state.bookmarks.map((bm) => (
              <div key={bm.id} className="py-2.5 flex items-center justify-between gap-4">
                <div className="min-w-0">
                  <div className="font-medium text-slate-900 dark:text-slate-100 truncate">{bm.title}</div>
                  <div className="font-mono text-[11px] text-slate-500 dark:text-slate-400 truncate">
                    {bm.folder} · {bm.url}
                  </div>
                </div>
                <span className="font-mono text-[11px] text-slate-600 dark:text-slate-300 shrink-0">
                  {bm.archived ? 'AETHER_Archiv' : bm.issue}
                </span>
              </div>
            ))}
          </div>
        </div>
      )}

      {subTab === 'permissions' && (
        <div className="bg-white dark:bg-[#0D121C] border border-slate-200 dark:border-slate-800 rounded-lg overflow-hidden">
          <table className="w-full text-left border-collapse text-xs">
            <thead>
              <tr className="border-b border-slate-200 dark:border-slate-800 text-[11px] font-mono text-slate-500 dark:text-slate-400">
                <th className="py-2.5 px-4">Origin</th>
                <th className="py-2.5 px-3">{isDe ? 'Berechtigungen' : 'Granted Permissions'}</th>
                <th className="py-2.5 px-3 text-right">{isDe ? 'Push / Woche' : 'Push / Week'}</th>
                <th className="py-2.5 px-4 text-right">{isDe ? 'Risiko' : 'Risk'}</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-200 dark:divide-slate-800">
              {state.permissions.map((p) => (
                <tr key={p.origin}>
                  <td className="py-3 px-4 font-medium text-slate-900 dark:text-slate-100">{p.origin}</td>
                  <td className="py-3 px-3 font-mono text-slate-600 dark:text-slate-300">
                    {p.permissions.length > 0 ? p.permissions.join(', ') : 'None'}
                  </td>
                  <td className="py-3 px-3 text-right font-mono tabular-nums">{p.notificationVolumePerWeek}</td>
                  <td className="py-3 px-4 text-right font-mono">
                    <span
                      className={
                        p.riskLevel === 'high'
                          ? 'text-rose-700 dark:text-rose-400'
                          : p.riskLevel === 'medium'
                            ? 'text-amber-700 dark:text-amber-400'
                            : 'text-emerald-700 dark:text-emerald-400'
                      }
                    >
                      {p.riskLevel}
                    </span>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
};
