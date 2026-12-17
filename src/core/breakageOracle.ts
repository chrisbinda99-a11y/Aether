import type { BreakageReport, BreakageSignals, QuarantineEntry } from './schemas';

export const BREAKAGE_WARN_THRESHOLD = 35;
export const BREAKAGE_ROLLBACK_THRESHOLD = 65;

/**
 * Differential Breakage Oracle inspired by "Blocked or Broken?" (Smith et al., PoPETs 2022).
 * Evaluates pre-fix vs. post-fix runtime invariants to trigger deterministic auto-rollbacks.
 */
export function evaluateBreakageOracle(params: {
  tabId: number;
  origin: string;
  txId: string;
  signals: BreakageSignals;
  timestamp?: number;
}): BreakageReport {
  const { signals } = params;
  let score = 0;

  if (signals.firstPartyFailure) {
    score += 75;
  }
  score += Math.min(35, Math.max(0, signals.jsErrorsDelta) * 12);
  score += Math.min(30, Math.max(0, signals.networkErrorsDelta) * 10);
  score += Math.min(45, Math.max(0, signals.visibleTextDropRatio) * 100);
  score += Math.min(20, Math.max(0, signals.brokenImagesDelta) * 6);

  const riskScore = Math.min(100, Math.round(score));
  let decision: BreakageReport['decision'] = 'pass';

  if (riskScore >= BREAKAGE_ROLLBACK_THRESHOLD || signals.firstPartyFailure || signals.visibleTextDropRatio > 0.4) {
    decision = 'auto_rollback';
  } else if (riskScore >= BREAKAGE_WARN_THRESHOLD) {
    decision = 'warn';
  }

  return {
    tabId: params.tabId,
    origin: params.origin,
    txId: params.txId,
    riskScore,
    signals,
    decision,
    timestamp: params.timestamp ?? Date.now(),
  };
}

export function addDomainQuarantine(
  quarantineList: QuarantineEntry[],
  entry: QuarantineEntry
): QuarantineEntry[] {
  const filtered = quarantineList.filter(
    (q) => !(q.origin === entry.origin && q.ruleId === entry.ruleId)
  );
  return [entry, ...filtered];
}
