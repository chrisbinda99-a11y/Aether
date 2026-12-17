import React, { useState } from 'react';
import { AlertTriangle, ShieldAlert, X } from 'lucide-react';
import type { DryRunPreview } from '../core/fixerEngine';
import { getT } from '../core/i18n';
import type { Locale } from '../core/schemas';

interface DryRunModalProps {
  preview: DryRunPreview | null;
  locale: Locale;
  onClose: () => void;
  onConfirmExecute: (findingId: string, bypassSafeDomain: boolean) => void;
}

export const DryRunModal: React.FC<DryRunModalProps> = ({
  preview,
  locale,
  onClose,
  onConfirmExecute,
}) => {
  const [confirmIrreversible, setConfirmIrreversible] = useState(false);
  const [overrideSafeDomain, setOverrideSafeDomain] = useState(false);

  if (!preview) return null;

  const isDe = locale === 'de';
  const t = getT(locale);
  const blocked = preview.blockedBySafeDomain && !overrideSafeDomain;
  const needsIrreversibleCheck = preview.requiresIrreversibleConfirm && !confirmIrreversible;

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="dryrun-modal-title"
    >
      <div className="fixed inset-0 bg-slate-950/60" onClick={onClose} aria-hidden="true" />
      <div className="relative z-10 w-full max-w-xl bg-white dark:bg-[#0D121C] border border-slate-200 dark:border-slate-800 rounded-lg p-6 space-y-4">
        <div className="flex items-start justify-between gap-4">
          <div>
            <h2
              id="dryrun-modal-title"
              className="text-base font-bold text-slate-900 dark:text-slate-100"
            >
              {isDe ? 'Dry-Run-Simulator & 2PC-Canary-Vorschau' : 'Dry-Run Simulator & 2PC Canary Preview'}
            </h2>
            <p className="text-xs font-mono text-slate-500 dark:text-slate-400 mt-0.5">
              {preview.finding.origin} · {preview.finding.recommendedAction?.type}
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label={isDe ? 'Schließen' : 'Close'}
            className="p-1 text-slate-500 hover:text-slate-900 dark:hover:text-slate-100"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <p className="text-xs text-slate-700 dark:text-slate-300 leading-relaxed">
          {preview.summary}
        </p>

        {/* Estimated Savings */}
        <div className="grid grid-cols-3 gap-3 text-xs">
          <div className="p-3 bg-slate-50 dark:bg-[#111827] border border-slate-200 dark:border-slate-800 rounded">
            <div className="text-slate-500 dark:text-slate-400">LoAF</div>
            <div className="mt-1 font-mono tabular-nums font-semibold text-emerald-700 dark:text-emerald-400">
              -{preview.estimatedSavedMs} ms
            </div>
          </div>
          <div className="p-3 bg-slate-50 dark:bg-[#111827] border border-slate-200 dark:border-slate-800 rounded">
            <div className="text-slate-500 dark:text-slate-400">Transfer</div>
            <div className="mt-1 font-mono tabular-nums font-semibold text-emerald-700 dark:text-emerald-400">
              -{preview.estimatedSavedMb} MB
            </div>
          </div>
          <div className="p-3 bg-slate-50 dark:bg-[#111827] border border-slate-200 dark:border-slate-800 rounded">
            <div className="text-slate-500 dark:text-slate-400">SWDM v4</div>
            <div className="mt-1 font-mono tabular-nums font-semibold text-emerald-700 dark:text-emerald-400">
              -{preview.estimatedSavedCo2Grams} gCO2e
            </div>
          </div>
        </div>

        {/* Generated DNR Rule Draft */}
        {preview.dnrRulePreview && (
          <div className="space-y-1">
            <div className="text-[11px] font-semibold text-slate-600 dark:text-slate-400">
              {isDe ? 'Generierte declarativeNetRequest-Regel (Phase 1 Session Canary):' : 'Generated declarativeNetRequest Rule (Phase 1 Session Canary):'}
            </div>
            <pre className="p-3 bg-slate-50 dark:bg-[#07090E] border border-slate-200 dark:border-slate-800 rounded text-[11px] font-mono text-slate-800 dark:text-slate-200 overflow-x-auto max-h-40">
              {JSON.stringify(preview.dnrRulePreview, null, 2)}
            </pre>
          </div>
        )}

        {/* Safe-Domain Warning */}
        {preview.blockedBySafeDomain && (
          <div className="p-3 bg-amber-50 dark:bg-amber-950/30 border border-amber-300 dark:border-amber-800 rounded text-xs space-y-2">
            <div className="flex items-center gap-2 font-semibold text-amber-800 dark:text-amber-300">
              <ShieldAlert className="w-4 h-4 shrink-0" />
              <span>
                {isDe ? 'Safe-Domain-Schutzschicht aktiv:' : 'Safe-Domain Protection Active:'}{' '}
                {preview.safeDomainReasons.join(', ')}
              </span>
            </div>
            <label className="inline-flex items-center gap-2 cursor-pointer text-amber-900 dark:text-amber-200">
              <input
                type="checkbox"
                checked={overrideSafeDomain}
                onChange={(e) => setOverrideSafeDomain(e.target.checked)}
              />
              <span>{isDe ? 'Schutzschicht bewusst überschreiben' : 'Explicitly override Safe-Domain guard'}</span>
            </label>
          </div>
        )}

        {/* Reversibility Check */}
        <div
          className={`p-3 rounded border text-xs ${
            preview.reversible
              ? 'bg-slate-50 dark:bg-[#111827] border-slate-200 dark:border-slate-800 text-slate-700 dark:text-slate-300'
              : 'bg-rose-50 dark:bg-rose-950/30 border-rose-300 dark:border-rose-800 text-rose-800 dark:text-rose-200'
          }`}
        >
          {preview.reversible ? (
            <span>
              ● {isDe ? '100% reversibel über SHA-256 Rollback-Ledger & Canary-Watchdog.' : '100% reversible via SHA-256 Rollback Ledger & Canary Watchdog.'}
            </span>
          ) : (
            <div className="space-y-2">
              <div className="flex items-center gap-2 font-semibold">
                <AlertTriangle className="w-4 h-4 shrink-0" />
                <span>
                  {isDe
                    ? 'Nicht reversibel: Gelöschte Cookies/Storage können nicht wiederhergestellt werden.'
                    : 'Not reversible: deleted cookies/storage cannot be restored.'}
                </span>
              </div>
              <label className="inline-flex items-center gap-2 cursor-pointer">
                <input
                  type="checkbox"
                  checked={confirmIrreversible}
                  onChange={(e) => setConfirmIrreversible(e.target.checked)}
                />
                <span>
                  {isDe ? 'Dauerhafte Bereinigung bestätigen' : 'Confirm permanent cleanup'}
                </span>
              </label>
            </div>
          )}
        </div>

        <div className="flex items-center justify-end gap-2 pt-2">
          <button
            type="button"
            onClick={onClose}
            className="px-3.5 py-2 text-xs font-medium rounded border border-slate-300 dark:border-slate-700 text-slate-700 dark:text-slate-300"
          >
            {isDe ? 'Abbrechen' : 'Cancel'}
          </button>
          <button
            type="button"
            disabled={blocked || needsIrreversibleCheck}
            onClick={() => onConfirmExecute(preview.finding.id, overrideSafeDomain)}
            className="px-4 py-2 text-xs font-semibold rounded bg-cyan-700 hover:bg-cyan-800 text-white disabled:opacity-40 transition-colors"
          >
            {preview.dnrRulePreview
              ? t.actions.confirmApply
              : isDe
                ? 'Aktion ausführen'
                : 'Execute Action'}
          </button>
        </div>
      </div>
    </div>
  );
};
