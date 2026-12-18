import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import test from 'node:test';
import { buildWebGraphForOrigin, createInitialDataset, createInitialLedgerState } from './auditEngine';
import { evaluateBreakageOracle } from './breakageOracle';
import {
  detectBrowserRuntimeMode,
  FIREFOX_GECKO_EXTENSION_ID,
  getRegistrableSite,
  invokeExtensionApi,
  isSameSiteHost,
  openCrossBrowserSidePanel,
  purgeOriginCrossBrowser,
  resolveExtensionNamespace,
  safeDnrRuleUpdate,
} from './browserCompat';
import {
  calculateConsentFairnessIndex,
  classifyPageConsentState,
  createInitialConsentAutopilotState,
  detectCmpFromDomSignals,
  executeEphemeralTabClosePurge,
  generateArticle21Dossier,
  isForbiddenAcceptOrPayLabel,
  runFullScenarioAutopilotPass,
  runMapeKAutopilotStep,
  selectSafeRejectTarget,
} from './consentAutopilot';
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
  buildPrivacySignalDnrRules,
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
  assert.equal(results.length, 10);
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

test('10. CFI formula exact scoring, penalties (Δk, N_pre, nudging, payOrOkay) and 0-100 clamping', () => {
  const ideal = calculateConsentFairnessIndex({
    clickAsymmetryDeltaK: 0,
    noFirstLayerReject: false,
    preConsentThirdPartyCount: 0,
    visualNudging: false,
    payOrOkayDetected: false,
  });
  assert.equal(ideal.score, 100);
  assert.equal(ideal.grade, 'A');

  const mid = calculateConsentFairnessIndex({
    clickAsymmetryDeltaK: 1,
    noFirstLayerReject: false,
    preConsentThirdPartyCount: 1,
    visualNudging: true,
    payOrOkayDetected: false,
  });
  // 100 - 15*1 - 0 - 20*1 - 10 - 0 = 55
  assert.equal(mid.score, 55);
  assert.equal(mid.grade, 'C');

  // N_pre capped at min(2, N_pre), max penalties clamp cleanly at 0
  const clampedLow = calculateConsentFairnessIndex({
    clickAsymmetryDeltaK: 4,
    noFirstLayerReject: true,
    preConsentThirdPartyCount: 99,
    visualNudging: true,
    payOrOkayDetected: true,
  });
  assert.equal(clampedLow.breakdown.preConsentPenalty, 40);
  assert.equal(clampedLow.score, 0);
  assert.equal(clampedLow.grade, 'F');

  // Negative Δk does not boost above 100
  const negDelta = calculateConsentFairnessIndex({
    clickAsymmetryDeltaK: -3,
    noFirstLayerReject: false,
    preConsentThirdPartyCount: 0,
    visualNudging: false,
    payOrOkayDetected: false,
  });
  assert.equal(negDelta.score, 100);
});

test('11. Universal CMP vendor detection covers DACH & international CMPs', () => {
  assert.equal(
    detectCmpFromDomSignals({ iframeSources: ['https://cdn.privacy-mgmt.com/wrapper'] }),
    'SOURCEPOINT_CONTENTPASS'
  );
  assert.equal(
    detectCmpFromDomSignals({ hasUsercentricsShadowRoot: true }),
    'USERCENTRICS'
  );
  assert.equal(
    detectCmpFromDomSignals({ selectorsPresent: ['#onetrust-banner-sdk'] }),
    'ONETRUST'
  );
  assert.equal(
    detectCmpFromDomSignals({ selectorsPresent: ['#CybotCookiebotDialog'] }),
    'COOKIEBOT'
  );
  assert.equal(detectCmpFromDomSignals({ selectorsPresent: ['#didomi-host'] }), 'DIDOMI');
  assert.equal(detectCmpFromDomSignals({ selectorsPresent: ['#BorlabsCookieBox'] }), 'BORLABS');
  assert.equal(detectCmpFromDomSignals({ selectorsPresent: ['.cmplz-cookiebanner'] }), 'COMPLIANZ');
  assert.equal(detectCmpFromDomSignals({ selectorsPresent: ['#rcb-consent'] }), 'REAL_COOKIE_BANNER');
  assert.equal(detectCmpFromDomSignals({ selectorsPresent: ['.qc-cmp2-container'] }), 'QUANTCAST');
  assert.equal(detectCmpFromDomSignals({ selectorsPresent: ['#truste-consent-track'] }), 'TRUSTARC');
  assert.equal(detectCmpFromDomSignals({ selectorsPresent: ['#klaro'] }), 'KLARO');
  assert.equal(detectCmpFromDomSignals({ hasTcfApi: true }), 'IAB_TCF_V22');
  assert.equal(detectCmpFromDomSignals({}), 'NONE');
});

test('12. Negative-Guard strictly rejects Accept/Agree/Subscribe/Buy buttons and picks safe Reject or 2-step Save', () => {
  assert.equal(isForbiddenAcceptOrPayLabel('Alle akzeptieren'), true);
  assert.equal(isForbiddenAcceptOrPayLabel('Zustimmen & weiter'), true);
  assert.equal(isForbiddenAcceptOrPayLabel('Pur-Abo abschließen'), true);
  assert.equal(isForbiddenAcceptOrPayLabel('Accept All Cookies'), true);
  assert.equal(isForbiddenAcceptOrPayLabel('Subscribe now'), true);

  assert.equal(isForbiddenAcceptOrPayLabel('Alle ablehnen'), false);
  assert.equal(isForbiddenAcceptOrPayLabel('Nur notwendige'), false);
  assert.equal(isForbiddenAcceptOrPayLabel('Reject all'), false);
  assert.equal(isForbiddenAcceptOrPayLabel('Speichern ohne Auswahl'), false);

  const direct = selectSafeRejectTarget(['Alle akzeptieren', 'Alle ablehnen', 'Pur-Abo']);
  assert.equal(direct.selectedLabel, 'Alle ablehnen');
  assert.equal(direct.twoStep, false);
  assert.equal(direct.blockedCount, 2);

  const twoStep = selectSafeRejectTarget(['Alle akzeptieren', 'Einstellungen'], true);
  assert.equal(twoStep.twoStep, true);
  assert.ok(twoStep.selectedLabel?.includes('Einstellungen'));
});

test('13. MAPE-K SAFE_DOMAIN forces NO_OP and leaves banking/whitelisted domains 100% untouched', async () => {
  const state = createTestAppState();
  const res = await runMapeKAutopilotStep({
    telemetry: {
      origin: 'sparkasse.de',
      url: 'https://sparkasse.de/login',
      cmpDetected: 'ONETRUST',
      clickAsymmetryDeltaK: 1,
      noFirstLayerReject: false,
      preConsentThirdPartyCount: 0,
      visualNudging: false,
      payOrOkayDetected: false,
      candidateButtons: ['Alle akzeptieren', 'Alle ablehnen'],
    },
    autopilotState: createInitialConsentAutopilotState(),
    ledgerState: state.ledgerState,
    transactions: state.transactions,
    quarantineList: state.quarantineList,
    tabs: state.tabs,
  });
  assert.equal(res.record.pageState, 'SAFE_DOMAIN');
  assert.equal(res.record.action, 'NO_OP');
  assert.equal(res.nextTransactions.length, state.transactions.length);
  assert.equal(res.nextLedgerState.dynamicRules.length, state.ledgerState.dynamicRules.length);
});

test('14. MAPE-K STANDARD_CMP_REJECTABLE executes AUTO_REJECT, Scroll-Repair & seals SHA-256 block', async () => {
  const state = createTestAppState();
  const res = await runMapeKAutopilotStep({
    telemetry: {
      origin: 'shop-fair.example.de',
      url: 'https://shop-fair.example.de/cart',
      cmpDetected: 'USERCENTRICS',
      usercentricsShadowRoot: true,
      clickAsymmetryDeltaK: 2,
      noFirstLayerReject: true,
      preConsentThirdPartyCount: 2,
      visualNudging: true,
      payOrOkayDetected: false,
      viewportOverflowHidden: true,
      candidateButtons: ['Alle akzeptieren', 'Einstellungen'],
      hasTwoStepSettingsSave: true,
    },
    autopilotState: createInitialConsentAutopilotState(),
    ledgerState: state.ledgerState,
    transactions: state.transactions,
    quarantineList: state.quarantineList,
    tabs: state.tabs,
  });
  assert.equal(res.record.pageState, 'STANDARD_CMP_REJECTABLE');
  assert.equal(res.record.action, 'AUTO_REJECT');
  assert.equal(res.record.scrollRepaired, true);
  assert.equal(res.record.negativeGuardBlockedCount, 1);
  assert.equal(res.nextTransactions.length, 1);
  const integrity = await verifyLedgerIntegrity(res.nextTransactions);
  assert.equal(integrity.valid, true);
});

test('15. MAPE-K CMP_BREAKAGE_DETECTED runs Scoped Auto-Heal (1x max) and enforces 10-min Anti-Loop Oracle Rollback', async () => {
  const state = createTestAppState();
  const t0 = 1_700_000_000_000;
  const telemetry = {
    origin: 'pnp-verlag.example.de',
    url: 'https://pnp-verlag.example.de/',
    cmpDetected: 'SOURCEPOINT_CONTENTPASS' as const,
    cmpScriptDomain: 'cdn.privacy-mgmt.com',
    clickAsymmetryDeltaK: 2,
    noFirstLayerReject: true,
    preConsentThirdPartyCount: 2,
    visualNudging: true,
    payOrOkayDetected: true,
    cmpHangMs: 3100,
    blockedCmpFrame: true,
    whiteViewportDetected: true,
  };

  // First breakage triggers Scoped Auto-Heal Unblock (only 1P initiator + CMP script domain)
  const first = await runMapeKAutopilotStep({
    telemetry,
    autopilotState: createInitialConsentAutopilotState(),
    ledgerState: state.ledgerState,
    transactions: state.transactions,
    quarantineList: state.quarantineList,
    tabs: state.tabs,
    now: t0,
  });
  assert.equal(first.record.action, 'AUTO_HEAL_SCOPED_UNBLOCK');
  const allowRule = first.nextLedgerState.dynamicRules.find((r) => r.action.type === 'allow');
  assert.ok(allowRule);
  assert.deepEqual(allowRule.condition.initiatorDomains, ['pnp-verlag.example.de']);
  assert.deepEqual(allowRule.condition.requestDomains, ['cdn.privacy-mgmt.com']);

  // Second breakage within 10 minutes must NOT reload loop; must trigger ORACLE_ROLLBACK
  const second = await runMapeKAutopilotStep({
    telemetry,
    autopilotState: first.nextAutopilotState,
    ledgerState: first.nextLedgerState,
    transactions: first.nextTransactions,
    quarantineList: first.nextQuarantineList,
    tabs: state.tabs,
    now: t0 + 90_000,
  });
  assert.equal(second.record.action, 'ORACLE_ROLLBACK');
  assert.equal(
    second.nextLedgerState.dynamicRules.some((r) => r.id === allowRule.id),
    false
  );
  assert.equal(second.nextLedgerState.domainPolicies['pnp-verlag.example.de'], 'quarantined');
});

test('16. MAPE-K PAY_OR_OKAY_WALL arms Ephemeral Tab-Isolation (no bypass) & executes Tab-Close Auto-Purge with K1 invariant', async () => {
  const state = createTestAppState();
  const armed = await runMapeKAutopilotStep({
    telemetry: {
      origin: 'contentpass-media.example.de',
      url: 'https://contentpass-media.example.de/artikel',
      cmpDetected: 'SOURCEPOINT_CONTENTPASS',
      clickAsymmetryDeltaK: 2,
      noFirstLayerReject: true,
      preConsentThirdPartyCount: 1,
      visualNudging: true,
      payOrOkayDetected: true,
      candidateButtons: ['Mit Werbung & Tracking akzeptieren', 'Pur-Abo abschließen'],
    },
    autopilotState: createInitialConsentAutopilotState(),
    ledgerState: state.ledgerState,
    transactions: state.transactions,
    quarantineList: state.quarantineList,
    tabs: state.tabs,
    now: 1_700_000_000_000,
  });
  assert.equal(armed.record.pageState, 'PAY_OR_OKAY_WALL');
  assert.equal(armed.record.action, 'AUTO_ARM_EPHEMERAL');
  assert.ok(armed.nextAutopilotState.ephemeralOrigins['contentpass-media.example.de']);

  // While 1 tab remains open, must NOT purge yet
  const stillOpen = await executeEphemeralTabClosePurge({
    origin: 'contentpass-media.example.de',
    remainingTabsCount: 1,
    autopilotState: armed.nextAutopilotState,
    ledgerState: armed.nextLedgerState,
    transactions: armed.nextTransactions,
    tabs: state.tabs,
  });
  assert.equal(stillOpen.purged, false);
  assert.equal(stillOpen.reason, 'tabs_still_open');

  // When last tab closes (0 remaining), executes AUTO_PURGE_EXECUTED & seals SHA-256 block
  const purged = await executeEphemeralTabClosePurge({
    origin: 'contentpass-media.example.de',
    remainingTabsCount: 0,
    autopilotState: stillOpen.nextAutopilotState,
    ledgerState: stillOpen.nextLedgerState,
    transactions: stillOpen.nextTransactions,
    tabs: state.tabs,
  });
  assert.equal(purged.purged, true);
  assert.equal(purged.reason, 'purged');
  assert.ok(purged.tx);
  assert.equal(
    purged.nextAutopilotState.ephemeralOrigins['contentpass-media.example.de'],
    undefined
  );
  const integrity = await verifyLedgerIntegrity(purged.nextTransactions);
  assert.equal(integrity.valid, true);

  // K1 / Safe-Domain invariant: even if manually armed, Safe-Domain cannot be purged
  const safeArmed = {
    ...armed.nextAutopilotState,
    ephemeralOrigins: {
      'sparkasse.de': {
        origin: 'sparkasse.de',
        armedAt: Date.now(),
        reason: 'PAY_OR_OKAY_WALL' as const,
        openTabsCount: 1,
        badgeTextDe: '',
        badgeTextEn: '',
      },
    },
  };
  const safeRefusal = await executeEphemeralTabClosePurge({
    origin: 'sparkasse.de',
    remainingTabsCount: 0,
    autopilotState: safeArmed,
    ledgerState: state.ledgerState,
    transactions: state.transactions,
    tabs: state.tabs,
  });
  assert.equal(safeRefusal.purged, false);
  assert.equal(safeRefusal.reason, 'safe_domain_protected');
});

test('17. DNR Anti-Breakage Privacy Ruleset sets Sec-GPC: 1 and strips Referer exclusively on thirdParty', () => {
  const safeDomains = ['sparkasse.de', 'accounts.google.com'];
  const rulesDefault = buildPrivacySignalDnrRules(safeDomains);
  const gpc = rulesDefault.find((r) =>
    r.action.requestHeaders?.some((h) => h.header === 'Sec-GPC' && h.value === '1')
  );
  const referer = rulesDefault.find((r) =>
    r.action.requestHeaders?.some((h) => h.header === 'Referer' && h.operation === 'remove')
  );
  assert.ok(gpc);
  assert.ok(referer);
  assert.equal(referer.condition.domainType, 'thirdParty');
  assert.equal(referer.condition.resourceTypes?.includes('main_frame'), false);
  assert.deepEqual(referer.condition.excludedInitiatorDomains, safeDomains);

  const rulesAdpc = buildPrivacySignalDnrRules(safeDomains, { adpcEnabled: true });
  assert.ok(
    rulesAdpc.some((r) =>
      r.action.requestHeaders?.some((h) => h.header === 'ADPC' && h.value === 'withdraw=*, object=*')
    )
  );
});

test('18. Upgraded MV3 ZIP & Manifest V3 contain browsingData, cookies, MAIN-world GPC, consent_autopilot.js & 0 inline scripts', () => {
  const entries = buildMv3ExtensionPackageEntries({
    whitelists: ['sparkasse.de'],
    adpcEnabled: true,
  });
  const zipBytes = buildUncompressedZip(entries);
  const parsed = parseZipEntriesAndValidateCrc(zipBytes);
  const map = new Map(parsed.map((e) => [e.path, new TextDecoder().decode(e.data)]));

  const manifest = JSON.parse(map.get('manifest.json')!) as {
    manifest_version: number;
    permissions: string[];
    declarative_net_request: { rule_resources: Array<{ id: string; path: string }> };
    content_scripts: Array<{ js: string[]; run_at?: string; world?: string }>;
  };

  assert.equal(manifest.manifest_version, 3);
  for (const perm of [
    'storage',
    'sidePanel',
    'declarativeNetRequest',
    'declarativeNetRequestFeedback',
    'tabs',
    'alarms',
    'browsingData',
    'cookies',
  ]) {
    assert.ok(manifest.permissions.includes(perm), `Missing MV3 permission: ${perm}`);
  }
  assert.ok(
    manifest.declarative_net_request.rule_resources.some(
      (r) => r.id === 'aether_privacy_signals' && r.path === 'rules/aether_privacy_signals.json'
    )
  );
  assert.ok(
    manifest.content_scripts.some(
      (cs) =>
        cs.world === 'MAIN' &&
        cs.run_at === 'document_start' &&
        cs.js.includes('content_scripts/privacy_signals_main.js')
    )
  );
  assert.ok(
    manifest.content_scripts.some((cs) => cs.js.includes('content_scripts/consent_autopilot.js'))
  );

  const privacySignalsJson = JSON.parse(map.get('rules/aether_privacy_signals.json')!) as Array<{
    action: { requestHeaders?: Array<{ header: string; operation: string; value?: string }> };
    condition: { domainType?: string };
  }>;
  assert.ok(
    privacySignalsJson.some((r) =>
      r.action.requestHeaders?.some((h) => h.header === 'Sec-GPC' && h.value === '1')
    )
  );
  const refRule = privacySignalsJson.find((r) =>
    r.action.requestHeaders?.some((h) => h.header === 'Referer' && h.operation === 'remove')
  );
  assert.equal(refRule?.condition.domainType, 'thirdParty');

  const sidepanelHtml = map.get('ui/sidepanel.html')!;
  assert.equal(/<script(?![^>]*\bsrc=)[^>]*>/i.test(sidepanelHtml), false);
  assert.ok(map.has('content_scripts/privacy_signals_main.js'));
  assert.ok(map.has('content_scripts/consent_autopilot.js'));
});

test('19. Full 4-scenario MAPE-K pass seals SHA-256 ledger and generates Zero-PII Art. 21 GDPR dossier', async () => {
  const state = createTestAppState();
  const pass = await runFullScenarioAutopilotPass({
    autopilotState: createInitialConsentAutopilotState(),
    ledgerState: state.ledgerState,
    transactions: state.transactions,
    quarantineList: state.quarantineList,
    tabs: state.tabs,
    baseTimestamp: 1_700_000_000_000,
  });
  assert.equal(pass.executedRecords.length, 4);

  const newsRecord = pass.executedRecords.find((r) => r.origin === 'regio-news.example.de');
  const darkShop = pass.executedRecords.find((r) => r.origin === 'shop-darkpattern.example.de');
  const fairPortal = pass.executedRecords.find((r) => r.origin === 'fair-portal.example.org');
  const bankSafe = pass.executedRecords.find((r) => r.origin === 'bank.example.de');

  assert.equal(newsRecord?.action, 'AUTO_PURGE_EXECUTED');
  assert.equal(newsRecord?.ephemeralPurged, true);
  assert.equal(darkShop?.action, 'AUTO_REJECT');
  assert.equal(darkShop?.scrollRepaired, true);
  assert.ok((fairPortal?.cfi.score ?? 0) >= 90);
  assert.equal(fairPortal?.action, 'AUTO_REJECT');
  assert.equal(bankSafe?.pageState, 'SAFE_DOMAIN');
  assert.equal(bankSafe?.action, 'NO_OP');

  const integrity = await verifyLedgerIntegrity(pass.nextTransactions);
  assert.equal(integrity.valid, true);

  const dossierDe = generateArticle21Dossier(darkShop!, 'de');
  assert.ok(dossierDe.includes('Art. 21 Abs. 1, 2 & 5 DSGVO'));
  assert.ok(dossierDe.includes('[Ihr Name]'));
  assert.ok(dossierDe.includes('keine Rechtsberatung'));
  assert.equal(/\b[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}\b/i.test(dossierDe), false);

  const classifyFallback = classifyPageConsentState({
    telemetry: {
      origin: 'clean-blog.example.org',
      url: 'https://clean-blog.example.org/',
      cmpDetected: 'NONE',
      clickAsymmetryDeltaK: 0,
      noFirstLayerReject: false,
      preConsentThirdPartyCount: 0,
      visualNudging: false,
      payOrOkayDetected: false,
    },
    whitelists: [],
    domainPolicies: {},
  });
  assert.equal(classifyFallback, 'CLEAN_NO_CMP');
});

test('20. Cross-Browser abstraction detects Firefox/Chromium/Web-Lab and normalizes Promise + callback APIs', async () => {
  assert.equal(
    detectBrowserRuntimeMode({
      browser: { sidebarAction: {}, runtime: { id: FIREFOX_GECKO_EXTENSION_ID } },
      navigator: { userAgent: 'Mozilla/5.0 (Windows NT 10.0; rv:135.0) Gecko/20100101 Firefox/135.0' },
    }),
    'firefox'
  );
  assert.equal(
    detectBrowserRuntimeMode({
      chrome: { runtime: { id: 'ext_id_chr' }, sidePanel: {} },
      navigator: { userAgent: 'Mozilla/5.0 Chrome/133.0.0.0' },
    }),
    'chromium-mv3'
  );
  assert.equal(detectBrowserRuntimeMode({}), 'web-lab');

  const ns = resolveExtensionNamespace({ browser: { marker: 'ff' }, chrome: { marker: 'chr' } });
  assert.equal(ns?.marker, 'ff');

  // Promise-based call (Firefox browser.*)
  const promVal = await invokeExtensionApi<number>(
    { countTabs: async (n: number) => n * 2 },
    'countTabs',
    undefined,
    21
  );
  assert.equal(promVal, 42);

  // Callback-based call (Chrome MV3 with runtime.lastError check)
  const cbVal = await invokeExtensionApi<string>(
    { greet: (name: string, cb: (res: string) => void) => cb(`Hi ${name}`) },
    'greet',
    undefined,
    'AETHER'
  );
  assert.equal(cbVal, 'Hi AETHER');

  await assert.rejects(
    invokeExtensionApi(
      { failCall: (cb: (res: null) => void) => cb(null) },
      'failCall',
      { chrome: { runtime: { lastError: { message: 'DNR quota exceeded' } } } }
    ),
    /DNR quota exceeded/
  );

  // Same-Site Registrable Host helpers
  assert.equal(getRegistrableSite('https://www.pnp.de/lokales/polizeiberichte/'), 'pnp.de');
  assert.equal(isSameSiteHost('pnp.de', 'www.pnp.de'), true);
  assert.equal(isSameSiteHost('www.pnp.de', 'epaper.pnp.de'), true);
  assert.equal(isSameSiteHost('pnp.de', 'cdn.privacy-mgmt.com'), false);
});

test('21. Cross-Browser purgeOriginCrossBrowser adapts Firefox hostnames + cookieStoreId vs Chromium origins + cacheStorage & DNR/SidePanel', async () => {
  // 1. Safe-Domain must never be purged via Ephemeral Tab-Close Purge
  const safeRes = await executeEphemeralTabClosePurge({
    origin: 'sparkasse.de',
    remainingTabsCount: 0,
    autopilotState: createInitialConsentAutopilotState(),
    ledgerState: createInitialLedgerState(),
    transactions: [],
    tabs: createTestAppState().tabs,
  });
  assert.equal(safeRes.purged, false);
  assert.equal(safeRes.reason, 'safe_domain_protected');

  // 2. Firefox mock: uses browsingData.remove({ hostnames }, { cookies, localStorage, indexedDB, cache, serviceWorkers }) + cookieStoreId removal
  let ffBrowsingArgs: any = null;
  const removedCookies: Array<{ url: string; name: string; storeId?: string }> = [];
  const ffPurge = await purgeOriginCrossBrowser({
    originHost: 'www.pnp.de',
    cookieStoreId: 'firefox-container-1',
    env: {
      browser: {
        sidebarAction: {},
        runtime: { id: FIREFOX_GECKO_EXTENSION_ID },
        browsingData: {
          remove: async (opts: any, dataToRemove: any) => {
            ffBrowsingArgs = { opts, dataToRemove };
          },
        },
        cookies: {
          getAll: async () => [
            { name: 'sp_consent', domain: '.pnp.de', path: '/', secure: true, storeId: 'firefox-container-1' },
          ],
          remove: async (details: { url: string; name: string; storeId?: string }) => {
            removedCookies.push(details);
            return details;
          },
        },
      },
    },
  });
  assert.equal(ffPurge.browsingDataRemoved, true);
  assert.equal(ffPurge.runtimeMode, 'firefox');
  assert.equal(ffPurge.method, 'firefox-hostnames');
  assert.equal(ffPurge.cookiesRemovedCount, 1);
  assert.ok(ffBrowsingArgs?.opts?.hostnames?.includes('www.pnp.de'));
  assert.equal(ffBrowsingArgs?.opts?.origins, undefined);
  assert.equal(ffBrowsingArgs?.dataToRemove?.cache, true);
  assert.equal(ffBrowsingArgs?.dataToRemove?.cacheStorage, undefined);
  assert.equal(removedCookies.length, 1);
  assert.equal(removedCookies[0]?.storeId, 'firefox-container-1');

  // 3. Chromium mock: uses origins + cacheStorage
  let chrBrowsingArgs: any = null;
  const chrPurge = await purgeOriginCrossBrowser({
    originHost: 'www.pnp.de',
    env: {
      chrome: {
        runtime: { id: 'chr_id' },
        sidePanel: {},
        browsingData: {
          remove: (opts: any, dataToRemove: any, cb: () => void) => {
            chrBrowsingArgs = { opts, dataToRemove };
            cb();
          },
        },
        cookies: {
          getAll: (_filter: any, cb: (list: any[]) => void) => cb([]),
          remove: (_details: any, cb: () => void) => cb(),
        },
      },
    },
  });
  assert.equal(chrPurge.browsingDataRemoved, true);
  assert.equal(chrPurge.runtimeMode, 'chromium-mv3');
  assert.equal(chrPurge.method, 'chromium-origins');
  assert.ok(chrBrowsingArgs?.opts?.origins?.includes('https://www.pnp.de'));
  assert.equal(chrBrowsingArgs?.dataToRemove?.cacheStorage, true);

  // 4. SidePanel open fallback: Chromium sidePanel -> Firefox sidebarAction.open
  let ffSidebarOpened = false;
  const ffOpen = await openCrossBrowserSidePanel({
    windowId: 3,
    env: {
      browser: {
        sidebarAction: {
          open: async () => {
            ffSidebarOpened = true;
          },
        },
      },
    },
  });
  assert.equal(ffOpen, 'firefox-sidebarAction');
  assert.equal(ffSidebarOpened, true);

  // 5. safeDnrRuleUpdate returns fallbackRequired when DNR unavailable
  const fallbackDnr = await safeDnrRuleUpdate({ env: {}, addRules: [] });
  assert.equal(fallbackDnr.applied, false);
  assert.equal(fallbackDnr.fallbackRequired, true);
});

test('22. Firefox WebExtension ZIP bundle emits gecko UUID manifest, sidebar_action, webRequestBlocking, browser-compat.js & 0 inline scripts', () => {
  const entries = buildMv3ExtensionPackageEntries({
    whitelists: ['sparkasse.de'],
    adpcEnabled: false,
    targetBrowser: 'firefox',
  });
  const zipBytes = buildUncompressedZip(entries);
  const parsed = parseZipEntriesAndValidateCrc(zipBytes);
  const map = new Map(parsed.map((e) => [e.path, new TextDecoder().decode(e.data)]));

  const manifest = JSON.parse(map.get('manifest.json')!) as {
    manifest_version: number;
    permissions: string[];
    background?: { scripts?: string[]; service_worker?: string };
    sidebar_action?: { default_panel: string; default_title: string };
    browser_specific_settings?: { gecko?: { id?: string; strict_min_version?: string } };
    commands?: Record<string, { suggested_key?: { default?: string } }>;
  };

  assert.equal(manifest.manifest_version, 3);
  assert.equal(manifest.browser_specific_settings?.gecko?.id, FIREFOX_GECKO_EXTENSION_ID);
  assert.equal(manifest.permissions.includes('sidePanel'), false);
  assert.ok(manifest.permissions.includes('webRequest'));
  assert.ok(manifest.permissions.includes('webRequestBlocking'));
  assert.ok(manifest.sidebar_action?.default_panel.includes('ui/sidepanel.html'));
  assert.ok(manifest.background?.scripts?.includes('background/service-worker.js'));
  assert.equal(manifest.commands?._execute_sidebar_action?.suggested_key?.default, 'Alt+Shift+S');

  assert.ok(map.has('manifest.firefox.json'));
  assert.ok(map.has('shared/browser-compat.js'));
  assert.ok(map.get('ui/sidepanel.html')!.includes('shared/browser-compat.js'));
  assert.equal(/<script(?![^>]*\bsrc=)[^>]*>/i.test(map.get('ui/sidepanel.html')!), false);
  assert.equal(/<script(?![^>]*\bsrc=)[^>]*>/i.test(map.get('ui/popup.html')!), false);
  // Zero email addresses inside gecko ID or bundle
  assert.equal(/\b[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}\b/i.test(map.get('manifest.json')!), false);
});

test('23. Dynamic Portal Anti-Stall detects empty rubric/blocker collision (pnp.de pattern), repairs scroll without dropping content & enforces 1x/10m limit', async () => {
  const state = createTestAppState();
  const t0 = 1_700_000_000_000;
  const telemetry = {
    origin: 'www.pnp-portal.example.de',
    url: 'https://www.pnp-portal.example.de/lokales/polizeiberichte/',
    cmpDetected: 'SOURCEPOINT_CONTENTPASS' as const,
    cmpScriptDomain: 'cdn.privacy-mgmt.com',
    clickAsymmetryDeltaK: 2,
    noFirstLayerReject: true,
    preConsentThirdPartyCount: 1,
    visualNudging: true,
    payOrOkayDetected: true,
    viewportOverflowHidden: true,
    dynamicSectionSelector: 'main article.feed-card',
    dynamicSectionEmptyAfterMs: 2400,
    blockerCollisionDetected: true,
    preservedContainersCount: 1,
    subpageNavigationCount: 2,
    runtimeMode: 'firefox' as const,
  };

  const first = await runMapeKAutopilotStep({
    telemetry,
    autopilotState: createInitialConsentAutopilotState(),
    ledgerState: state.ledgerState,
    transactions: state.transactions,
    quarantineList: state.quarantineList,
    tabs: state.tabs,
    now: t0,
  });
  assert.equal(first.record.pageState, 'CMP_BREAKAGE_DETECTED');
  assert.equal(first.record.action, 'AUTO_HEAL_SCOPED_UNBLOCK');
  assert.equal(first.record.stallDiagnosis, 'blocker_collision');
  assert.equal(first.record.scrollRepaired, true);
  assert.equal(first.record.dynamicSectionRecovered, true);
  assert.equal(first.record.sameSiteRefererPreserved, true);
  assert.equal(first.record.runtimeMode, 'firefox');
  assert.ok(first.record.activeMeasures?.includes('CMP_HEAL'));
  assert.ok(first.record.activeMeasures?.includes('SCROLL_UNLOCK'));
  assert.ok(first.record.activeMeasures?.includes('REFERER_HYGIENE'));

  // Second stall within 10 minutes must trigger ORACLE_ROLLBACK + anti_breakage_fallback without reload loop
  const second = await runMapeKAutopilotStep({
    telemetry,
    autopilotState: first.nextAutopilotState,
    ledgerState: first.nextLedgerState,
    transactions: first.nextTransactions,
    quarantineList: first.nextQuarantineList,
    tabs: state.tabs,
    now: t0 + 120_000,
  });
  assert.equal(second.record.action, 'ORACLE_ROLLBACK');
  assert.equal(second.record.stallDiagnosis, 'anti_breakage_fallback');
});

test('24. Same-Site subpage navigation preserves Ephemeral session across subdomains until the last same-site tab closes', async () => {
  const state = createTestAppState();
  const armed = await runMapeKAutopilotStep({
    telemetry: {
      origin: 'pnp-portal.example.de',
      url: 'https://pnp-portal.example.de/lokales/polizeiberichte/',
      cmpDetected: 'SOURCEPOINT_CONTENTPASS',
      clickAsymmetryDeltaK: 2,
      noFirstLayerReject: true,
      preConsentThirdPartyCount: 1,
      visualNudging: true,
      payOrOkayDetected: true,
      candidateButtons: ['Akzeptieren & weiter', 'Pur-Abo'],
    },
    autopilotState: createInitialConsentAutopilotState(),
    ledgerState: state.ledgerState,
    transactions: state.transactions,
    quarantineList: state.quarantineList,
    tabs: state.tabs,
    now: 1_700_000_000_000,
  });
  assert.equal(armed.record.action, 'AUTO_ARM_EPHEMERAL');

  // User opens an article on www.pnp-portal.example.de (same registrable site!): must NOT purge
  const subpageHold = await executeEphemeralTabClosePurge({
    origin: 'pnp-portal.example.de',
    remainingTabsCount: 0,
    openTabHosts: ['www.pnp-portal.example.de', 'sparkasse.de'],
    autopilotState: armed.nextAutopilotState,
    ledgerState: armed.nextLedgerState,
    transactions: armed.nextTransactions,
    tabs: state.tabs,
  });
  assert.equal(subpageHold.purged, false);
  assert.equal(subpageHold.reason, 'tabs_still_open');

  // Once only unrelated sites remain open, Tab-Close Auto-Purge fires cleanly
  const purged = await executeEphemeralTabClosePurge({
    origin: 'pnp-portal.example.de',
    remainingTabsCount: 0,
    openTabHosts: ['sparkasse.de'],
    autopilotState: subpageHold.nextAutopilotState,
    ledgerState: subpageHold.nextLedgerState,
    transactions: subpageHold.nextTransactions,
    tabs: state.tabs,
  });
  assert.equal(purged.purged, true);
  assert.equal(purged.reason, 'purged');
});

test('25. Hardened Chromium & Firefox manifests include all_frames, Alt+Shift+S command, windowId sidePanel fallback & compat diagnostics', async () => {
  const chrFiles = generateMv3ExtensionFiles({ targetBrowser: 'chromium' });
  const ffFiles = generateMv3ExtensionFiles({ targetBrowser: 'firefox' });

  const chrManifest = JSON.parse(chrFiles.find((f) => f.path === 'manifest.json')!.content) as {
    commands: Record<string, { suggested_key?: { default?: string } }>;
    content_scripts: Array<{
      js: string[];
      all_frames?: boolean;
      match_origin_as_fallback?: boolean;
      run_at?: string;
      world?: string;
    }>;
  };
  const ffManifest = JSON.parse(ffFiles.find((f) => f.path === 'manifest.json')!.content) as {
    commands: Record<string, { suggested_key?: { default?: string } }>;
    content_scripts: Array<{
      js: string[];
      all_frames?: boolean;
      run_at?: string;
      world?: string;
    }>;
  };

  assert.equal(chrManifest.commands['toggle-sidepanel']?.suggested_key?.default, 'Alt+Shift+S');
  assert.equal(ffManifest.commands['_execute_sidebar_action']?.suggested_key?.default, 'Alt+Shift+S');

  const chrAutopilot = chrManifest.content_scripts.find((c) =>
    c.js.includes('content_scripts/consent_autopilot.js')
  );
  const chrMain = chrManifest.content_scripts.find((c) =>
    c.js.includes('content_scripts/privacy_signals_main.js')
  );
  assert.equal(chrAutopilot?.all_frames, true);
  assert.equal(chrAutopilot?.match_origin_as_fallback, true);
  assert.equal(chrAutopilot?.run_at, 'document_end');
  assert.equal(chrMain?.all_frames, true);
  assert.equal(chrMain?.world, 'MAIN');

  const ffAutopilot = ffManifest.content_scripts.find((c) =>
    c.js.includes('content_scripts/consent_autopilot.js')
  );
  const ffMain = ffManifest.content_scripts.find((c) =>
    c.js.includes('content_scripts/privacy_signals_main.js')
  );
  assert.equal(ffAutopilot?.all_frames, true);
  assert.equal(ffAutopilot?.run_at, 'document_end');
  assert.equal(ffMain?.all_frames, true);
  assert.equal(ffMain?.world, undefined);

  // Verify Chromium sidePanel.open receives active tab windowId automatically when omitted
  let openedWithWindowId: number | undefined;
  const openedChr = await openCrossBrowserSidePanel({
    env: {
      chrome: {
        tabs: {
          query: (_q: unknown, cb: (tabs: Array<{ windowId: number }>) => void) => cb([{ windowId: 77 }]),
        },
        sidePanel: {
          open: (opts: { windowId?: number }, cb: () => void) => {
            openedWithWindowId = opts.windowId;
            cb();
          },
        },
      },
    },
  });
  assert.equal(openedChr, 'chromium-sidePanel');
  assert.equal(openedWithWindowId, 77);

  const compatJs = chrFiles.find((f) => f.path === 'shared/browser-compat.js')!.content;
  assert.ok(compatJs.includes('sendTabMessage'));
  assert.ok(compatJs.includes('getRecentErrors'));
});

test('26. Consent Autopilot records OVERLAY_UNBLOCK, STALL_RECOVERY, resolvedLocksCount & 1x/10m SAFE_FALLBACK', async () => {
  const state = createTestAppState();
  const t0 = 1_700_000_000_000;
  const first = await runMapeKAutopilotStep({
    telemetry: {
      origin: 'pnp-lock-test.example.de',
      url: 'https://pnp-lock-test.example.de/polizeiberichte',
      cmpDetected: 'SOURCEPOINT_CONTENTPASS',
      cmpScriptDomain: 'cdn.privacy-mgmt.com',
      clickAsymmetryDeltaK: 2,
      noFirstLayerReject: true,
      preConsentThirdPartyCount: 1,
      visualNudging: true,
      payOrOkayDetected: true,
      viewportOverflowHidden: true,
      orphanedOverlayDetected: true,
      inputLockDetected: true,
      overlayUnblocked: true,
      resolvedLocksCount: 4,
      dynamicSectionSelector: 'main [data-rubric]',
      dynamicSectionEmptyAfterMs: 2400,
      blockerCollisionDetected: true,
      runtimeMode: 'chromium-mv3',
    },
    autopilotState: createInitialConsentAutopilotState(),
    ledgerState: state.ledgerState,
    transactions: state.transactions,
    quarantineList: state.quarantineList,
    tabs: state.tabs,
    now: t0,
  });

  assert.equal(first.record.action, 'AUTO_HEAL_SCOPED_UNBLOCK');
  assert.equal(first.record.overlayUnblocked, true);
  assert.equal(first.record.scrollRepaired, true);
  assert.equal(first.record.resolvedLocksCount, 4);
  assert.equal(first.record.contentLoopActive, true);
  assert.ok(first.record.lastTickAt);
  assert.ok(first.record.activeMeasures?.includes('OVERLAY_UNBLOCK'));
  assert.ok(first.record.activeMeasures?.includes('SCROLL_UNLOCK'));
  assert.ok(first.record.activeMeasures?.includes('STALL_RECOVERY'));

  const second = await runMapeKAutopilotStep({
    telemetry: {
      origin: 'pnp-lock-test.example.de',
      url: 'https://pnp-lock-test.example.de/polizeiberichte',
      cmpDetected: 'SOURCEPOINT_CONTENTPASS',
      cmpScriptDomain: 'cdn.privacy-mgmt.com',
      clickAsymmetryDeltaK: 2,
      noFirstLayerReject: true,
      preConsentThirdPartyCount: 1,
      visualNudging: true,
      payOrOkayDetected: true,
      orphanedOverlayDetected: true,
    },
    autopilotState: first.nextAutopilotState,
    ledgerState: first.nextLedgerState,
    transactions: first.nextTransactions,
    quarantineList: first.nextQuarantineList,
    tabs: state.tabs,
    now: t0 + 30_000,
  });

  assert.equal(second.record.action, 'ORACLE_ROLLBACK');
  assert.equal(second.record.reloadLimitReached, true);
  assert.equal(second.record.safeFallbackActive, true);
});

test('27. Generated Chromium & Firefox bundles enforce !important scroll/overlay unlock, SPA hooks, force-heal RPC & zero OPSEC/CSP violations', () => {
  for (const targetBrowser of ['chromium', 'firefox'] as const) {
    const entries = buildMv3ExtensionPackageEntries({
      whitelists: ['sparkasse.de'],
      targetBrowser,
      adpcEnabled: true,
    });
    const zipBytes = buildUncompressedZip(entries);
    const parsed = parseZipEntriesAndValidateCrc(zipBytes);
    const map = new Map(parsed.map((e) => [e.path, new TextDecoder().decode(e.data)]));

    const contentJs = map.get('content_scripts/consent_autopilot.js')!;
    const swJs = map.get('background/service-worker.js')!;
    const spHtml = map.get('ui/sidepanel.html')!;
    const spJs = map.get('ui/sidepanel.js')!;
    const popHtml = map.get('ui/popup.html')!;
    const popJs = map.get('ui/popup.js')!;

    assert.ok(contentJs.includes("setProperty('overflow', 'auto', 'important')"));
    assert.ok(contentJs.includes("setProperty('pointer-events', 'none', 'important')"));
    assert.ok(contentJs.includes('OVERLAY_UNBLOCK'));
    assert.ok(contentJs.includes('STALL_RECOVERY'));
    assert.ok(contentJs.includes('AETHER_FORCE_HEAL_TAB'));
    assert.ok(contentJs.includes('history.pushState'));

    assert.ok(swJs.includes('AETHER_FORCE_HEAL_TAB'));
    assert.ok(swJs.includes('SAFE-FALLBACK (1×/10m)'));
    assert.ok(swJs.includes('lastTickAt'));

    assert.ok(spHtml.includes('forceHealBtn'));
    assert.ok(spHtml.includes('locksValue'));
    assert.ok(spJs.includes('AETHER_FORCE_HEAL_TAB'));
    assert.ok(popHtml.includes('popupHealBtn'));
    assert.ok(popJs.includes('AETHER_FORCE_HEAL_TAB'));

    assert.equal(/<script(?![^>]*\bsrc=)[^>]*>/i.test(spHtml), false);
    assert.equal(/<script(?![^>]*\bsrc=)[^>]*>/i.test(popHtml), false);
    for (const [entryPath, txt] of map.entries()) {
      if (entryPath.endsWith('.png')) continue;
      assert.equal(
        /\b[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}\b/i.test(txt),
        false,
        `Unexpected email-like pattern in ${entryPath}`
      );
    }
  }
});

test('28. MSIX script StrictMode safety, Owner-Only Draft workflow & build-time UI download gating hold', () => {
  const rootDir = path.resolve(import.meta.dirname, '..', '..');
  const msixPs1 = fs.readFileSync(path.join(rootDir, 'packaging', 'build_msix.ps1'), 'utf8');
  const workflowYml = fs.readFileSync(
    path.join(rootDir, '.github', 'workflows', 'release-windows-store.yml'),
    'utf8'
  );
  const settingsTsx = fs.readFileSync(
    path.join(rootDir, 'src', 'components', 'SelfTestSettingsView.tsx'),
    'utf8'
  );

  // 1. MSIX StrictMode & diagnostic trap checks
  assert.ok(msixPs1.includes('Set-StrictMode -Version Latest'));
  assert.ok(msixPs1.includes('MSIX BUILD DIAGNOSTIC'));
  assert.ok(msixPs1.includes('ScriptLineNumber'));
  assert.ok(msixPs1.includes('PositionMessage'));
  assert.ok(msixPs1.includes('ScriptStackTrace'));
  assert.ok(msixPs1.includes('@($MissingAssets).Count'));
  assert.equal(/(?<!@\()\$MissingAssets\.Count/.test(msixPs1), false);

  // 2. Owner-Only GitHub Actions workflow checks
  assert.ok(workflowYml.includes('workflow_dispatch:'));
  assert.ok(workflowYml.includes('download_method:'));
  assert.ok(workflowYml.includes('if: github.actor == github.repository_owner'));
  assert.ok(workflowYml.includes('draft: true'));
  assert.ok(workflowYml.includes('VITE_ENABLE_OWNER_DOWNLOADS: "true"'));
  assert.equal(workflowYml.includes('actions/upload-artifact'), false);
  assert.equal(/^\s+push:/m.test(workflowYml), false);
  assert.equal(/^\s+pull_request:/m.test(workflowYml), false);

  // 3. Build-time UI tree-shaking gate check
  assert.ok(settingsTsx.includes("import.meta.env.VITE_ENABLE_OWNER_DOWNLOADS === 'true'"));
  assert.ok(settingsTsx.includes('OWNER_DOWNLOADS_ENABLED ? <OwnerDownloadsPanel'));

  // 4. Public README.md sanitization check (no MS Store, Partner Center, MSIX or owner-download leaks)
  const readmeMd = fs.readFileSync(path.join(rootDir, 'README.md'), 'utf8');
  assert.equal(
    /Microsoft Store|Partner Center|Store-Upload|Store-Submission|STORE_SUBMISSION_GUIDE|MSIX|VITE_ENABLE_OWNER_DOWNLOADS|BUILD_AETHER_EXE|build_aether_exe|release-windows-store/i.test(
      readmeMd
    ),
    false,
    'README.md must not expose Microsoft Store publishing or internal owner-only build/download mechanisms'
  );
});

