import React, { useMemo, useState } from 'react';
import { AlertTriangle, BookmarkPlus, Download, Lock, RotateCcw, ShieldAlert, ShieldCheck } from 'lucide-react';
import { getT } from '../core/i18n';
import { computeLedgerDiff, verifyLedgerIntegrity } from '../core/rollbackLedger';
import type { AppState } from '../core/schemas';

interface TimeMachineViewProps {
  state: AppState;
  onRollbackToTx: (txId: string) => void;
  onRemoveQuarantine: (origin: string) => void;
  onExportSignedState: () => void;
  onCreateManualCheckpoint: () => void;
  onSimulateTamper: () => void;
  onResealChain: () => Promise<void> | void;
  onInjectBreakageFault: () => void;
}

export const TimeMachineView: React.FC<TimeMachineViewProps> = ({
  state,
  onRollbackToTx,
  onRemoveQuarantine,
  onExportSignedState,
  onCreateManualCheckpoint,
  onSimulateTamper,
  onResealChain,
  onInjectBreakageFault,
}) => {
  const isDe = state.locale === 'de';
  const t = getT(state.locale);
  const [selectedTxId, setSelectedTxId] = useState<string | null>(
    state.transactions[state.transactions.length - 1]?.txId ?? null
  );
  const [chainReport, setChainReport] = useState<{
    valid: boolean;
    checkedCount: number;
    reason: string | null;
  } | null>(null);

  const selectedTx =
    state.transactions.find((tx) => tx.txId === selectedTxId) ??
    state.transactions[state.transactions.length - 1] ??
    null;

  const diffs = useMemo(() => {
    if (!selectedTx) return [];
    return computeLedgerDiff(selectedTx.preState, selectedTx.postState);
  }, [selectedTx]);

  const handleVerifyChain = async () => {
    const res = await verifyLedgerIntegrity(state.transactions);
    setChainReport({
      valid: res.valid,
      checkedCount: res.checkedCount,
      reason: res.reason,
    });
  };

  const handleReseal = async () => {
    await onResealChain();
    setChainReport({
      valid: true,
      checkedCount: state.transactions.length,
      reason: null,
    });
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4 pb-4 border-b border-slate-200 dark:border-slate-800">
        <div>
          <h1 className="text-xl font-bold tracking-tight text-slate-900 dark:text-slate-100">
            {isDe ? 'Time-Machine & SHA-256-Rollback-Ledger' : 'Time-Machine & SHA-256 Rollback Ledger'}
          </h1>
          <p className="text-xs text-slate-500 dark:text-slate-400 mt-1">
            {isDe
              ? 'Kryptografisch verkettete Transaktions-Historie ("Mini-Git für Browser-Zustände") mit 1-Klick-Wiederherstellung.'
              : 'Cryptographically hash-chained transaction history with 1-click snapshot restoration and Domain Quarantine.'}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={onCreateManualCheckpoint}
            className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-semibold rounded-md border border-slate-200 dark:border-slate-700 bg-white dark:bg-[#111827] hover:bg-slate-100 dark:hover:bg-slate-800 whitespace-nowrap"
          >
            <BookmarkPlus className="w-3.5 h-3.5 text-cyan-600 dark:text-cyan-400" />
            <span>{isDe ? 'Checkpoint erstellen' : 'Manual Checkpoint'}</span>
          </button>

          <button
            type="button"
            onClick={handleVerifyChain}
            className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-semibold rounded-md border border-slate-200 dark:border-slate-700 bg-white dark:bg-[#111827] hover:bg-slate-100 dark:hover:bg-slate-800 whitespace-nowrap"
          >
            <ShieldCheck className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400" />
            <span>{t.actions.verifyChain}</span>
          </button>

          <button
            type="button"
            onClick={onSimulateTamper}
            disabled={state.transactions.length === 0}
            className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-semibold rounded-md border border-amber-300 dark:border-amber-800 text-amber-800 dark:text-amber-300 hover:bg-amber-50 dark:hover:bg-amber-950/40 disabled:opacity-45 whitespace-nowrap"
          >
            <ShieldAlert className="w-3.5 h-3.5" />
            <span>{isDe ? 'Manipulation simulieren' : 'Simulate Tamper'}</span>
          </button>

          <button
            type="button"
            onClick={() => void handleReseal()}
            disabled={state.transactions.length === 0}
            className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-semibold rounded-md border border-cyan-300 dark:border-cyan-800 text-cyan-800 dark:text-cyan-300 hover:bg-cyan-50 dark:hover:bg-cyan-950/40 disabled:opacity-45 whitespace-nowrap"
          >
            <Lock className="w-3.5 h-3.5" />
            <span>{isDe ? 'Kette neu versiegeln' : 'Reseal Chain'}</span>
          </button>

          <button
            type="button"
            onClick={onInjectBreakageFault}
            className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-semibold rounded-md border border-rose-300 dark:border-rose-800 text-rose-700 dark:text-rose-300 hover:bg-rose-50 dark:hover:bg-rose-950/40 whitespace-nowrap"
          >
            <AlertTriangle className="w-3.5 h-3.5" />
            <span>{isDe ? 'Breakage-Fehler injizieren' : 'Inject Breakage Fault'}</span>
          </button>

          <button
            type="button"
            onClick={onExportSignedState}
            className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-semibold rounded-md bg-slate-900 dark:bg-slate-100 text-white dark:text-slate-900 hover:opacity-90 whitespace-nowrap"
          >
            <Download className="w-3.5 h-3.5" />
            <span>{isDe ? 'Ledger-Backup (.json)' : 'Ledger Backup (.json)'}</span>
          </button>
        </div>
      </div>

      {chainReport && (
        <div
          className={`p-3.5 rounded-md border text-xs font-mono flex flex-wrap items-center justify-between gap-2 ${
            chainReport.valid
              ? 'bg-emerald-50 dark:bg-emerald-950/30 border-emerald-300 dark:border-emerald-800 text-emerald-800 dark:text-emerald-300'
              : 'bg-rose-50 dark:bg-rose-950/30 border-rose-300 dark:border-rose-800 text-rose-800 dark:text-rose-300'
          }`}
        >
          <span>
            {chainReport.valid
              ? isDe
                ? `● SHA-256-Kette verifiziert: ${chainReport.checkedCount} Transaktions-Snapshot(s) integer.`
                : `● SHA-256 Chain Verified: ${chainReport.checkedCount} transaction snapshot(s) intact.`
              : isDe
                ? `■ Integritätsverletzung erkannt: ${chainReport.reason}`
                : `■ Chain Integrity Violation: ${chainReport.reason}`}
          </span>
          {!chainReport.valid && (
            <button
              type="button"
              onClick={() => void handleReseal()}
              className="px-2.5 py-1 rounded bg-rose-700 hover:bg-rose-800 text-white font-sans font-semibold text-[11px]"
            >
              {isDe ? 'Jetzt neu versiegeln' : 'Reseal Chain Now'}
            </button>
          )}
        </div>
      )}

      <div className="grid grid-cols-1 xl:grid-cols-3 gap-6">
        {/* Transaction History Timeline */}
        <section className="xl:col-span-2 bg-white dark:bg-[#0D121C] border border-slate-200 dark:border-slate-800 rounded-lg overflow-hidden">
          <div className="px-5 py-3.5 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between text-xs">
            <span className="font-semibold text-slate-900 dark:text-slate-100">
              {isDe ? 'Transaktions-Ledger' : 'Transaction Ledger'}
            </span>
            <span className="font-mono tabular-nums text-slate-500">
              {state.transactions.length} Snapshots
            </span>
          </div>

          {state.transactions.length === 0 ? (
            <div className="p-8 text-center text-xs text-slate-500 dark:text-slate-400">
              {isDe
                ? 'Noch keine Transaktionen protokolliert. Jede Fix-, Canary- oder Panic-Aktion erzeugt hier einen SHA-256-Snapshot.'
                : 'No transactions recorded yet. Every fix, canary, or panic action appends a SHA-256 snapshot here.'}
            </div>
          ) : (
            <div className="divide-y divide-slate-200 dark:divide-slate-800">
              {[...state.transactions].reverse().map((tx) => {
                const isSelected = selectedTx?.txId === tx.txId;
                return (
                  <div
                    key={tx.txId}
                    className={`p-4 flex flex-wrap items-center justify-between gap-3 transition-colors ${
                      isSelected ? 'bg-slate-50 dark:bg-slate-900/60' : ''
                    }`}
                  >
                    <button
                      type="button"
                      onClick={() => setSelectedTxId(tx.txId)}
                      className="text-left min-w-0 flex-1"
                    >
                      <div className="text-xs font-medium text-slate-900 dark:text-slate-100 truncate">
                        {tx.actionSummary}
                      </div>
                      <div className="text-[11px] font-mono tabular-nums text-slate-500 dark:text-slate-400 mt-1">
                        {tx.trigger} · {tx.status} · {new Date(tx.timestamp).toLocaleTimeString()} · SHA-256{' '}
                        {tx.sha256Hash.slice(0, 12)}…
                      </div>
                    </button>

                    <button
                      type="button"
                      onClick={() => onRollbackToTx(tx.txId)}
                      className="inline-flex items-center gap-1 px-2.5 py-1.5 text-[11px] font-semibold rounded border border-slate-300 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-800 whitespace-nowrap"
                    >
                      <RotateCcw className="w-3 h-3" />
                      <span>{t.actions.rollback}</span>
                    </button>
                  </div>
                );
              })}
            </div>
          )}
        </section>

        {/* Diff Viewer & Domain Quarantine */}
        <div className="space-y-4">
          <section className="p-5 bg-white dark:bg-[#0D121C] border border-slate-200 dark:border-slate-800 rounded-lg space-y-3">
            <h2 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
              {isDe ? 'Snapshot-Zustandsvergleich (Diff)' : 'Snapshot State Diff'}
            </h2>
            {selectedTx ? (
              <div className="space-y-3 text-xs">
                <div className="font-mono text-[11px] text-slate-500 dark:text-slate-400 break-all">
                  Hash: {selectedTx.sha256Hash}
                </div>
                {diffs.length === 0 ? (
                  <div className="text-slate-500 dark:text-slate-400">
                    {isDe ? 'Keine strukturellen State-Änderungen.' : 'No structural state changes.'}
                  </div>
                ) : (
                  <div className="space-y-2 font-mono text-[11px]">
                    {diffs.map((d) => (
                      <div
                        key={d.field}
                        className="p-2.5 bg-slate-50 dark:bg-[#111827] border border-slate-200 dark:border-slate-800 rounded"
                      >
                        <div className="font-semibold text-slate-800 dark:text-slate-200">{d.field}</div>
                        {d.added.map((a) => (
                          <div key={`add-${a}`} className="text-emerald-700 dark:text-emerald-400 break-all">
                            + {a}
                          </div>
                        ))}
                        {d.removed.map((r) => (
                          <div key={`rem-${r}`} className="text-rose-700 dark:text-rose-400 break-all">
                            - {r}
                          </div>
                        ))}
                      </div>
                    ))}
                  </div>
                )}
              </div>
            ) : (
              <p className="text-xs text-slate-500 dark:text-slate-400">
                {isDe ? 'Wählen Sie eine Transaktion für den Diff.' : 'Select a transaction to inspect diff.'}
              </p>
            )}
          </section>

          <section className="p-5 bg-white dark:bg-[#0D121C] border border-slate-200 dark:border-slate-800 rounded-lg space-y-3">
            <h2 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
              {isDe ? 'Domain-Quarantäne-Liste' : 'Domain Quarantine List'}
            </h2>
            {state.quarantineList.length === 0 ? (
              <p className="text-xs text-slate-500 dark:text-slate-400">
                {isDe
                  ? 'Keine Domains in Quarantäne. Auto-Rollbacks durch das Breakage-Oracle werden hier isoliert.'
                  : 'No quarantined domains. Breakage Oracle auto-rollbacks appear here.'}
              </p>
            ) : (
              <div className="divide-y divide-slate-200 dark:divide-slate-800 text-xs">
                {state.quarantineList.map((q) => (
                  <div key={`${q.origin}-${q.quarantinedAt}`} className="py-2.5 space-y-1">
                    <div className="flex items-center justify-between">
                      <span className="font-mono font-semibold text-rose-700 dark:text-rose-400">
                        {q.origin}
                      </span>
                      <button
                        type="button"
                        onClick={() => onRemoveQuarantine(q.origin)}
                        className="text-[11px] text-slate-500 hover:text-slate-900 dark:hover:text-slate-100"
                      >
                        {isDe ? 'Aufheben' : 'Release'}
                      </button>
                    </div>
                    <div className="text-[11px] text-slate-600 dark:text-slate-400">{q.reason}</div>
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
