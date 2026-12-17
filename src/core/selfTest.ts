import { createInitialDataset, createInitialLedgerState } from './auditEngine';
import { finalizeCanaryWithOracle, simulateDryRun, startCanaryFix } from './fixerEngine';
import {
  executePanicCircuitBreaker,
  verifyLedgerIntegrity,
} from './rollbackLedger';
import type { AppState, SelfTestAssertion } from './schemas';

export async function runLabSelfTestSuite(): Promise<SelfTestAssertion[]> {
  const results: SelfTestAssertion[] = [];

  const baseDataset = createInitialDataset();
  let testState: AppState = {
    version: 1,
    locale: 'de',
    theme: 'dark',
    onboardingCompleted: true,
    panicModeActive: false,
    lastPanicLatencyMs: null,
    deepCoverageEnabled: false,
    greenHosting: true,
    returnVisitorRatio: 0.25,
    scheduler: {
      autoMode: false,
      profile: 'balanced',
      interval: 'daily',
      maxTabsThreshold: 12,
      maxBloatMbThreshold: 50,
      canaryWindowSeconds: 30,
      notificationsEnabled: true,
      lastRunAt: null,
    },
    ledgerState: createInitialLedgerState(),
    transactions: [],
    activeCanaries: [],
    quarantineList: [],
    abBenchmarks: [],
    eventLogs: [],
    ...baseDataset,
  };

  // Test 1 & 2: Dry-Run + 2PC Canary -> Dynamic Rule Promotion + SHA-256 Chain
  const t2Start = performance.now();
  const dryRun = simulateDryRun(testState, 'f_nw_loaf_adbid');
  const canaryRun = await startCanaryFix(testState, 'f_nw_loaf_adbid');
  let commitDecision = 'none';
  if (canaryRun.tx && canaryRun.canary) {
    testState = canaryRun.nextState;
    const finalized = await finalizeCanaryWithOracle(testState, canaryRun.tx.txId, {
      jsErrorsDelta: 0,
      networkErrorsDelta: 0,
      visibleTextDropRatio: 0.02,
      brokenImagesDelta: 0,
      firstPartyFailure: false,
    });
    testState = finalized.nextState;
    commitDecision = finalized.decision;
  }
  const hasCommittedRule = testState.ledgerState.dynamicRules.some(
    (r) => r.id === 1001 && r.phase === 'committed' && r.enabled
  );
  const t2Duration = Number((performance.now() - t2Start).toFixed(2));
  results.push({
    id: 'test_2pc_canary',
    name: 'Dry-Run & 2PC Canary → Committed Rule Transition',
    passed: Boolean(dryRun && dryRun.dnrRulePreview && commitDecision === 'pass' && hasCommittedRule),
    durationMs: t2Duration,
    details: hasCommittedRule
      ? `Dry-Run generated rule #1001; Canary promoted to committed state (Oracle decision=${commitDecision}).`
      : 'Failed to promote Canary rule to committed dynamic rule.',
  });

  // Test 3: Simulated Breakage Oracle -> Watchdog Auto-Rollback & Domain Quarantine
  const t3Start = performance.now();
  const canaryFailRun = await startCanaryFix(testState, 'f_nw_fp_canvas');
  let rollbackDecision = 'none';
  if (canaryFailRun.tx && canaryFailRun.canary) {
    testState = canaryFailRun.nextState;
    const oracleResult = await finalizeCanaryWithOracle(testState, canaryFailRun.tx.txId, {
      jsErrorsDelta: 4,
      networkErrorsDelta: 2,
      visibleTextDropRatio: 0.48,
      brokenImagesDelta: 3,
      firstPartyFailure: true,
    });
    testState = oracleResult.nextState;
    rollbackDecision = oracleResult.decision;
  }
  const quarantined = testState.quarantineList.some((q) => q.origin === 'news-wire.example');
  const ruleRemoved = !testState.ledgerState.dynamicRules.some((r) => r.id === 1003);
  const t3Duration = Number((performance.now() - t3Start).toFixed(2));
  results.push({
    id: 'test_breakage_oracle',
    name: 'Breakage Oracle Watchdog Auto-Rollback & Quarantine',
    passed: rollbackDecision === 'auto_rollback' && quarantined && ruleRemoved,
    durationMs: t3Duration,
    details:
      rollbackDecision === 'auto_rollback' && quarantined && ruleRemoved
        ? 'Oracle detected 48% text drop + 1P failure, rolled back rule #1003, and quarantined news-wire.example.'
        : 'Watchdog did not roll back or quarantine the domain as expected.',
  });

  // Test 1 (after ledger mutations): SHA-256 Hash-Chain Integrity & Tamper Check
  const t1Start = performance.now();
  const integrityValid = await verifyLedgerIntegrity(testState.transactions);
  const tampered = testState.transactions.map((t, idx) =>
    idx === 0 ? { ...t, actionSummary: 'TAMPERED_PAYLOAD' } : t
  );
  const integrityTampered = await verifyLedgerIntegrity(tampered);
  const t1Duration = Number((performance.now() - t1Start).toFixed(2));
  results.push({
    id: 'test_hash_chain',
    name: 'SHA-256 Rollback Ledger Hash-Chain Integrity',
    passed: integrityValid.valid && !integrityTampered.valid && integrityValid.checkedCount >= 3,
    durationMs: t1Duration,
    details: `Verified ${integrityValid.checkedCount} chained snapshots; tamper detection rejected modified payload (${integrityTampered.reason ?? 'ok'}).`,
  });

  // Test 4: Panic Circuit Breaker Latency (< 200ms)
  const panicRes = await executePanicCircuitBreaker({
    currentState: testState.ledgerState,
    transactions: testState.transactions,
    originScope: 'news-wire.example',
  });
  const allPaused = panicRes.nextState.dynamicRules
    .filter((r) => r.origin === 'news-wire.example')
    .every((r) => !r.enabled && r.phase === 'paused');

  results.push({
    id: 'test_panic_latency',
    name: 'Emergency Panic Circuit Breaker (< 200 ms)',
    passed: panicRes.latencyMs < 200 && allPaused && panicRes.pausedRuleCount >= 1,
    durationMs: panicRes.latencyMs,
    details: `Paused ${panicRes.pausedRuleCount} active rule(s) and whitelisted origin in ${panicRes.latencyMs} ms.`,
  });

  return results;
}
