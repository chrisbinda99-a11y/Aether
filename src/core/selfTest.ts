import { createInitialDataset, createInitialLedgerState } from './auditEngine';
import { finalizeCanaryWithOracle, runAbScientificBenchmark, simulateDryRun, startCanaryFix } from './fixerEngine';
import {
  executePanicCircuitBreaker,
  resealLedgerChain,
  sha256Hex,
  sha256PureHex,
  verifyLedgerIntegrity,
} from './rollbackLedger';
import type { AppState, SelfTestAssertion } from './schemas';
import { BYTES_PER_GB, calculateSwdmV4 } from './swdm';

const NIST_ABC_SHA256 =
  'ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad';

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
    prePanicSnapshot: null,
    deepCoverageEnabled: false,
    greenHosting: true,
    returnVisitorRatio: 0.25,
    dataCacheRatio: 0.02,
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

  // Test 1: Dry-Run + 2PC Canary -> Dynamic Rule Promotion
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

  // Test 2: Simulated Breakage Oracle -> Watchdog Auto-Rollback & Domain Quarantine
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

  // Test 3: NIST FIPS 180-4 SHA-256 Vector + Hash-Chain Integrity & Deep Tamper Check + Reseal
  const t1Start = performance.now();
  const webCryptoAbc = await sha256Hex('abc');
  const pureAbc = sha256PureHex('abc');
  const nistOk = webCryptoAbc === NIST_ABC_SHA256 && pureAbc === NIST_ABC_SHA256;

  const integrityValid = await verifyLedgerIntegrity(testState.transactions);
  const tamperedSummary = testState.transactions.map((t, idx) =>
    idx === 0 ? { ...t, actionSummary: 'TAMPERED_PAYLOAD' } : t
  );
  const tamperedDeep = testState.transactions.map((t, idx) =>
    idx === 0
      ? {
          ...t,
          postState: {
            ...t.postState,
            whitelists: [...t.postState.whitelists, 'evil-injected.example'],
          },
        }
      : t
  );
  const integrityTampered = await verifyLedgerIntegrity(tamperedSummary);
  const integrityDeepTampered = await verifyLedgerIntegrity(tamperedDeep);
  const resealed = await resealLedgerChain(tamperedSummary);
  const resealedValid = await verifyLedgerIntegrity(resealed);
  const t1Duration = Number((performance.now() - t1Start).toFixed(2));

  results.push({
    id: 'test_hash_chain',
    name: 'FIPS 180-4 SHA-256 ("abc") & Rollback Ledger Integrity',
    passed:
      nistOk &&
      integrityValid.valid &&
      !integrityTampered.valid &&
      !integrityDeepTampered.valid &&
      resealedValid.valid &&
      integrityValid.checkedCount >= 3,
    durationMs: t1Duration,
    details: `NIST "abc" verified (${pureAbc.slice(0, 12)}…); ${integrityValid.checkedCount} snapshots valid; shallow & deep postState tampers caught; reseal restored chain.`,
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

  // Test 5: SWDM v4 Analytical Invariants & Exact Welch t-Test
  const t5Start = performance.now();
  const swdmBase = calculateSwdmV4(BYTES_PER_GB, { greenHosting: false, returnVisitorRatio: 0 });
  const swdmGreen = calculateSwdmV4(BYTES_PER_GB, { greenHosting: true, returnVisitorRatio: 0 });
  const swdmOk =
    Math.abs(swdmBase.co2Grams - 148.2) < 0.001 &&
    Math.abs(swdmGreen.co2Grams - 121.03) < 0.001;
  const bench = runAbScientificBenchmark(testState, 'news-wire.example', { seed: 4242 });
  const welchOk =
    bench.degreesOfFreedom > 10 &&
    Number.isFinite(bench.cohensD) &&
    Number.isFinite(bench.hedgesG) &&
    bench.ci95Upper >= bench.ci95Lower &&
    bench.significant;
  const t5Duration = Number((performance.now() - t5Start).toFixed(2));

  results.push({
    id: 'test_swdm_welch',
    name: 'SWDM v4 Vectors (148.200 / 121.030 g) & Welch t-Test',
    passed: swdmOk && welchOk,
    durationMs: t5Duration,
    details: `1 GB CO2e: ${swdmBase.co2Grams.toFixed(3)} g (g=0) / ${swdmGreen.co2Grams.toFixed(3)} g (g=1); Welch df=${bench.degreesOfFreedom}, d=${bench.cohensD}, p=${bench.pValue}.`,
  });

  return results;
}
