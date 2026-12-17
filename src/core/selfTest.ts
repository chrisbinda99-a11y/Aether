import { createInitialDataset, createInitialLedgerState } from './auditEngine';
import {
  detectBrowserRuntimeMode,
  FIREFOX_GECKO_EXTENSION_ID,
  invokeExtensionApi,
  isSameSiteHost,
  purgeOriginCrossBrowser,
} from './browserCompat';
import {
  calculateConsentFairnessIndex,
  createInitialConsentAutopilotState,
  executeEphemeralTabClosePurge,
  isForbiddenAcceptOrPayLabel,
  runMapeKAutopilotStep,
} from './consentAutopilot';
import { finalizeCanaryWithOracle, runAbScientificBenchmark, simulateDryRun, startCanaryFix } from './fixerEngine';
import { buildPrivacySignalDnrRules, generateMv3ExtensionFiles } from './mv3Bundle';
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

  // Test 6: MAPE-K Consent-Autopilot (CFI, Negative-Guard, Anti-Loop Auto-Heal, Ephemeral Purge)
  const t6Start = performance.now();
  const cfiDark = calculateConsentFairnessIndex({
    clickAsymmetryDeltaK: 2,
    noFirstLayerReject: true,
    preConsentThirdPartyCount: 2,
    visualNudging: true,
    payOrOkayDetected: true,
  });
  const guardOk =
    isForbiddenAcceptOrPayLabel('Alle akzeptieren') &&
    isForbiddenAcceptOrPayLabel('Pur-Abo abschließen') &&
    !isForbiddenAcceptOrPayLabel('Alle ablehnen');
  const auto0 = createInitialConsentAutopilotState();
  const nowMs = 1_700_000_000_000;
  const break1 = await runMapeKAutopilotStep({
    telemetry: {
      origin: 'verlag-test.example',
      url: 'https://verlag-test.example/news',
      cmpDetected: 'SOURCEPOINT_CONTENTPASS',
      cmpScriptDomain: 'cdn.privacy-mgmt.com',
      clickAsymmetryDeltaK: 2,
      noFirstLayerReject: true,
      preConsentThirdPartyCount: 2,
      visualNudging: true,
      payOrOkayDetected: true,
      cmpHangMs: 3200,
      blockedCmpFrame: true,
    },
    autopilotState: auto0,
    ledgerState: testState.ledgerState,
    transactions: testState.transactions,
    quarantineList: testState.quarantineList,
    tabs: testState.tabs,
    now: nowMs,
  });
  const break2 = await runMapeKAutopilotStep({
    telemetry: {
      origin: 'verlag-test.example',
      url: 'https://verlag-test.example/news',
      cmpDetected: 'SOURCEPOINT_CONTENTPASS',
      cmpScriptDomain: 'cdn.privacy-mgmt.com',
      clickAsymmetryDeltaK: 2,
      noFirstLayerReject: true,
      preConsentThirdPartyCount: 2,
      visualNudging: true,
      payOrOkayDetected: true,
      cmpHangMs: 3200,
      blockedCmpFrame: true,
    },
    autopilotState: break1.nextAutopilotState,
    ledgerState: break1.nextLedgerState,
    transactions: break1.nextTransactions,
    quarantineList: break1.nextQuarantineList,
    tabs: testState.tabs,
    now: nowMs + 60_000,
  });
  const armed = await runMapeKAutopilotStep({
    telemetry: {
      origin: 'paywall-news.example',
      url: 'https://paywall-news.example/',
      cmpDetected: 'SOURCEPOINT_CONTENTPASS',
      clickAsymmetryDeltaK: 2,
      noFirstLayerReject: true,
      preConsentThirdPartyCount: 1,
      visualNudging: true,
      payOrOkayDetected: true,
    },
    autopilotState: auto0,
    ledgerState: testState.ledgerState,
    transactions: testState.transactions,
    quarantineList: testState.quarantineList,
    tabs: testState.tabs,
    now: nowMs,
  });
  const purged = await executeEphemeralTabClosePurge({
    origin: 'paywall-news.example',
    remainingTabsCount: 0,
    autopilotState: armed.nextAutopilotState,
    ledgerState: armed.nextLedgerState,
    transactions: armed.nextTransactions,
    tabs: testState.tabs,
    now: nowMs + 1000,
  });
  const t6Duration = Number((performance.now() - t6Start).toFixed(2));
  results.push({
    id: 'test_consent_mapek',
    name: 'GDPR MAPE-K Consent-Autopilot (CFI, Anti-Loop & Ephemeral Purge)',
    passed:
      cfiDark.score === 0 &&
      guardOk &&
      break1.record.action === 'AUTO_HEAL_SCOPED_UNBLOCK' &&
      break2.record.action === 'ORACLE_ROLLBACK' &&
      armed.record.action === 'AUTO_ARM_EPHEMERAL' &&
      purged.purged,
    durationMs: t6Duration,
    details: `CFI=${cfiDark.score}; Negative-Guard OK; Anti-Loop (${break1.record.action} -> ${break2.record.action}); Ephemeral Purge=${purged.purged}.`,
  });

  // Test 7: MV3 Privacy Signals DNR (Sec-GPC: 1 & 3P-only Referer) + Strict CSP
  const t7Start = performance.now();
  const privacyRules = buildPrivacySignalDnrRules(testState.ledgerState.whitelists);
  const gpcRule = privacyRules.find((r) =>
    r.action.requestHeaders?.some((h) => h.header === 'Sec-GPC' && h.value === '1')
  );
  const refRule = privacyRules.find((r) =>
    r.action.requestHeaders?.some((h) => h.header === 'Referer' && h.operation === 'remove')
  );
  const mv3Files = generateMv3ExtensionFiles({ whitelists: testState.ledgerState.whitelists });
  const manifest = JSON.parse(mv3Files.find((f) => f.path === 'manifest.json')!.content) as {
    permissions: string[];
    content_scripts: Array<{ world?: string; js: string[] }>;
  };
  const sidepanelHtml = mv3Files.find((f) => f.path === 'ui/sidepanel.html')!.content;
  const mv3PrivacyOk =
    Boolean(gpcRule) &&
    refRule?.condition.domainType === 'thirdParty' &&
    manifest.permissions.includes('browsingData') &&
    manifest.permissions.includes('cookies') &&
    manifest.content_scripts.some((c) => c.world === 'MAIN') &&
    !/<script(?![^>]*\bsrc=)[^>]*>/i.test(sidepanelHtml);
  const t7Duration = Number((performance.now() - t7Start).toFixed(2));
  results.push({
    id: 'test_mv3_privacy_signals',
    name: 'MV3 Privacy Signals (Sec-GPC, 3P-only Referer, MAIN-World & Strict CSP)',
    passed: mv3PrivacyOk,
    durationMs: t7Duration,
    details: mv3PrivacyOk
      ? 'Sec-GPC: 1 & Referer strip (domainType=thirdParty only) verified; MV3 permissions & MAIN-world script valid.'
      : 'MV3 privacy signals or manifest constraints failed validation.',
  });

  // Test 8: Cross-Browser Runtime Compat (Chromium MV3 & Firefox WebExtension)
  const t8Start = performance.now();
  const ffMode = detectBrowserRuntimeMode({
    browser: { sidebarAction: {}, runtime: { id: FIREFOX_GECKO_EXTENSION_ID } },
    navigator: { userAgent: 'Mozilla/5.0 Gecko Firefox/135.0' },
  });
  const cbResult = await invokeExtensionApi<string>(
    {
      ping: (val: string, cb: (r: string) => void) => cb(`cb:${val}`),
    },
    'ping',
    undefined,
    'ok'
  );
  const ffFiles = generateMv3ExtensionFiles({
    whitelists: testState.ledgerState.whitelists,
    targetBrowser: 'firefox',
  });
  const ffManifest = JSON.parse(ffFiles.find((f) => f.path === 'manifest.json')!.content) as {
    permissions: string[];
    sidebar_action?: { default_panel: string };
    background?: { scripts?: string[] };
    browser_specific_settings?: { gecko?: { id?: string } };
  };
  let ffPurgeHostnamesOk = false;
  const purgeRes = await purgeOriginCrossBrowser({
    originHost: 'trackers.example.de',
    env: {
      browser: {
        sidebarAction: {},
        runtime: { id: FIREFOX_GECKO_EXTENSION_ID },
        browsingData: {
          remove: async (opts: { hostnames?: string[] }) => {
            ffPurgeHostnamesOk = Boolean(opts.hostnames?.includes('trackers.example.de'));
          },
        },
        cookies: { getAll: async () => [], remove: async () => {} },
      },
    },
  });
  const compatOk =
    ffMode === 'firefox' &&
    cbResult === 'cb:ok' &&
    ffManifest.browser_specific_settings?.gecko?.id === FIREFOX_GECKO_EXTENSION_ID &&
    Boolean(ffManifest.sidebar_action?.default_panel) &&
    Boolean(ffManifest.background?.scripts?.includes('background/service-worker.js')) &&
    !ffManifest.permissions.includes('sidePanel') &&
    ffFiles.some((f) => f.path === 'shared/browser-compat.js') &&
    purgeRes.browsingDataRemoved &&
    purgeRes.method === 'firefox-hostnames' &&
    ffPurgeHostnamesOk;
  const t8Duration = Number((performance.now() - t8Start).toFixed(2));
  results.push({
    id: 'test_cross_browser_compat',
    name: 'Cross-Browser Compat (Firefox sidebar_action / gecko ID & browser ?? chrome)',
    passed: compatOk,
    durationMs: t8Duration,
    details: compatOk
      ? 'Firefox WebExtension manifest, sidebar_action, browser ?? chrome callback/Promise adapter & hostnames purge verified.'
      : 'Cross-browser Firefox/Chromium compatibility check failed.',
  });

  // Test 9: Dynamic Portal Anti-Stall & Same-Site Subpage Purge Guard
  const t9Start = performance.now();
  const portalStall = await runMapeKAutopilotStep({
    telemetry: {
      origin: 'regio-portal.example.de',
      url: 'https://regio-portal.example.de/lokales/polizeiberichte/',
      cmpDetected: 'SOURCEPOINT_CONTENTPASS',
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
      runtimeMode: 'firefox',
    },
    autopilotState: auto0,
    ledgerState: testState.ledgerState,
    transactions: testState.transactions,
    quarantineList: testState.quarantineList,
    tabs: testState.tabs,
    now: nowMs,
  });
  const sameSiteArmed = await runMapeKAutopilotStep({
    telemetry: {
      origin: 'regio-portal.example.de',
      url: 'https://regio-portal.example.de/lokales/polizeiberichte/artikel-1',
      cmpDetected: 'SOURCEPOINT_CONTENTPASS',
      clickAsymmetryDeltaK: 2,
      noFirstLayerReject: true,
      preConsentThirdPartyCount: 1,
      visualNudging: true,
      payOrOkayDetected: true,
      candidateButtons: ['Akzeptieren & weiter', 'Pur-Abo'],
    },
    autopilotState: portalStall.nextAutopilotState,
    ledgerState: portalStall.nextLedgerState,
    transactions: portalStall.nextTransactions,
    quarantineList: portalStall.nextQuarantineList,
    tabs: testState.tabs,
    now: nowMs + 600,
  });
  const sameSiteHeld = await executeEphemeralTabClosePurge({
    origin: 'regio-portal.example.de',
    remainingTabsCount: 0,
    openTabHosts: ['www.regio-portal.example.de'],
    autopilotState: sameSiteArmed.nextAutopilotState,
    ledgerState: sameSiteArmed.nextLedgerState,
    transactions: sameSiteArmed.nextTransactions,
    tabs: testState.tabs,
    now: nowMs + 1200,
  });
  const t9Duration = Number((performance.now() - t9Start).toFixed(2));
  const portalOk =
    portalStall.record.action === 'AUTO_HEAL_SCOPED_UNBLOCK' &&
    portalStall.record.stallDiagnosis === 'blocker_collision' &&
    portalStall.record.dynamicSectionRecovered === true &&
    portalStall.record.sameSiteRefererPreserved === true &&
    sameSiteArmed.record.action === 'AUTO_ARM_EPHEMERAL' &&
    isSameSiteHost('regio-portal.example.de', 'www.regio-portal.example.de') &&
    !sameSiteHeld.purged &&
    sameSiteHeld.reason === 'tabs_still_open';
  results.push({
    id: 'test_dynamic_portal_antistall',
    name: 'Dynamic Portal Anti-Stall (Blocker Collision & Same-Site Tab Purge Guard)',
    passed: portalOk,
    durationMs: t9Duration,
    details: portalOk
      ? 'Blocker collision detected, rubric unlocked without container loss, Same-Site subpage held Ephemeral Purge cleanly.'
      : 'Dynamic portal anti-stall or same-site purge guard failed.',
  });

  // Test 10: Overlay/Scroll Unblock, Stall Recovery (1x/10m Safe-Fallback) & Cross-Browser Manifest Hardening
  const t10Start = performance.now();
  const lockHeal1 = await runMapeKAutopilotStep({
    telemetry: {
      origin: 'portal-lock.example.de',
      url: 'https://portal-lock.example.de/lokales/news',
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
      resolvedLocksCount: 3,
      overlayUnblocked: true,
      dynamicSectionSelector: 'main [data-rubric]',
      dynamicSectionEmptyAfterMs: 2200,
      blockerCollisionDetected: true,
    },
    autopilotState: auto0,
    ledgerState: testState.ledgerState,
    transactions: testState.transactions,
    quarantineList: testState.quarantineList,
    tabs: testState.tabs,
    now: nowMs,
  });
  const lockHeal2 = await runMapeKAutopilotStep({
    telemetry: {
      origin: 'portal-lock.example.de',
      url: 'https://portal-lock.example.de/lokales/news',
      cmpDetected: 'SOURCEPOINT_CONTENTPASS',
      cmpScriptDomain: 'cdn.privacy-mgmt.com',
      clickAsymmetryDeltaK: 2,
      noFirstLayerReject: true,
      preConsentThirdPartyCount: 1,
      visualNudging: true,
      payOrOkayDetected: true,
      orphanedOverlayDetected: true,
    },
    autopilotState: lockHeal1.nextAutopilotState,
    ledgerState: lockHeal1.nextLedgerState,
    transactions: lockHeal1.nextTransactions,
    quarantineList: lockHeal1.nextQuarantineList,
    tabs: testState.tabs,
    now: nowMs + 45_000,
  });
  const chrManifestParsed = JSON.parse(mv3Files.find((f) => f.path === 'manifest.json')!.content) as {
    commands?: Record<string, { suggested_key?: { default?: string } }>;
    content_scripts: Array<{ all_frames?: boolean; js: string[] }>;
  };
  const ffManifestParsed = JSON.parse(ffFiles.find((f) => f.path === 'manifest.json')!.content) as {
    commands?: Record<string, { suggested_key?: { default?: string } }>;
    content_scripts: Array<{ all_frames?: boolean; js: string[] }>;
  };
  const overlayUnlockOk =
    lockHeal1.record.action === 'AUTO_HEAL_SCOPED_UNBLOCK' &&
    Boolean(lockHeal1.record.activeMeasures?.includes('OVERLAY_UNBLOCK')) &&
    Boolean(lockHeal1.record.activeMeasures?.includes('SCROLL_UNLOCK')) &&
    Boolean(lockHeal1.record.activeMeasures?.includes('STALL_RECOVERY')) &&
    (lockHeal1.record.resolvedLocksCount ?? 0) >= 3 &&
    lockHeal2.record.action === 'ORACLE_ROLLBACK' &&
    lockHeal2.record.safeFallbackActive === true &&
    lockHeal2.record.reloadLimitReached === true &&
    chrManifestParsed.commands?.['toggle-sidepanel']?.suggested_key?.default === 'Alt+Shift+S' &&
    ffManifestParsed.commands?._execute_sidebar_action?.suggested_key?.default === 'Alt+Shift+S' &&
    chrManifestParsed.content_scripts.some((c) => c.all_frames && c.js.includes('content_scripts/consent_autopilot.js')) &&
    ffManifestParsed.content_scripts.some((c) => c.all_frames && c.js.includes('content_scripts/consent_autopilot.js'));
  const t10Duration = Number((performance.now() - t10Start).toFixed(2));
  results.push({
    id: 'test_overlay_unblock_crossbrowser',
    name: 'Overlay/Scroll Unblock, Stall Recovery (1x/10m) & Cross-Browser all_frames',
    passed: overlayUnlockOk,
    durationMs: t10Duration,
    details: overlayUnlockOk
      ? `OVERLAY_UNBLOCK + SCROLL_UNLOCK + STALL_RECOVERY verified (locks=${lockHeal1.record.resolvedLocksCount}); 1x/10m SAFE_FALLBACK active; Chromium & Firefox all_frames + Alt+Shift+S valid.`
      : 'Overlay unblock, Safe-Fallback limit, or all_frames manifest check failed.',
  });

  return results;
}
