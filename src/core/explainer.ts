import type { AuditFinding, Locale } from './schemas';

interface BuiltInLanguageModel {
  create?: (opts?: { systemPrompt?: string }) => Promise<{
    prompt: (text: string) => Promise<string>;
    destroy?: () => void;
  }>;
}

export async function explainFindingPlain(
  finding: AuditFinding,
  locale: Locale
): Promise<{ text: string; source: 'chrome_builtin_ai' | 'deterministic_local' }> {
  const aiGlobal = globalThis as unknown as { LanguageModel?: BuiltInLanguageModel };
  if (typeof aiGlobal.LanguageModel?.create === 'function') {
    try {
      const session = await aiGlobal.LanguageModel.create({
        systemPrompt:
          locale === 'de'
            ? 'Erkläre diesen Browser-Telemetrie-Fund präzise in 2 Sätzen auf Deutsch ohne Fachjargon.'
            : 'Explain this browser telemetry finding concisely in 2 plain English sentences.',
      });
      const response = await session.prompt(
        `Category: ${finding.category}, Classification: ${finding.classification}, Evidence: ${finding.evidence}, Action: ${finding.recommendedAction?.dryRunSummary ?? 'None'}`
      );
      session.destroy?.();
      if (response && response.trim().length > 12) {
        return { text: response.trim(), source: 'chrome_builtin_ai' };
      }
    } catch {
      // Fallback to deterministic local explainer
    }
  }

  if (locale === 'en') {
    const classDesc: Record<AuditFinding['classification'], string> = {
      essential: 'Essential first-party component required for core rendering or authentication.',
      mixed: 'Dual-purpose resource (Duumviri principle): carries both functional UI code and tracking telemetry. Surgical parameter/header sanitization preserves page behavior.',
      conditional: 'Context-dependent resource: safe to archive, discard, or disable when inactive or duplicated.',
      redundant_or_broken: 'Verified bloat, error loop, or covert fingerprinting script with high Main-Thread or bandwidth cost and zero functional necessity.',
    };
    return {
      source: 'deterministic_local',
      text: `${classDesc[finding.classification]} Measured impact: ${finding.metrics.loafBlockingMs} ms LoAF blocking, ${(finding.metrics.transferBytes / 1024).toFixed(0)} KB transfer (${finding.metrics.swdmCo2Grams.toFixed(3)} gCO2e).`,
    };
  }

  return {
    source: 'deterministic_local',
    text: `${finding.explanationPlain} Gemessene Last: ${finding.metrics.loafBlockingMs} ms LoAF-Blockierung, ${(finding.metrics.transferBytes / 1024).toFixed(0)} KB Transfer (${finding.metrics.swdmCo2Grams.toFixed(3)} gCO2e).`,
  };
}
