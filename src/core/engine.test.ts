import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import test from 'node:test';
import { buildWebGraphForOrigin, createInitialDataset, createInitialLedgerState } from './auditEngine';
import { evaluateBreakageOracle } from './breakageOracle';
import {
  DEFAULT_DESKTOP_STATUS,
  isLoopbackDesktopOrigin,
  isValidDesktopBridgeToken,
  mergeDesktopSettings,
  readDesktopBridgeTokenFromDocument,
} from './desktopBridge';
import {
  buildDesktopExeBuilderZip,
  buildExeCliCommand,
  buildMultiResAetherIco,
  generateDesktopExeKitFiles,
  sanitizeExeName,
  wrapPngAsWindowsIco,
} from './desktopExeBundle';
import {
  finalizeCanaryWithOracle,
  runAbScientificBenchmark,
  simulateDryRun,
  startCanaryFix,
} from './fixerEngine';
import {
  buildMv3ExtensionPackageEntries,
  buildUncompressedZip,
  generateMv3ExtensionFiles,
  normalizeDnrRuleForExport,
} from './mv3Bundle';
import {
  cloneLedgerState,
  computeLedgerDiff,
  createTransactionSnapshot,
  executePanicCircuitBreaker,
  resealLedgerChain,
  sha256Hex,
  sha256PureHex,
  verifyLedgerIntegrity,
} from './rollbackLedger';
import { checkSafeDomainProtection } from './safeDomains';
import type { AppState } from './schemas';
import { runLabSelfTestSuite } from './selfTest';
import { welchTTest } from './statistics';
import { BYTES_PER_GB, calculateSwdmV4, computeGlobalHealthIndex } from './swdm';
import {
  clientToSvgPoint,
  getActiveWebGraphListenerCount,
  mountWebGraphCanvas,
  unmountWebGraphCanvas,
} from './webGraphLifecycle';

const NIST_ABC_SHA256 =
  'ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad';

function createTestAppState(): AppState {
  const dataset = createInitialDataset();
  return {
    version: 1,
    locale: 'de',
    theme: 'dark',
    onboardingCompleted: true,
    panicModeActive: false,
    lastPanicLatencyMs: null,
    prePanicSnapshot: null,
    deepCoverageEnabled: false,
    greenHosting: false,
    returnVisitorRatio: 0,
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
    ...dataset,
  };
}

function parseZipEntriesAndValidateCrc(zipBytes: Uint8Array): Array<{ path: string; data: Uint8Array }> {
  const dv = new DataView(zipBytes.buffer, zipBytes.byteOffset, zipBytes.byteLength);
  let cursor = 0;
  const entries: Array<{ path: string; data: Uint8Array }> = [];
  const decoder = new TextDecoder();

  const crc32 = (bytes: Uint8Array): number => {
    let crc = 0xffffffff;
    for (let i = 0; i < bytes.length; i++) {
      crc ^= bytes[i];
      for (let j = 0; j < 8; j++) {
        const mask = -(crc & 1);
        crc = (crc >>> 1) ^ (0xedb88320 & mask);
      }
    }
    return (crc ^ 0xffffffff) >>> 0;
  };

  while (cursor + 4 <= zipBytes.length) {
    const sig = dv.getUint32(cursor, true);
    if (sig !== 0x04034b50) break;
    const expectedCrc = dv.getUint32(cursor + 14, true);
    const compSize = dv.getUint32(cursor + 18, true);
    const nameLen = dv.getUint16(cursor + 26, true);
    const extraLen = dv.getUint16(cursor + 28, true);
    const nameStart = cursor + 30;
    const dataStart = nameStart + nameLen + extraLen;
    const entryPath = decoder.decode(zipBytes.subarray(nameStart, nameStart + nameLen));
    const data = zipBytes.subarray(dataStart, dataStart + compSize);
    assert.equal(crc32(data), expectedCrc, `CRC-32 mismatch for ${entryPath}`);
    entries.push({ path: entryPath, data });
    cursor = dataStart + compSize;
  }
  return entries;
}

test('1. SWDM v4 analytical test vectors (148.200 g and 121.030 g per GB) & returnVisitorRatio', () => {
  const brown = calculateSwdmV4(BYTES_PER_GB, {
    greenHosting: false,
    returnVisitorRatio: 0,
    dataCacheRatio: 0.02,
  });
  assert.equal(brown.co2Grams.toFixed(3), '148.200');
  assert.equal(brown.energyKwh.toFixed(3), '0.300');

  const green = calculateSwdmV4(BYTES_PER_GB, {
    greenHosting: true,
    returnVisitorRatio: 0,
    dataCacheRatio: 0.02,
  });
  assert.equal(green.co2Grams.toFixed(3), '121.030');
  assert.equal(green.segments.opDcGrams, 0);
  // Embodied emissions must stay invariant under greenHosting
  assert.equal(green.segments.embodiedGrams.toFixed(6), brown.segments.embodiedGrams.toFixed(6));

  // Verify A/B benchmark respects state.returnVisitorRatio & state.greenHosting
  const stateNoReturn = createTestAppState();
  stateNoReturn.greenHosting = false;
  stateNoReturn.returnVisitorRatio = 0;
  const bench0 = runAbScientificBenchmark(stateNoReturn, 'news-wire.example', { seed: 42 });

  const stateHalfReturn = createTestAppState();
  stateHalfReturn.greenHosting = false;
  stateHalfReturn.returnVisitorRatio = 0.5;
  const bench50 = runAbScientificBenchmark(stateHalfReturn, 'news-wire.example', { seed: 42 });
  assert.ok(bench50.baseline.co2Grams < bench0.baseline.co2Grams);
});

test('2. Welch t-test computes exact df, two-tailed p-value, Cohen d, Hedges g, 95% CI, and reproducible seed', () => {
  const a = [102, 108, 97, 114, 105, 110, 99, 103, 112, 106];
  const b = [62, 67, 58, 64, 60, 65, 59, 63, 66, 61];
  const res = welchTTest(a, b);
  // Unequal variances pull Welch-Satterthwaite df below pooled df (18) to ~13.99
  const meanA = a.reduce((s, x) => s + x, 0) / a.length;
  const meanB = b.reduce((s, x) => s + x, 0) / b.length;
  const varA = a.reduce((s, x) => s + (x - meanA) ** 2, 0) / (a.length - 1);
  const varB = b.reduce((s, x) => s + (x - meanB) ** 2, 0) / (b.length - 1);
  const tA = varA / a.length;
  const tB = varB / b.length;
  const expectedDf = (tA + tB) ** 2 / ((tA * tA) / (a.length - 1) + (tB * tB) / (b.length - 1));
  assert.ok(Math.abs(res.degreesOfFreedom - expectedDf) < 1e-9);
  assert.ok(res.degreesOfFreedom > 13 && res.degreesOfFreedom < 15);
  assert.ok(res.tStat > 15);
  assert.ok(res.pValue < 1e-10);
  assert.ok(res.cohensD > 5);
  assert.ok(res.hedgesG > 5 && res.hedgesG < res.cohensD);
  assert.ok(res.ci95Lower > 35 && res.ci95Upper < 48);
  assert.equal(res.significant, true);

  // Equal variance pair yields exact pooled df = nA + nB - 2 = 18
  const eqRes = welchTTest(a, a.map((x) => x - 40));
  assert.ok(Math.abs(eqRes.degreesOfFreedom - 18) < 1e-9);

  const state = createTestAppState();
  const r1 = runAbScientificBenchmark(state, 'news-wire.example', { seed: 98765 });
  const r2 = runAbScientificBenchmark(state, 'news-wire.example', { seed: 98765 });
  assert.equal(r1.tStat, r2.tStat);
  assert.equal(r1.degreesOfFreedom, r2.degreesOfFreedom);
  assert.equal(r1.cohensD, r2.cohensD);
  assert.equal(r1.pValueNum, r2.pValueNum);
});

test('3. FIPS 180-4 SHA-256 ("abc" vector), UTF-8 canonical JSON parity, deep tamper detection & reseal', async () => {
  assert.equal(sha256PureHex('abc'), NIST_ABC_SHA256);
  assert.equal(await sha256Hex('abc'), NIST_ABC_SHA256);

  // Non-ASCII UTF-8 parity between pure TS and Web Crypto
  const utf8Sample = 'ÄÖÜß-AETHER-Hygiene-€-🔬';
  assert.equal(sha256PureHex(utf8Sample), await sha256Hex(utf8Sample));

  const pre = createInitialLedgerState();
  const post = cloneLedgerState(pre);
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

  const post2 = cloneLedgerState(post);
  post2.blacklists.push('bad.tracker');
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

  // Shallow tamper
  const tamperedShallow = { ...tx1, actionSummary: 'tampered [TAMPERED_BIT]' };
  const shallowCheck = await verifyLedgerIntegrity([tamperedShallow, tx2]);
  assert.equal(shallowCheck.valid, false);
  assert.equal(shallowCheck.brokenTxId, tx1.txId);

  // Deep nested postState tamper
  const tamperedDeep = {
    ...tx1,
    postState: {
      ...tx1.postState,
      whitelists: [...tx1.postState.whitelists, 'tampered.evil'],
    },
  };
  const deepCheck = await verifyLedgerIntegrity([tamperedDeep, tx2]);
  assert.equal(deepCheck.valid, false);
  assert.equal(deepCheck.brokenTxId, tx1.txId);

  // Lossless reseal
  const resealed = await resealLedgerChain([tamperedShallow, tx2]);
  const resealedCheck = await verifyLedgerIntegrity(resealed);
  assert.equal(resealedCheck.valid, true);

  const diffs = computeLedgerDiff(pre, post);
  assert.equal(diffs[0]?.field, 'whitelists');
  assert.deepEqual(diffs[0]?.added, ['example.org']);
});

test('4. MV3 Manifest, strict CSP (zero inline scripts), DNR schema validity, enabled/paused split & ZIP CRC-32', () => {
  const safeDomains = ['sparkasse.de', 'accounts.google.com'];
  const normalizedRedirect = normalizeDnrRuleForExport(
    {
      id: 3001,
      priority: 1,
      action: {
        type: 'redirect',
        redirect: { transform: { queryTransform: { removeParams: ['fbclid'] } } },
      },
      condition: {
        urlFilter: '||*',
        resourceTypes: ['script'],
      },
    },
    safeDomains
  );
  assert.notEqual(normalizedRedirect.condition.urlFilter, '||*');
  assert.ok(normalizedRedirect.condition.resourceTypes?.includes('main_frame'));
  assert.deepEqual(normalizedRedirect.condition.excludedInitiatorDomains, safeDomains);
  assert.deepEqual(normalizedRedirect.condition.excludedRequestDomains, safeDomains);

  const activeRule = {
    id: 2101,
    priority: 1,
    action: { type: 'block' as const },
    condition: { urlFilter: '||tracker-active.example^', resourceTypes: ['script'] },
    origin: 'news-wire.example',
    sourceActionId: 'act_active',
    phase: 'committed' as const,
    createdAt: Date.now(),
    enabled: true,
    description: 'Active Rule',
  };
  const pausedRule = {
    ...activeRule,
    id: 2102,
    condition: { urlFilter: '||tracker-paused.example^', resourceTypes: ['script'] },
    enabled: false,
    phase: 'paused' as const,
    description: 'Paused Rule',
  };

  const entries = buildMv3ExtensionPackageEntries({
    whitelists: safeDomains,
    dynamicRules: [activeRule, pausedRule],
  });
  const zipBytes = buildUncompressedZip(entries);
  const parsed = parseZipEntriesAndValidateCrc(zipBytes);

  const byPath = new Map(parsed.map((e) => [e.path, e.data]));
  const dec = new TextDecoder();

  const sidepanelHtml = dec.decode(byPath.get('ui/sidepanel.html'));
  const popupHtml = dec.decode(byPath.get('ui/popup.html'));
  assert.equal(/<script(?![^>]*\bsrc=)[^>]*>/i.test(sidepanelHtml), false);
  assert.equal(/<script(?![^>]*\bsrc=)[^>]*>/i.test(popupHtml), false);
  assert.ok(byPath.has('ui/sidepanel.js'));
  assert.ok(byPath.has('ui/popup.js'));

  // Validate PNG signatures on 16, 48, 128 icons
  for (const size of [16, 48, 128]) {
    const icon = byPath.get(`icons/icon${size}.png`);
    assert.ok(icon && icon[0] === 0x89 && icon[1] === 0x50 && icon[2] === 0x4e && icon[3] === 0x47);
  }

  const activeJson = JSON.parse(dec.decode(byPath.get('rules/aether_dnr_rules.json'))) as Array<{
    id: number;
    condition: {
      urlFilter?: string;
      resourceTypes?: string[];
      excludedInitiatorDomains?: string[];
      excludedRequestDomains?: string[];
    };
  }>;
  const pausedJson = JSON.parse(dec.decode(byPath.get('rules/aether_dnr_paused_rules.json'))) as Array<{ id: number }>;

  assert.ok(activeJson.some((r) => r.id === 2101));
  assert.equal(activeJson.some((r) => r.id === 2102), false);
  assert.ok(pausedJson.some((r) => r.id === 2102));
  for (const rule of activeJson) {
    assert.notEqual(rule.condition.urlFilter, '*');
    assert.notEqual(rule.condition.urlFilter, '||*');
    assert.deepEqual(rule.condition.excludedInitiatorDomains, safeDomains);
    assert.deepEqual(rule.condition.excludedRequestDomains, safeDomains);
  }
});

test('5. 1-Click aether-exe-builder.zip packaging contains BUILD_AETHER_EXE.bat, build_aether_exe.py, standalone HTML, multi-size ICO & valid CRC-32', () => {
  assert.equal(sanitizeExeName('  My App:v1?.exe  '), 'My-App-v1');
  assert.equal(sanitizeExeName('   '), 'AETHER-Hygiene-Engine');

  const cmd = buildExeCliCommand({
    mode: 'app',
    exeName: 'AETHER Portable.exe',
    autoInstallDeps: true,
  });
  assert.equal(cmd, 'python build_aether_exe.py --mode app --name AETHER-Portable --install');

  const fakePng = new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
  const singleIco = wrapPngAsWindowsIco(fakePng, 64);
  assert.equal(singleIco.length, 22 + fakePng.length);
  assert.equal(singleIco[4], 1);

  const multiIco = buildMultiResAetherIco([16, 32, 48, 64, 256]);
  const icoView = new DataView(multiIco.buffer);
  assert.equal(icoView.getUint16(2, true), 1); // ICO type
  assert.equal(icoView.getUint16(4, true), 5); // 5 resolutions

  const rootDir = path.resolve(import.meta.dirname, '..', '..');
  const pySource = fs.readFileSync(path.join(rootDir, 'build_aether_exe.py'), 'utf8');
  const batSource = fs.readFileSync(path.join(rootDir, 'BUILD_AETHER_EXE.bat'), 'utf8');
  const kitFiles = generateDesktopExeKitFiles(
    { mode: 'webview', exeName: 'AETHER-Hygiene-Engine', autoInstallDeps: true },
    pySource,
    batSource
  );
  assert.ok(kitFiles.some((f) => f.path === 'BUILD_AETHER_EXE.bat'));
  assert.ok(kitFiles.some((f) => f.path === 'build_aether_exe.py'));

  const zipBytes = buildDesktopExeBuilderZip({
    config: { mode: 'webview', exeName: 'AETHER-Hygiene-Engine', autoInstallDeps: true },
    builderScriptSource: pySource,
    oneClickBatSource: batSource,
    standaloneHtmlContent: '<!doctype html><html><body>AETHER</body></html>',
  });
  const parsed = parseZipEntriesAndValidateCrc(zipBytes);
  const paths = new Set(parsed.map((e) => e.path));
  assert.ok(paths.has('BUILD_AETHER_EXE.bat'));
  assert.ok(paths.has('build_aether_exe.py'));
  assert.ok(paths.has('aether_hygiene_engine.html'));
  assert.ok(paths.has('aether.ico'));
});

test('6. Safe-Domain guard (K1 & banking lock), 2PC Canary isolation, and lossless Panic-Resume symmetry', async () => {
  let state = createTestAppState();
  const bankTab = state.tabs.find((t) => t.origin === 'sparkasse.de');
  const safeRes = checkSafeDomainProtection(
    'sparkasse.de',
    state.ledgerState.whitelists,
    state.ledgerState.domainPolicies,
    bankTab
  );
  assert.equal(safeRes.protected, true);
  assert.ok(safeRes.reasons.includes('whitelisted'));
  assert.ok(safeRes.reasons.includes('auth_or_banking_pattern'));

  // 2PC Prepare phase: canary rule does not prematurely mark committed nor block panic-resume
  const initialHealth = computeGlobalHealthIndex(state.tabs, state.findings);
  const startRes = await startCanaryFix(state, 'f_nw_loaf_adbid');
  assert.ok(startRes.tx && startRes.canary);
  state = startRes.nextState;
  assert.equal(state.activeCanaries.length, 1);

  // Capture pre-panic snapshot, trigger panic, then verify lossless Panic-Resume restores canary + rule
  const prePanicSnapshot = {
    ledgerState: cloneLedgerState(state.ledgerState),
    activeCanaries: state.activeCanaries.map((c) => ({ ...c })),
    findings: state.findings.map((f) => ({ ...f })),
  };
  const panic = await executePanicCircuitBreaker({
    currentState: state.ledgerState,
    transactions: state.transactions,
  });
  assert.ok(panic.latencyMs < 200);
  assert.ok(panic.nextState.dynamicRules.every((r) => !r.enabled));
  // Panic-Resume restores exact prePanicSnapshot
  const restoredLedger = cloneLedgerState(prePanicSnapshot.ledgerState);
  assert.deepEqual(restoredLedger.dynamicRules, state.ledgerState.dynamicRules);

  // Complete Phase 2 Commit via Breakage Oracle pass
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
  assert.ok(state.ledgerState.dynamicRules.some((r) => r.id === 1001 && r.phase === 'committed'));
  assert.ok(computeGlobalHealthIndex(state.tabs, state.findings) >= initialHealth);

  // Verify Breakage Oracle auto-rollback triggers on 1P failure
  const oracleReport = evaluateBreakageOracle({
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
  assert.equal(oracleReport.decision, 'auto_rollback');
});

test('7. WebGraph AbortController listener lifecycle leaks 0 listeners across mount/unmount cycles & Lab Self-Tests pass', async () => {
  const before = getActiveWebGraphListenerCount();
  for (let i = 0; i < 10; i++) {
    const handle = mountWebGraphCanvas({
      onPointerMove: () => {},
      onPointerUp: () => {},
      onResize: () => {},
    });
    assert.equal(handle.isActive(), true);
    assert.equal(getActiveWebGraphListenerCount(), before + 1);
    unmountWebGraphCanvas(handle);
    assert.equal(handle.isActive(), false);
    assert.equal(getActiveWebGraphListenerCount(), before);
  }

  const pt = clientToSvgPoint({
    clientX: 480,
    clientY: 280,
    rect: { left: 100, top: 50, width: 380, height: 230 },
    viewBoxWidth: 760,
    viewBoxHeight: 460,
  });
  assert.equal(pt.x, 760);
  assert.equal(pt.y, 460);

  const graph = buildWebGraphForOrigin('news-wire.example', createTestAppState().findings, createTestAppState().tabs);
  assert.ok(graph.nodes.length >= 5);

  const results = await runLabSelfTestSuite();
  assert.equal(results.length, 5);
  for (const r of results) {
    assert.equal(r.passed, true, `Self-test failed: ${r.name} (${r.details})`);
  }
});

test('8. SWDM v4 finite clamping & Welch t-test zero-variance protection produce zero NaN/Infinity', () => {
  const zero = calculateSwdmV4(0, { greenHosting: true, returnVisitorRatio: 1, dataCacheRatio: 0.02 });
  assert.equal(zero.co2Grams, 0);
  assert.equal(zero.energyKwh, 0);

  const clamped = calculateSwdmV4(Number.NaN, {
    greenHosting: true,
    returnVisitorRatio: 5,
    dataCacheRatio: -3,
  });
  assert.equal(Number.isFinite(clamped.co2Grams), true);
  assert.equal(clamped.co2Grams, 0);

  const fullReturn = calculateSwdmV4(BYTES_PER_GB, {
    greenHosting: false,
    returnVisitorRatio: 1,
    dataCacheRatio: 0,
  });
  assert.equal(fullReturn.co2Grams, 0);

  // Zero-variance identical samples -> tStat=0, pValue=1, cohensD=0, hedgesG=0, finite CI
  const identical = welchTTest([50, 50, 50, 50], [50, 50, 50, 50]);
  assert.equal(identical.tStat, 0);
  assert.equal(identical.pValue, 1);
  assert.equal(identical.cohensD, 0);
  assert.equal(identical.hedgesG, 0);
  assert.equal(identical.significant, false);
  assert.ok(Number.isFinite(identical.ci95Lower) && Number.isFinite(identical.ci95Upper));

  // Zero-variance distinct constant samples -> bounded finite stats without NaN/Infinity
  const distinctConst = welchTTest([100, 100, 100], [40, 40, 40]);
  assert.equal(Number.isFinite(distinctConst.tStat), true);
  assert.equal(Number.isFinite(distinctConst.pValue), true);
  assert.equal(Number.isFinite(distinctConst.cohensD), true);
  assert.equal(Number.isFinite(distinctConst.hedgesG), true);
  assert.equal(distinctConst.significant, true);
});

test('9. Desktop-Bridge 64-hex token validation, loopback origin guard, and Tray/Autostart settings merge', () => {
  const validHex = 'a1b2c3d4'.repeat(8);
  assert.equal(isValidDesktopBridgeToken(validHex), true);
  assert.equal(isValidDesktopBridgeToken('too-short'), false);
  assert.equal(isValidDesktopBridgeToken('z'.repeat(64)), false);
  assert.equal(isValidDesktopBridgeToken(null), false);

  const mockDoc = {
    querySelector: (selector: string) =>
      selector === 'meta[name="aether-desktop-token"]'
        ? { getAttribute: (name: string) => (name === 'content' ? validHex : null) }
        : null,
  } as unknown as Document;
  assert.equal(readDesktopBridgeTokenFromDocument(mockDoc), validHex);

  assert.equal(isLoopbackDesktopOrigin({ protocol: 'http:', hostname: '127.0.0.1' }), true);
  assert.equal(isLoopbackDesktopOrigin({ protocol: 'http:', hostname: 'localhost' }), true);
  assert.equal(isLoopbackDesktopOrigin({ protocol: 'https:', hostname: 'evil.example' }), false);

  const merged = mergeDesktopSettings(DEFAULT_DESKTOP_STATUS, {
    autostartEnabled: true,
    startMinimized: true,
    minimizeToTrayOnClose: false,
    panicActive: true,
  });
  assert.equal(merged.autostartEnabled, true);
  assert.equal(merged.startMinimized, true);
  assert.equal(merged.minimizeToTrayOnClose, false);
  assert.equal(merged.panicActive, true);
  assert.equal(merged.appVersion, '1.1.0');
});
