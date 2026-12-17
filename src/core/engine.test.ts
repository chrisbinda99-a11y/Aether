import assert from 'node:assert/strict';
import test from 'node:test';
import { buildWebGraphForOrigin, createInitialDataset, createInitialLedgerState } from './auditEngine';
import { evaluateBreakageOracle } from './breakageOracle';
import {
  finalizeCanaryWithOracle,
  runAbScientificBenchmark,
  simulateDryRun,
  startCanaryFix,
} from './fixerEngine';
import { buildUncompressedZip, generateMv3ExtensionFiles } from './mv3Bundle';
import {
  computeLedgerDiff,
  createTransactionSnapshot,
  executePanicCircuitBreaker,
  resealLedgerChain,
  verifyLedgerIntegrity,
} from './rollbackLedger';
import { checkSafeDomainProtection } from './safeDomains';
import type { AppState } from './schemas';
import { runLabSelfTestSuite } from './selfTest';
import { calculateSwdmV4, computeGlobalHealthIndex } from './swdm';

function createTestAppState(): AppState {
  const dataset = createInitialDataset();
  return {
    version: 1,
    locale: 'de',
    theme: 'dark',
    onboardingCompleted: true,
    panicModeActive: false,
    lastPanicLatencyMs: null,
    deepCoverageEnabled: false,
    greenHosting: false,
    returnVisitorRatio: 0,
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
    ...dataset,
  };
}

test('SWDM v4 computes energy, 4-segment carbon breakdown, and green hosting savings accurately', () => {
  const oneGb = 1024 * 1024 * 1024;
  const metrics = calculateSwdmV4(oneGb);
  assert.equal(Number(metrics.energyKwh.toFixed(2)), 0.3);
  assert.equal(Number(metrics.co2Grams.toFixed(1)), 148.2);
  assert.ok(metrics.segments.opDcGrams > 0);
  assert.ok(metrics.segments.embodiedGrams > 0);

  const greenMetrics = calculateSwdmV4(oneGb, { greenHosting: true });
  assert.equal(greenMetrics.segments.opDcGrams, 0);
  assert.ok(greenMetrics.co2Grams < metrics.co2Grams);
});

test('Safe-Domain protection blocks automated mutations on banking and dirty-form tabs', () => {
  const state = createTestAppState();
  const bankTab = state.tabs.find((t) => t.origin === 'sparkasse.de');
  const result = checkSafeDomainProtection(
    'sparkasse.de',
    state.ledgerState.whitelists,
    state.ledgerState.domainPolicies,
    bankTab
  );
  assert.equal(result.protected, true);
  assert.ok(result.reasons.includes('whitelisted'));
  assert.ok(result.reasons.includes('auth_or_banking_pattern'));
  assert.ok(result.reasons.includes('pinned_tab'));
  assert.ok(result.reasons.includes('dirty_form'));
});

test('Breakage Oracle detects 1P failure and visible text collapse for auto-rollback', () => {
  const report = evaluateBreakageOracle({
    tabId: 101,
    origin: 'news-wire.example',
    txId: 'tx_test',
    signals: {
      jsErrorsDelta: 3,
      networkErrorsDelta: 2,
      visibleTextDropRatio: 0.45,
      brokenImagesDelta: 2,
      firstPartyFailure: true,
    },
  });
  assert.equal(report.decision, 'auto_rollback');
  assert.ok(report.riskScore >= 65);
});

test('SHA-256 Rollback Ledger creates verifiable hash chains and detects tampering', async () => {
  const pre = createInitialLedgerState();
  const post = createInitialLedgerState();
  post.whitelists.push('example.org');

  const tx1 = await createTransactionSnapshot({
    parentTxId: null,
    trigger: 'manual',
    actionSummary: 'Add example.org to whitelist',
    origin: 'example.org',
    reversible: true,
    preState: pre,
    postState: post,
    status: 'committed',
  });

  const post2 = { ...post, blacklists: ['bad.tracker'] };
  const tx2 = await createTransactionSnapshot({
    parentTxId: tx1.txId,
    trigger: 'manual',
    actionSummary: 'Add bad.tracker to blacklist',
    origin: 'example.org',
    reversible: true,
    preState: post,
    postState: post2,
    status: 'committed',
  });

  const valid = await verifyLedgerIntegrity([tx1, tx2]);
  assert.equal(valid.valid, true);
  assert.equal(valid.checkedCount, 2);

  const tamperedTx = { ...tx1, actionSummary: 'tampered [TAMPERED_BIT]' };
  const tamperedCheck = await verifyLedgerIntegrity([tamperedTx, tx2]);
  assert.equal(tamperedCheck.valid, false);
  assert.equal(tamperedCheck.brokenTxId, tx1.txId);

  const resealed = await resealLedgerChain([tamperedTx, tx2]);
  const resealedCheck = await verifyLedgerIntegrity(resealed);
  assert.equal(resealedCheck.valid, true);
  assert.equal(resealed[0]?.actionSummary, 'tampered');

  const diffs = computeLedgerDiff(pre, post);
  assert.equal(diffs[0]?.field, 'whitelists');
  assert.deepEqual(diffs[0]?.added, ['example.org']);
});

test('2PC Canary -> Committed Rule & Watchdog Auto-Rollback flow', async () => {
  let state = createTestAppState();
  const initialHealth = computeGlobalHealthIndex(state.tabs, state.findings);

  const dry = simulateDryRun(state, 'f_nw_loaf_adbid');
  assert.ok(dry && dry.dnrRulePreview?.id === 1001);

  const startRes = await startCanaryFix(state, 'f_nw_loaf_adbid');
  assert.ok(startRes.tx && startRes.canary);
  state = startRes.nextState;
  assert.equal(state.activeCanaries.length, 1);

  const commitRes = await finalizeCanaryWithOracle(state, startRes.tx.txId, {
    jsErrorsDelta: 0,
    networkErrorsDelta: 0,
    visibleTextDropRatio: 0,
    brokenImagesDelta: 0,
    firstPartyFailure: false,
  });
  assert.equal(commitRes.decision, 'pass');
  state = commitRes.nextState;
  assert.equal(state.activeCanaries.length, 0);
  assert.ok(
    state.ledgerState.dynamicRules.some((r) => r.id === 1001 && r.phase === 'committed')
  );
  const newHealth = computeGlobalHealthIndex(state.tabs, state.findings);
  assert.ok(newHealth >= initialHealth);

  const bench = runAbScientificBenchmark(state, 'news-wire.example');
  assert.ok(bench.delta.loafBlockingMs < 0);
  assert.ok(bench.delta.co2Grams < 0);
  assert.equal(bench.sampleSize, 30);
  assert.ok(bench.p95BaselineMs > bench.p95OptimizedMs);
  assert.ok(bench.tStat > 0);
  assert.equal(bench.significant, true);

  const panic = await executePanicCircuitBreaker({
    currentState: state.ledgerState,
    transactions: state.transactions,
    originScope: 'news-wire.example',
  });
  assert.ok(panic.latencyMs < 200);
  assert.equal(panic.pausedRuleCount, 1);
});

test('Built-in Lab Self-Test Suite passes all 4 verification checks', async () => {
  const results = await runLabSelfTestSuite();
  assert.equal(results.length, 4);
  for (const r of results) {
    assert.equal(r.passed, true, `Self-test failed: ${r.name} (${r.details})`);
  }
});

test('WebGraph builder and MV3 ZIP bundle export produce valid outputs', () => {
  const state = createTestAppState();
  const graph = buildWebGraphForOrigin('news-wire.example', state.findings, state.tabs);
  assert.ok(graph.nodes.length >= 5);
  assert.ok(graph.edges.length >= 4);

  const files = generateMv3ExtensionFiles({ whitelists: state.ledgerState.whitelists });
  assert.ok(files.some((f) => f.path === 'manifest.json'));
  assert.ok(files.some((f) => f.path === 'README.md'));
  const dnrFile = files.find((f) => f.path === 'rules/aether_dnr_rules.json');
  assert.ok(dnrFile && dnrFile.content.includes('sparkasse.de'));
  const zipBytes = buildUncompressedZip(files);
  // ZIP local file header magic PK\x03\x04
  assert.equal(zipBytes[0], 0x50);
  assert.equal(zipBytes[1], 0x4b);
  assert.equal(zipBytes[2], 0x03);
  assert.equal(zipBytes[3], 0x04);
});
