import { addDomainQuarantine, evaluateBreakageOracle } from './breakageOracle';
import { cloneLedgerState, createTransactionSnapshot } from './rollbackLedger';
import { checkSafeDomainProtection } from './safeDomains';
import type {
  AbBenchmarkResult,
  AppState,
  AuditFinding,
  BreakageSignals,
  BrowserTabSession,
  CanaryTrial,
  DnrRuleRecord,
  ScientificProfile,
  TransactionSnapshot,
} from './schemas';
import {
  generateNormalSamples,
  mulberry32,
  percentile95,
  welchTTest,
} from './statistics';
import { calculateSwdmV4, computeTabHealthScore } from './swdm';

export interface DryRunPreview {
  finding: AuditFinding;
  blockedBySafeDomain: boolean;
  safeDomainReasons: string[];
  dnrRulePreview: DnrRuleRecord | null;
  reversible: boolean;
  requiresIrreversibleConfirm: boolean;
  estimatedSavedMb: number;
  estimatedSavedMs: number;
  estimatedSavedCo2Grams: number;
  summary: string;
}

export function simulateDryRun(state: AppState, findingId: string): DryRunPreview | null {
  const finding = state.findings.find((f) => f.id === findingId);
  if (!finding || !finding.recommendedAction) return null;

  const tab = state.tabs.find((t) => t.origin === finding.origin);
  const safeCheck = checkSafeDomainProtection(
    finding.origin,
    state.ledgerState.whitelists,
    state.ledgerState.domainPolicies,
    tab
  );

  const action = finding.recommendedAction;
  const dnrRulePreview: DnrRuleRecord | null = action.dnrRuleDraft
    ? {
        ...action.dnrRuleDraft,
        origin: finding.origin,
        sourceActionId: action.actionId,
        phase: 'canary',
        createdAt: Date.now(),
        enabled: true,
        description: action.dryRunSummary,
      }
    : null;

  const swdm = calculateSwdmV4(finding.metrics.transferBytes, {
    greenHosting: state.greenHosting,
    returnVisitorRatio: state.returnVisitorRatio,
    dataCacheRatio: state.dataCacheRatio,
  });

  return {
    finding,
    blockedBySafeDomain: safeCheck.protected,
    safeDomainReasons: safeCheck.reasons,
    dnrRulePreview,
    reversible: action.reversible,
    requiresIrreversibleConfirm: !action.reversible,
    estimatedSavedMb: Number(swdm.megabytes.toFixed(2)),
    estimatedSavedMs: finding.metrics.loafBlockingMs,
    estimatedSavedCo2Grams: Number(swdm.co2Grams.toFixed(3)),
    summary: action.dryRunSummary,
  };
}

export function isEligibleForProfile(
  finding: AuditFinding,
  profile: ScientificProfile
): boolean {
  if (finding.status !== 'open' || !finding.recommendedAction) return false;
  if (finding.classification === 'essential') return false;

  if (profile === 'conservative') {
    return (
      finding.recommendedAction.type === 'dnr_strip_params' ||
      finding.category === 'error' ||
      finding.recommendedAction.type === 'tab_dedupe'
    );
  }
  if (profile === 'balanced') {
    return (
      finding.classification === 'redundant_or_broken' ||
      finding.classification === 'mixed' ||
      finding.recommendedAction.type === 'tab_dedupe' ||
      finding.recommendedAction.type === 'bookmark_archive'
    );
  }
  // strict
  return finding.reversible;
}

export async function startCanaryFix(
  state: AppState,
  findingId: string,
  options?: { trigger?: TransactionSnapshot['trigger']; bypassSafeDomain?: boolean; now?: number }
): Promise<{
  nextState: AppState;
  tx: TransactionSnapshot | null;
  canary: CanaryTrial | null;
  error?: string;
}> {
  const now = options?.now ?? Date.now();
  const finding = state.findings.find((f) => f.id === findingId);
  if (!finding || !finding.recommendedAction) {
    return { nextState: state, tx: null, canary: null, error: 'NO_ACTION_AVAILABLE' };
  }

  const tab = state.tabs.find((t) => t.origin === finding.origin);
  const safeCheck = checkSafeDomainProtection(
    finding.origin,
    state.ledgerState.whitelists,
    state.ledgerState.domainPolicies,
    tab
  );
  if (safeCheck.protected && !options?.bypassSafeDomain) {
    return {
      nextState: state,
      tx: null,
      canary: null,
      error: `SAFE_DOMAIN_PROTECTED:${safeCheck.reasons.join(',')}`,
    };
  }

  const preState = state.ledgerState;
  const postState = cloneLedgerState(preState);
  const action = finding.recommendedAction;

  let nextTabs = [...state.tabs];
  let nextExtensions = [...state.extensions];
  let nextStorage = [...state.storageBuckets];
  let nextBookmarks = [...state.bookmarks];
  let createdRuleId: number | null = null;

  if (action.dnrRuleDraft) {
    createdRuleId = action.dnrRuleDraft.id;
    const exists = postState.dynamicRules.some((r) => r.id === createdRuleId);
    if (!exists) {
      postState.dynamicRules.push({
        ...action.dnrRuleDraft,
        origin: finding.origin,
        sourceActionId: action.actionId,
        phase: 'canary',
        createdAt: now,
        enabled: true,
        description: action.dryRunSummary,
      });
    }
  } else if (action.type === 'tab_dedupe' || action.type === 'tab_discard') {
    const targetTabId = tab?.duplicateOfTabId ? tab.tabId : 103;
    if (action.type === 'tab_dedupe') {
      const closedTab = nextTabs.find((t) => t.duplicateOfTabId !== null && t.origin === finding.origin);
      if (closedTab) {
        postState.closedDuplicateTabs.push(closedTab.url);
        nextTabs = nextTabs.filter((t) => t.tabId !== closedTab.tabId);
      }
    } else {
      postState.discardedTabs.push(targetTabId);
      nextTabs = nextTabs.map((t) => (t.tabId === targetTabId ? { ...t, discarded: true } : t));
    }
  } else if (action.type === 'ext_disable') {
    if (!postState.disabledExtensions.includes(action.target)) {
      postState.disabledExtensions.push(action.target);
    }
    nextExtensions = nextExtensions.map((ext) =>
      ext.id === action.target ? { ...ext, enabled: false } : ext
    );
  } else if (action.type === 'cookie_clean' || action.type === 'storage_clean' || action.type === 'sw_unregister') {
    postState.cleanedStorageKeys.push(`${finding.origin}:${action.type}`);
    nextStorage = nextStorage.filter(
      (b) => !(b.origin === finding.origin && (action.type === 'sw_unregister' ? b.kind === 'serviceWorker' : b.kind === 'cookie_3p'))
    );
  } else if (action.type === 'bookmark_archive') {
    postState.archivedBookmarks.push(action.target);
    nextBookmarks = nextBookmarks.map((b) =>
      b.issue !== 'healthy' ? { ...b, archived: true } : b
    );
  }

  const parentTxId =
    state.transactions.length > 0
      ? state.transactions[state.transactions.length - 1].txId
      : null;

  const isImmediateNonDnr = !action.dnrRuleDraft;
  const tx = await createTransactionSnapshot({
    parentTxId,
    trigger: options?.trigger ?? 'manual',
    actionSummary: `${finding.origin}: ${action.dryRunSummary}`,
    origin: finding.origin,
    reversible: action.reversible,
    preState,
    postState,
    status: isImmediateNonDnr ? 'committed' : 'canary',
    timestamp: now,
  });

  const nextFindings = state.findings.map((f) =>
    f.id === findingId
      ? { ...f, status: (isImmediateNonDnr ? 'fixed' : 'canary') as AuditFinding['status'] }
      : f
  );

  nextTabs = nextTabs.map((t) => ({
    ...t,
    healthScore: computeTabHealthScore(t, nextFindings),
  }));

  const canary: CanaryTrial | null = isImmediateNonDnr
    ? null
    : {
        txId: tx.txId,
        findingId,
        origin: finding.origin,
        tabId: tab?.tabId ?? state.selectedTabId,
        ruleId: createdRuleId,
        startedAt: now,
        expiresAt: now + state.scheduler.canaryWindowSeconds * 1000,
        actionSummary: action.dryRunSummary,
      };

  const nextState: AppState = {
    ...state,
    panicModeActive: false,
    ledgerState: postState,
    transactions: [...state.transactions, tx],
    activeCanaries: canary ? [...state.activeCanaries, canary] : state.activeCanaries,
    tabs: nextTabs,
    findings: nextFindings,
    extensions: nextExtensions,
    storageBuckets: nextStorage,
    bookmarks: nextBookmarks,
  };

  return { nextState, tx, canary };
}

export async function finalizeCanaryWithOracle(
  state: AppState,
  txId: string,
  signals: BreakageSignals,
  now = Date.now()
): Promise<{
  nextState: AppState;
  decision: 'pass' | 'warn' | 'auto_rollback';
  riskScore: number;
}> {
  const canary = state.activeCanaries.find((c) => c.txId === txId);
  const targetTx = state.transactions.find((t) => t.txId === txId);
  if (!canary || !targetTx) {
    return { nextState: state, decision: 'pass', riskScore: 0 };
  }

  const report = evaluateBreakageOracle({
    tabId: canary.tabId,
    origin: canary.origin,
    txId: canary.txId,
    signals,
    timestamp: now,
  });

  if (report.decision === 'auto_rollback') {
    const rolledBackLedger = cloneLedgerState(targetTx.preState);
    const parentTxId = state.transactions[state.transactions.length - 1]?.txId ?? null;
    const rollbackTx = await createTransactionSnapshot({
      parentTxId,
      trigger: 'rollback',
      actionSummary: `Watchdog Auto-Rollback (${canary.origin}): Risk ${report.riskScore}/100`,
      origin: canary.origin,
      reversible: true,
      preState: state.ledgerState,
      postState: rolledBackLedger,
      status: 'committed',
      breakageReport: report,
      timestamp: now,
    });

    const nextFindings = state.findings.map((f) =>
      f.id === canary.findingId ? { ...f, status: 'open' as const } : f
    );
    const nextQuarantine = addDomainQuarantine(state.quarantineList, {
      origin: canary.origin,
      ruleId: canary.ruleId,
      reason: `Breakage Oracle Risk ${report.riskScore}/100 (JSΔ=${signals.jsErrorsDelta}, TextDrop=${Math.round(signals.visibleTextDropRatio * 100)}%, 1P=${signals.firstPartyFailure})`,
      riskScore: report.riskScore,
      quarantinedAt: now,
    });

    const updatedLedgerWithPolicy = cloneLedgerState(rolledBackLedger);
    updatedLedgerWithPolicy.domainPolicies[canary.origin] = 'quarantined';

    const nextTransactions = state.transactions
      .map((t) =>
        t.txId === txId ? { ...t, status: 'rolled_back' as const, breakageReport: report } : t
      )
      .concat(rollbackTx);

    return {
      decision: 'auto_rollback',
      riskScore: report.riskScore,
      nextState: {
        ...state,
        ledgerState: updatedLedgerWithPolicy,
        transactions: nextTransactions,
        activeCanaries: state.activeCanaries.filter((c) => c.txId !== txId),
        quarantineList: nextQuarantine,
        findings: nextFindings,
        tabs: state.tabs.map((t) => ({
          ...t,
          healthScore: computeTabHealthScore(t, nextFindings),
        })),
      },
    };
  }

  // Phase 2 Commit: promote canary rule to committed persistent dynamic rule
  const committedLedger = cloneLedgerState(state.ledgerState);
  committedLedger.dynamicRules = committedLedger.dynamicRules.map((r) =>
    r.id === canary.ruleId ? { ...r, phase: 'committed' as const } : r
  );

  const nextFindings = state.findings.map((f) =>
    f.id === canary.findingId ? { ...f, status: 'fixed' as const } : f
  );

  const nextTabs: BrowserTabSession[] = state.tabs.map((t) => {
    if (t.origin !== canary.origin) return t;
    const fixedFinding = state.findings.find((f) => f.id === canary.findingId);
    const reducedLoaf = fixedFinding
      ? Math.max(8, t.loafBlockingMs - fixedFinding.metrics.loafBlockingMs)
      : t.loafBlockingMs;
    const reducedBytes = fixedFinding
      ? Math.max(120_000, t.transferBytes - fixedFinding.metrics.transferBytes)
      : t.transferBytes;
    const updatedTab = {
      ...t,
      loafBlockingMs: reducedLoaf,
      transferBytes: reducedBytes,
    };
    return {
      ...updatedTab,
      healthScore: computeTabHealthScore(updatedTab, nextFindings),
    };
  });

  return {
    decision: report.decision,
    riskScore: report.riskScore,
    nextState: {
      ...state,
      ledgerState: committedLedger,
      transactions: state.transactions.map((t) =>
        t.txId === txId
          ? { ...t, status: 'committed' as const, breakageReport: report }
          : t
      ),
      activeCanaries: state.activeCanaries.filter((c) => c.txId !== txId),
      findings: nextFindings,
      tabs: nextTabs,
    },
  };
}

export async function rollbackToSnapshot(
  state: AppState,
  targetTxId: string,
  now = Date.now()
): Promise<AppState> {
  const targetTx = state.transactions.find((t) => t.txId === targetTxId);
  if (!targetTx) return state;

  const restoredState = cloneLedgerState(targetTx.preState);
  const parentTxId = state.transactions[state.transactions.length - 1]?.txId ?? null;
  const rollbackTx = await createTransactionSnapshot({
    parentTxId,
    trigger: 'rollback',
    actionSummary: `Time-Machine Rollback vor Transaktion ${targetTx.txId}`,
    origin: targetTx.origin,
    reversible: true,
    preState: state.ledgerState,
    postState: restoredState,
    status: 'committed',
    timestamp: now,
  });

  const activeRuleIds = new Set(restoredState.dynamicRules.filter((r) => r.enabled).map((r) => r.id));
  const nextFindings = state.findings.map((f) => {
    const ruleId = f.recommendedAction?.dnrRuleDraft?.id;
    if (ruleId && !activeRuleIds.has(ruleId) && (f.status === 'fixed' || f.status === 'canary')) {
      return { ...f, status: 'open' as const };
    }
    if (f.origin === targetTx.origin && f.recommendedAction && !ruleId && f.status === 'fixed') {
      return { ...f, status: 'open' as const };
    }
    return f;
  });

  return {
    ...state,
    ledgerState: restoredState,
    transactions: [...state.transactions, rollbackTx],
    activeCanaries: [],
    findings: nextFindings,
    extensions: state.extensions.map((ext) => ({
      ...ext,
      enabled: !restoredState.disabledExtensions.includes(ext.id),
    })),
    tabs: state.tabs.map((t) => ({
      ...t,
      healthScore: computeTabHealthScore(t, nextFindings),
    })),
  };
}

export function runAbScientificBenchmark(
  state: AppState,
  origin: string,
  options?: { seed?: number }
): AbBenchmarkResult {
  const seed = options?.seed ?? 133742;
  const tab = state.tabs.find((t) => t.origin === origin);
  const originFindings = state.findings.filter((f) => f.origin === origin);
  const remediable = originFindings.filter(
    (f) => f.classification !== 'essential' && (f.status === 'fixed' || f.status === 'canary' || f.recommendedAction !== null)
  );

  const baselineLoaf =
    (tab?.loafBlockingMs ?? 240) +
    remediable.reduce((s, f) => (f.status === 'fixed' ? s + f.metrics.loafBlockingMs : s), 0);
  const baselineBytes =
    (tab?.transferBytes ?? 2_000_000) +
    remediable.reduce((s, f) => (f.status === 'fixed' ? s + f.metrics.transferBytes : s), 0);
  const baselineDom = tab?.domNodes ?? 2400;
  const baselineErrors = originFindings.reduce((s, f) => s + f.metrics.errorCount, 0);
  const baselineRequests = 42 + remediable.length * 6;

  const savedLoaf = remediable.reduce((s, f) => s + f.metrics.loafBlockingMs, 0);
  const savedBytes = remediable.reduce((s, f) => s + f.metrics.transferBytes, 0);
  const savedDom = remediable.reduce((s, f) => s + f.metrics.domNodes, 0);
  const savedErrors = remediable.reduce((s, f) => s + f.metrics.errorCount, 0);

  const optLoaf = Math.max(8, baselineLoaf - savedLoaf);
  const optBytes = Math.max(180_000, baselineBytes - savedBytes);
  const optDom = Math.max(240, baselineDom - savedDom);
  const optErrors = Math.max(0, baselineErrors - savedErrors);
  const optRequests = Math.max(12, baselineRequests - remediable.length * 5);

  const swdmOpts = {
    greenHosting: state.greenHosting,
    returnVisitorRatio: state.returnVisitorRatio,
    dataCacheRatio: state.dataCacheRatio,
  };
  const baseCo2 = calculateSwdmV4(baselineBytes, swdmOpts).co2Grams;
  const optCo2 = calculateSwdmV4(optBytes, swdmOpts).co2Grams;

  const sampleSize = 30;
  const rng = mulberry32(seed);
  const samplesA = generateNormalSamples(baselineLoaf, Math.max(4, baselineLoaf * 0.14), sampleSize, rng, 4);
  const samplesB = generateNormalSamples(optLoaf, Math.max(2, optLoaf * 0.11), sampleSize, rng, 4);
  const welch = welchTTest(samplesA, samplesB);

  const p95BaselineMs = Math.round(percentile95(samplesA));
  const p95OptimizedMs = Math.round(percentile95(samplesB));
  const pFormatted =
    welch.pValue < 0.0001
      ? '< 0.0001'
      : welch.pValue < 0.001
        ? '< 0.001'
        : welch.pValue.toFixed(4);

  return {
    origin,
    timestamp: Date.now(),
    sampleSize,
    seed,
    p95BaselineMs,
    p95OptimizedMs,
    tStat: Number(welch.tStat.toFixed(2)),
    degreesOfFreedom: Number(welch.degreesOfFreedom.toFixed(1)),
    pValueNum: welch.pValue,
    pValue: pFormatted,
    cohensD: Number(welch.cohensD.toFixed(2)),
    hedgesG: Number(welch.hedgesG.toFixed(2)),
    ci95Lower: Number(welch.ci95Lower.toFixed(1)),
    ci95Upper: Number(welch.ci95Upper.toFixed(1)),
    significant: welch.significant,
    baseline: {
      loafBlockingMs: Math.round(baselineLoaf),
      transferKb: Math.round(baselineBytes / 1024),
      domNodes: Math.round(baselineDom),
      requestsCount: baselineRequests,
      errorCount: baselineErrors,
      co2Grams: Number(baseCo2.toFixed(4)),
    },
    optimized: {
      loafBlockingMs: Math.round(optLoaf),
      transferKb: Math.round(optBytes / 1024),
      domNodes: Math.round(optDom),
      requestsCount: optRequests,
      errorCount: optErrors,
      co2Grams: Number(optCo2.toFixed(4)),
    },
    delta: {
      loafBlockingMs: Math.round(optLoaf - baselineLoaf),
      transferKb: Math.round((optBytes - baselineBytes) / 1024),
      domNodes: Math.round(optDom - baselineDom),
      requestsCount: optRequests - baselineRequests,
      errorCount: optErrors - baselineErrors,
      co2Grams: Number((optCo2 - baseCo2).toFixed(4)),
    },
  };
}
