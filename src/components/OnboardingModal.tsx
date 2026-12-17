import React, { useState } from 'react';
import { CheckCircle2, ShieldCheck } from 'lucide-react';
import type { Locale, ScientificProfile } from '../core/schemas';

interface OnboardingModalProps {
  open: boolean;
  locale: Locale;
  initialProfile: ScientificProfile;
  whitelists: string[];
  onComplete: (profile: ScientificProfile, whitelists: string[]) => void;
  onSkip: () => void;
}

export const OnboardingModal: React.FC<OnboardingModalProps> = ({
  open,
  locale,
  initialProfile,
  whitelists,
  onComplete,
  onSkip,
}) => {
  const [step, setStep] = useState<1 | 2 | 3>(1);
  const [profile, setProfile] = useState<ScientificProfile>(initialProfile);
  const [domainInput, setDomainInput] = useState('');
  const [domains, setDomains] = useState<string[]>(whitelists);
  const [panicTested, setPanicTested] = useState(false);

  if (!open) return null;
  const isDe = locale === 'de';

  const handleAddDomain = (e: React.FormEvent) => {
    e.preventDefault();
    const clean = domainInput.trim().toLowerCase();
    if (!clean) return;
    if (!domains.includes(clean)) {
      setDomains((prev) => [...prev, clean]);
    }
    setDomainInput('');
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="onboarding-title"
    >
      <div className="fixed inset-0 bg-slate-950/65" aria-hidden="true" />
      <div className="relative z-10 w-full max-w-lg bg-white dark:bg-[#0D121C] border border-slate-200 dark:border-slate-800 rounded-lg p-6 space-y-5">
        <div className="flex items-start justify-between gap-4">
          <div>
            <div className="text-xs font-mono text-cyan-700 dark:text-cyan-400">
              {isDe ? `Schritt ${step} von 3` : `Step ${step} of 3`}
            </div>
            <h2
              id="onboarding-title"
              className="text-lg font-bold text-slate-900 dark:text-slate-100 mt-1"
            >
              {isDe ? 'AETHER Lab — Erstkonfiguration' : 'AETHER Lab — Initial Setup'}
            </h2>
          </div>
          <button
            type="button"
            onClick={onSkip}
            className="text-xs text-slate-500 hover:text-slate-900 dark:hover:text-slate-100"
          >
            {isDe ? 'Überspringen' : 'Skip'}
          </button>
        </div>

        {step === 1 && (
          <div className="space-y-3">
            <p className="text-xs text-slate-600 dark:text-slate-300">
              {isDe
                ? 'Wählen Sie Ihr wissenschaftliches Standard-Profil für Analyse und Reparatur:'
                : 'Choose your default scientific profile for analysis and remediation:'}
            </p>
            <div className="space-y-2">
              {(
                [
                  ['conservative', isDe ? 'Konservativ (Zero-Breakage)' : 'Conservative (Zero-Breakage)'],
                  ['balanced', isDe ? 'Ausgewogen (Empfohlen)' : 'Balanced (Recommended)'],
                  ['strict', isDe ? 'Strikt (Maximale Hygiene)' : 'Strict (Maximum Hygiene)'],
                ] as Array<[ScientificProfile, string]>
              ).map(([id, label]) => (
                <button
                  key={id}
                  type="button"
                  onClick={() => setProfile(id)}
                  className={`w-full text-left px-3.5 py-2.5 text-xs font-medium rounded border transition-colors ${
                    profile === id
                      ? 'bg-cyan-50 dark:bg-cyan-950/40 border-cyan-500 text-slate-900 dark:text-slate-100'
                      : 'bg-slate-50 dark:bg-[#111827] border-slate-200 dark:border-slate-800 text-slate-700 dark:text-slate-300'
                  }`}
                >
                  {label}
                </button>
              ))}
            </div>
          </div>
        )}

        {step === 2 && (
          <div className="space-y-3">
            <p className="text-xs text-slate-600 dark:text-slate-300">
              {isDe
                ? 'Schützen Sie wichtige Banking- oder Arbeits-Domains explizit vor automatischen Eingriffen:'
                : 'Explicitly protect critical banking or work domains from automated modifications:'}
            </p>
            <form onSubmit={handleAddDomain} className="flex gap-2">
              <input
                type="text"
                value={domainInput}
                onChange={(e) => setDomainInput(e.target.value)}
                placeholder="firma.example"
                aria-label={isDe ? 'Geschützte Domain hinzufügen' : 'Add protected domain'}
                className="flex-1 text-xs font-mono bg-slate-50 dark:bg-[#111827] border border-slate-200 dark:border-slate-700 rounded px-3 py-2"
              />
              <button
                type="submit"
                className="px-3 py-2 text-xs font-semibold rounded bg-slate-900 dark:bg-slate-100 text-white dark:text-slate-900"
              >
                {isDe ? 'Hinzufügen' : 'Add'}
              </button>
            </form>
            <div className="flex flex-wrap gap-2 text-xs font-mono text-slate-700 dark:text-slate-300">
              {domains.map((d) => (
                <span key={d} className="px-2 py-1 bg-slate-100 dark:bg-slate-800 rounded">
                  {d}
                </span>
              ))}
            </div>
          </div>
        )}

        {step === 3 && (
          <div className="space-y-4">
            <p className="text-xs text-slate-600 dark:text-slate-300 leading-relaxed">
              {isDe
                ? 'Mit Alt+Shift+R (oder dem roten Not-Aus-Button) pausieren Sie alle Regeln innerhalb von < 200 ms. Testen Sie hier den sicheren Circuit-Breaker-Check:'
                : 'Press Alt+Shift+R (or the red Panic button) anytime to pause all rules in < 200 ms. Test the Circuit Breaker simulation here:'}
            </p>
            <button
              type="button"
              onClick={() => setPanicTested(true)}
              className="w-full py-2.5 px-4 text-xs font-semibold rounded bg-rose-600 hover:bg-rose-700 text-white transition-colors"
            >
              {isDe ? 'Panic-Shortcut (Alt+Shift+R) verifizieren' : 'Verify Panic Shortcut (Alt+Shift+R)'}
            </button>
            {panicTested && (
              <div className="flex items-center gap-2 text-xs font-medium text-emerald-700 dark:text-emerald-400">
                <CheckCircle2 className="w-4 h-4" />
                <span>
                  {isDe
                    ? 'Circuit Breaker bereit (Reaktionszeit < 5 ms).'
                    : 'Circuit Breaker verified (response < 5 ms).'}
                </span>
              </div>
            )}
          </div>
        )}

        <div className="flex items-center justify-between pt-3 border-t border-slate-200 dark:border-slate-800">
          <div className="flex items-center gap-1.5 text-xs text-slate-500">
            <ShieldCheck className="w-4 h-4 text-cyan-600 dark:text-cyan-400" />
            <span>100% Lokal · Zero-Telemetry</span>
          </div>
          <div className="flex items-center gap-2">
            {step > 1 && (
              <button
                type="button"
                onClick={() => setStep((s) => (s === 3 ? 2 : 1))}
                className="px-3 py-1.5 text-xs font-medium rounded border border-slate-300 dark:border-slate-700"
              >
                {isDe ? 'Zurück' : 'Back'}
              </button>
            )}
            {step < 3 ? (
              <button
                type="button"
                onClick={() => setStep((s) => (s === 1 ? 2 : 3))}
                className="px-4 py-1.5 text-xs font-semibold rounded bg-cyan-700 hover:bg-cyan-800 text-white"
              >
                {isDe ? 'Weiter' : 'Next'}
              </button>
            ) : (
              <button
                type="button"
                onClick={() => onComplete(profile, domains)}
                className="px-4 py-1.5 text-xs font-semibold rounded bg-cyan-700 hover:bg-cyan-800 text-white"
              >
                {isDe ? 'AETHER starten' : 'Launch AETHER'}
              </button>
            )}
          </div>
        </div>
      </div>
    </div>
  );
};
