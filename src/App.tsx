import React, { useCallback, useEffect, useState } from 'react';
import { AuditDeepCleanView } from './components/AuditDeepCleanView';
import { ConsentAutopilotView } from './components/ConsentAutopilotView';
import { DryRunModal } from './components/DryRunModal';
import { FixBenchmarkCenterView } from './components/FixBenchmarkCenterView';
import { MissionControlView } from './components/MissionControlView';
import { OnboardingModal } from './components/OnboardingModal';
import { RadarGraphView } from './components/RadarGraphView';
import { SelfTestSettingsView } from './components/SelfTestSettingsView';
import { type NavTabId, Sidebar } from './components/Sidebar';
import { SidePanelCockpit } from './components/SidePanelCockpit';
import { TimeMachineView } from './components/TimeMachineView';
import { TopBar } from './components/TopBar';
import {
  createInitialConsentAutopilotState,
  executeEphemeralTabClosePurge,
  runFullScenarioAutopilotPass,
} from './core/consentAutopilot';
import {
  type LiveTelemetrySnapshot,
  collectLiveBrowserTelemetry,
  createInitialDataset,
  createInitialLedgerState,
} from './core/auditEngine';
import {
  type DryRunPreview,
  finalizeCanaryWithOracle,
  isEligibleForProfile,
  rollbackToSnapshot,
  runAbScientificBenchmark,
  simulateDryRun,
  startCanaryFix,
} from './core/fixerEngine';
import {
  cloneLedgerState,
  createTransactionSnapshot,
  executePanicCircuitBreaker,
  resealLedgerChain,
} from './core/rollbackLedger';
import type {
  AppState,
  AuditFinding,
  DnrRuleRecord,
  Locale,
  ScientificProfile,
  SystemEventLog,
  ThemeMode,
} from './core/schemas';
import { sanitizeDnrUrlFilter } from './core/mv3Bundle';
import {
  DEFAULT_DESKTOP_STATUS,
  type DesktopSettingsPatch,
  type DesktopStatusPayload,
  fetchDesktopStatus,
  loadLocalDesktopPreferences,
  mergeDesktopSettings,
  requestDesktopQuit,
  updateDesktopSettings,
} from './core/desktopBridge';
import { computeTabHealthScore, calculateSwdmV4, summarizeEcoSavings } from './core/swdm';

const STORAGE_KEY = 'aether_hygiene_state_v1';

function makeEventLog(
  category: string,
  messageDe: string,
  messageEn: string
): SystemEventLog {
  return {
    id: `ev_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 6)}`,
    time: new Date().toLocaleTimeString(),
    category,
    messageDe,
    messageEn,
  };
}

function buildDefaultState(): AppState {
  const autostart =
    typeof window !== 'undefined' &&
    new URLSearchParams(window.location.search).get('autostart') === '1';

  const dataset = createInitialDataset();
  return {
    version: 1,
    locale: 'de',
    theme: 'dark',
    onboardingCompleted: autostart,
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
    consentAutopilot: createInitialConsentAutopilotState(),
    eventLogs: [
      makeEventLog(
        'INIT',
        'AETHER Engine initialisiert (LoAF, SWDM v4, Safe-Domain-Guard, MAPE-K Consent-Autopilot aktiv).',
        'AETHER Engine initialized (LoAF, SWDM v4, Safe-Domain Guard, MAPE-K Consent Autopilot active).'
      ),
    ],
    ...dataset,
  };
}

function loadPersistedState(): AppState {
  if (typeof window === 'undefined') return buildDefaultState();
  const autostart = new URLSearchParams(window.location.search).get('autostart') === '1';
  const fallback = buildDefaultState();
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (!raw) return fallback;
    const parsed = JSON.parse(raw) as Partial<AppState>;
    if (parsed && parsed.version === 1) {
      return {
        ...fallback,
        ...parsed,
        greenHosting: parsed.greenHosting ?? fallback.greenHosting,
        returnVisitorRatio: parsed.returnVisitorRatio ?? fallback.returnVisitorRatio,
        dataCacheRatio: parsed.dataCacheRatio ?? fallback.dataCacheRatio,
        prePanicSnapshot: parsed.prePanicSnapshot ?? null,
        consentAutopilot: parsed.consentAutopilot ?? fallback.consentAutopilot,
        eventLogs: Array.isArray(parsed.eventLogs) ? parsed.eventLogs : fallback.eventLogs,
        onboardingCompleted: autostart ? true : Boolean(parsed.onboardingCompleted),
      };
    }
  } catch {
    // Fallback to clean state
  }
  return fallback;
}

export default function App() {
  const [state, setState] = useState<AppState>(() => loadPersistedState());
  const [activeTab, setActiveTab] = useState<NavTabId>('mission');
  const [auditOriginFilter, setAuditOriginFilter] = useState<string | undefined>(undefined);
  const [liveTelemetry, setLiveTelemetry] = useState<LiveTelemetrySnapshot | null>(null);
  const [liveErrorCount, setLiveErrorCount] = useState(0);
  const [auditing, setAuditing] = useState(false);
  const [dryRunPreview, setDryRunPreview] = useState<DryRunPreview | null>(null);
  const [sidePanelOpen, setSidePanelOpen] = useState(false);
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [autopilotLiveTick, setAutopilotLiveTick] = useState(false);
  const [autopilotRunning, setAutopilotRunning] = useState(false);
  const [desktopStatus, setDesktopStatus] = useState<DesktopStatusPayload>(() =>
    mergeDesktopSettings(DEFAULT_DESKTOP_STATUS, loadLocalDesktopPreferences())
  );
  const [bannerMessage, setBannerMessage] = useState<{
    tone: 'info' | 'success' | 'warning' | 'danger';
    text: string;
  } | null>(null);

  // Sync Tailwind dark mode class on <html>
  useEffect(() => {
    const root = document.documentElement;
    if (state.theme === 'dark') {
      root.classList.add('dark');
    } else {
      root.classList.remove('dark');
    }
    root.lang = state.locale;
  }, [state.theme, state.locale]);

  // Persist to localStorage
  useEffect(() => {
    try {
      window.localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
    } catch {
      // Ignore storage quota errors
    }
  }, [state]);

  // Live error listener for host telemetry
  useEffect(() => {
    const onErr = () => setLiveErrorCount((c) => c + 1);
    window.addEventListener('error', onErr);
    window.addEventListener('unhandledrejection', onErr);
    return () => {
      window.removeEventListener('error', onErr);
      window.removeEventListener('unhandledrejection', onErr);
    };
  }, []);

  const refreshLiveTelemetry = useCallback(async () => {
    setAuditing(true);
    try {
      const snap = await collectLiveBrowserTelemetry(liveErrorCount);
      setLiveTelemetry(snap);
      setState((prev) => ({
        ...prev,
        tabs: prev.tabs.map((tab) =>
          tab.isLiveBrowserTab
            ? {
                ...tab,
                domNodes: snap.domNodes,
                domDepth: snap.domDepth,
                transferBytes: snap.transferBytes,
                loafBlockingMs: snap.loafBlockingMs,
                bfcacheBlockedReasons: snap.bfcacheReasons,
              }
            : tab
        ),
      }));
    } finally {
      setAuditing(false);
    }
  }, [liveErrorCount]);

  useEffect(() => {
    void refreshLiveTelemetry();
  }, [refreshLiveTelemetry]);

  useEffect(() => {
    let active = true;
    void fetchDesktopStatus().then((status) => {
      if (active) setDesktopStatus(status);
    });
    return () => {
      active = false;
    };
  }, []);

  const handleUpdateDesktopSettings = useCallback(
    async (patch: DesktopSettingsPatch) => {
      try {
        const next = await updateDesktopSettings(desktopStatus, patch);
        setDesktopStatus(next);
      } catch {
        setBannerMessage({
          tone: 'warning',
          text:
            state.locale === 'de'
              ? 'Desktop-Einstellung konnte nicht an den Windows-Host gesendet werden.'
              : 'Could not persist desktop setting to Windows host.',
        });
      }
    },
    [desktopStatus, state.locale]
  );

  const handleQuitDesktopApp = useCallback(async () => {
    await requestDesktopQuit();
  }, []);

  const handleTriggerPanic = useCallback(async () => {
    if (state.panicModeActive) {
      const pre = state.ledgerState;
      const snap = state.prePanicSnapshot;
      const post = snap
        ? cloneLedgerState(snap.ledgerState)
        : (() => {
            const fallbackPost = cloneLedgerState(pre);
            fallbackPost.dynamicRules = fallbackPost.dynamicRules.map((r) => ({
              ...r,
              enabled: true,
              phase: 'committed',
            }));
            return fallbackPost;
          })();
      const parentTxId = state.transactions[state.transactions.length - 1]?.txId ?? null;
      const resumeTx = await createTransactionSnapshot({
        parentTxId,
        trigger: 'manual',
        actionSummary: 'Panic-Resume: Restore pre-panic state snapshot',
        origin: 'global',
        reversible: true,
        preState: pre,
        postState: post,
        status: 'committed',
      });
      setState((prev) => {
        const nextFindings = snap ? snap.findings : prev.findings;
        return {
          ...prev,
          panicModeActive: false,
          prePanicSnapshot: null,
          ledgerState: post,
          activeCanaries: snap ? snap.activeCanaries : prev.activeCanaries,
          findings: nextFindings,
          tabs: prev.tabs.map((t) => ({
            ...t,
            healthScore: computeTabHealthScore(t, nextFindings),
          })),
          transactions: [...prev.transactions, resumeTx],
          eventLogs: [
            makeEventLog(
              'PANIC-RESUME',
              'Panic-Resume: Zustand vor dem Panic-Event verlustfrei wiederhergestellt.',
              'Panic-Resume: Pre-panic state snapshot restored losslessly.'
            ),
            ...prev.eventLogs,
          ].slice(0, 40),
        };
      });
      setBannerMessage({
        tone: 'success',
        text:
          state.locale === 'de'
            ? 'Panic-Resume abgeschlossen: Vorheriger Zustand inkl. aktiver Regeln & Canaries wiederhergestellt.'
            : 'Panic-Resume completed: Pre-panic rules, findings, and canaries restored losslessly.',
      });
      if (desktopStatus.isDesktop) {
        void updateDesktopSettings(desktopStatus, { panicActive: false }).then(setDesktopStatus);
      }
      return;
    }

    const prePanicSnapshot = {
      ledgerState: cloneLedgerState(state.ledgerState),
      activeCanaries: state.activeCanaries.map((c) => ({ ...c })),
      findings: state.findings.map((f) => ({ ...f })),
    };

    const res = await executePanicCircuitBreaker({
      currentState: state.ledgerState,
      transactions: state.transactions,
    });
    setState((prev) => ({
      ...prev,
      panicModeActive: true,
      lastPanicLatencyMs: res.latencyMs,
      prePanicSnapshot,
      ledgerState: res.nextState,
      transactions: [...prev.transactions, res.panicTx],
      activeCanaries: [],
      findings: prev.findings.map((f) =>
        f.status === 'canary' ? { ...f, status: 'open' } : f
      ),
      eventLogs: [
        makeEventLog(
          'PANIC',
          `Panic Circuit Breaker (${res.latencyMs} ms): ${res.pausedRuleCount} Regeln pausiert (Pre-Panic-Snapshot gesichert).`,
          `Panic Circuit Breaker (${res.latencyMs} ms): ${res.pausedRuleCount} rule(s) paused (Pre-panic snapshot saved).`
        ),
        ...prev.eventLogs,
      ].slice(0, 40),
    }));
    setBannerMessage({
      tone: 'danger',
      text:
        state.locale === 'de'
          ? `Emergency Panic Circuit Breaker ausgelöst (${res.latencyMs} ms): ${res.pausedRuleCount} aktive Regel(n) pausiert. Erneut klicken für Panic-Resume.`
          : `Emergency Panic Circuit Breaker triggered (${res.latencyMs} ms): ${res.pausedRuleCount} active rule(s) paused. Click again for Panic-Resume.`,
    });
    if (desktopStatus.isDesktop) {
      void updateDesktopSettings(desktopStatus, { panicActive: true }).then(setDesktopStatus);
    }
  }, [
    state.panicModeActive,
    state.prePanicSnapshot,
    state.ledgerState,
    state.activeCanaries,
    state.findings,
    state.transactions,
    state.locale,
    desktopStatus,
  ]);

  // Global keyboard shortcuts: Alt+Shift+R (Panic), Alt+Shift+S (Side Panel), Esc (Close modals/panel)
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.altKey && e.shiftKey && e.key.toLowerCase() === 'r') {
        e.preventDefault();
        void handleTriggerPanic();
      } else if (e.altKey && e.shiftKey && e.key.toLowerCase() === 's') {
        e.preventDefault();
        setSidePanelOpen((o) => !o);
      } else if (e.key === 'Escape') {
        setSidePanelOpen(false);
        setDryRunPreview(null);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [handleTriggerPanic]);

  const handleOpenDryRun = (finding: AuditFinding) => {
    const preview = simulateDryRun(state, finding.id);
    if (preview) {
      setDryRunPreview(preview);
    }
  };

  const handleConfirmFix = async (findingId: string, bypassSafeDomain: boolean) => {
    const res = await startCanaryFix(state, findingId, {
      trigger: 'manual',
      bypassSafeDomain,
    });
    setDryRunPreview(null);
    if (res.error) {
      setBannerMessage({
        tone: 'warning',
        text: res.error,
      });
      return;
    }
    setState({
      ...res.nextState,
      eventLogs: [
        makeEventLog(
          res.canary ? 'CANARY' : 'FIX',
          res.canary
            ? `Canary gestartet für ${res.canary.origin}.`
            : `Reparatur für ${findingId} im Ledger verankert.`,
          res.canary
            ? `Canary started for ${res.canary.origin}.`
            : `Remediation for ${findingId} recorded in ledger.`
        ),
        ...res.nextState.eventLogs,
      ].slice(0, 40),
    });
    setBannerMessage({
      tone: res.canary ? 'info' : 'success',
      text: res.canary
        ? state.locale === 'de'
          ? `Canary-Phase gestartet (${res.canary.origin}). Watchdog prüft Invarianten vor finaler Verankerung.`
          : `Canary trial started (${res.canary.origin}). Watchdog is verifying invariants before commit.`
        : state.locale === 'de'
          ? `Reparatur ausgeführt und im SHA-256-Ledger verankert.`
          : `Remediation applied and recorded in SHA-256 ledger.`,
    });
  };

  const handleCommitCanary = async (txId: string) => {
    const res = await finalizeCanaryWithOracle(state, txId, {
      jsErrorsDelta: 0,
      networkErrorsDelta: 0,
      visibleTextDropRatio: 0.01,
      brokenImagesDelta: 0,
      firstPartyFailure: false,
    });
    setState({
      ...res.nextState,
      eventLogs: [
        makeEventLog(
          '2PC-COMMIT',
          `Oracle Pass (Risk ${res.riskScore}/100): Canary ${txId} verankert.`,
          `Oracle Pass (Risk ${res.riskScore}/100): Canary ${txId} committed.`
        ),
        ...res.nextState.eventLogs,
      ].slice(0, 40),
    });
    setBannerMessage({
      tone: 'success',
      text:
        state.locale === 'de'
          ? `Breakage-Oracle Pass (Risk ${res.riskScore}/100): Regel dauerhaft verankert.`
          : `Breakage Oracle Pass (Risk ${res.riskScore}/100): Rule permanently committed.`,
    });
  };

  const handleSimulateCanaryBreakage = async (txId: string) => {
    const res = await finalizeCanaryWithOracle(state, txId, {
      jsErrorsDelta: 4,
      networkErrorsDelta: 2,
      visibleTextDropRatio: 0.46,
      brokenImagesDelta: 3,
      firstPartyFailure: true,
    });
    setState({
      ...res.nextState,
      eventLogs: [
        makeEventLog(
          'ORACLE-ABORT',
          `Auto-Rollback (Risk ${res.riskScore}/100): Regel zurückgesetzt & Domain isoliert.`,
          `Auto-Rollback (Risk ${res.riskScore}/100): Rule reverted & domain quarantined.`
        ),
        ...res.nextState.eventLogs,
      ].slice(0, 40),
    });
    setBannerMessage({
      tone: 'danger',
      text:
        state.locale === 'de'
          ? `Breakage-Oracle Auto-Rollback (Risk ${res.riskScore}/100): Regel zurückgesetzt & Domain isoliert.`
          : `Breakage Oracle Auto-Rollback (Risk ${res.riskScore}/100): Rule reverted & domain quarantined.`,
    });
  };

  const handleRunAutoProfileNow = async () => {
    let working = state;
    let applied = 0;
    const candidates = working.findings.filter((f) =>
      isEligibleForProfile(f, working.scheduler.profile)
    );
    for (const candidate of candidates) {
      const started = await startCanaryFix(working, candidate.id, { trigger: 'auto' });
      if (!started.error && started.tx) {
        working = started.nextState;
        if (started.canary) {
          const finalized = await finalizeCanaryWithOracle(working, started.tx.txId, {
            jsErrorsDelta: 0,
            networkErrorsDelta: 0,
            visibleTextDropRatio: 0,
            brokenImagesDelta: 0,
            firstPartyFailure: false,
          });
          working = finalized.nextState;
        }
        applied += 1;
      }
    }
    setState({
      ...working,
      scheduler: { ...working.scheduler, lastRunAt: Date.now() },
    });
    setBannerMessage({
      tone: 'success',
      text:
        state.locale === 'de'
          ? `Profil "${state.scheduler.profile}" ausgeführt: ${applied} sichere Optimierung(en) verankert (Safe-Domains unberührt).`
          : `Profile "${state.scheduler.profile}" executed: ${applied} safe optimization(s) committed (Safe-Domains untouched).`,
    });
  };

  const handleRollbackToTx = async (txId: string) => {
    const next = await rollbackToSnapshot(state, txId);
    setState(next);
    setBannerMessage({
      tone: 'info',
      text:
        state.locale === 'de'
          ? `Time-Machine Rollback vor Transaktion ${txId} durchgeführt.`
          : `Time-Machine rollback prior to transaction ${txId} completed.`,
    });
  };

  const handleExportReport = (format: 'json' | 'csv' | 'md') => {
    const swdmOpts = {
      greenHosting: state.greenHosting,
      returnVisitorRatio: state.returnVisitorRatio,
      dataCacheRatio: state.dataCacheRatio,
    };
    const eco = summarizeEcoSavings(state.findings, swdmOpts);
    const enrichedFindings = state.findings.map((f) => ({
      ...f,
      metrics: {
        ...f.metrics,
        swdmCo2Grams: Number(
          calculateSwdmV4(f.metrics.transferBytes, swdmOpts).co2Grams.toFixed(4)
        ),
      },
    }));

    let content = '';
    let mime = 'text/plain;charset=utf-8';
    let ext = format;

    if (format === 'json') {
      content = JSON.stringify(
        {
          exportedAt: new Date().toISOString(),
          swdmParameters: swdmOpts,
          ecoSummary: eco,
          findings: enrichedFindings,
          transactions: state.transactions,
        },
        null,
        2
      );
      mime = 'application/json;charset=utf-8';
    } else if (format === 'csv') {
      const header =
        'id,category,origin,classification,confidence,impactScore,loafMs,transferBytes,co2Grams,greenHosting,returnVisitorRatio,status\n';
      const rows = enrichedFindings
        .map(
          (f) =>
            `${f.id},${f.category},${f.origin},${f.classification},${f.confidence},${f.impactScore},${f.metrics.loafBlockingMs},${f.metrics.transferBytes},${f.metrics.swdmCo2Grams.toFixed(4)},${state.greenHosting},${state.returnVisitorRatio},${f.status}`
        )
        .join('\n');
      content = header + rows;
      mime = 'text/csv;charset=utf-8';
    } else {
      content = `# AETHER Scientific Browser Audit Report\n\n- Generated: ${new Date().toISOString()}\n- SWDM v4 Params: greenHosting=${state.greenHosting}, returnVisitorRatio=${Math.round(state.returnVisitorRatio * 100)}%, dataCacheRatio=${Math.round(state.dataCacheRatio * 100)}%\n- Saved CO2e: ${eco.savedSwdm.co2Grams.toFixed(3)} gCO2e\n- Open Findings: ${enrichedFindings.filter((f) => f.status === 'open').length}\n\n## Findings\n\n${enrichedFindings
        .map(
          (f) =>
            `- **[${f.classification}]** \`${f.origin}\` — ${f.resourceUrl} (LoAF: ${f.metrics.loafBlockingMs} ms, SWDM v4: ${f.metrics.swdmCo2Grams.toFixed(3)} gCO2e, Impact: ${f.impactScore})`
        )
        .join('\n')}\n`;
      ext = 'md';
    }

    const blob = new Blob([content], { type: mime });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `aether-scientific-report.${ext}`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const handleToggleWhitelist = async (domain: string) => {
    const pre = state.ledgerState;
    const post = cloneLedgerState(pre);
    const exists = post.whitelists.includes(domain);
    post.whitelists = exists
      ? post.whitelists.filter((d) => d !== domain)
      : [...post.whitelists, domain];

    const parentTxId = state.transactions[state.transactions.length - 1]?.txId ?? null;
    const tx = await createTransactionSnapshot({
      parentTxId,
      trigger: 'manual',
      actionSummary: exists
        ? `Whitelist entfernt: ${domain}`
        : `Whitelist geschützt: ${domain}`,
      origin: domain,
      reversible: true,
      preState: pre,
      postState: post,
      status: 'committed',
    });

    setState((prev) => ({
      ...prev,
      ledgerState: post,
      transactions: [...prev.transactions, tx],
    }));
  };

  const handleExportSignedState = () => {
    const blob = new Blob(
      [
        JSON.stringify(
          {
            schema: 'aether-ledger-backup-v1',
            exportedAt: new Date().toISOString(),
            ledgerState: state.ledgerState,
            transactions: state.transactions,
            quarantineList: state.quarantineList,
          },
          null,
          2
        ),
      ],
      { type: 'application/json;charset=utf-8' }
    );
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = 'aether-ledger-backup.json';
    a.click();
    URL.revokeObjectURL(url);
  };

  const handleSafeCleanK3K4 = useCallback(async () => {
    const ids = state.findings
      .filter(
        (f) =>
          f.status === 'open' &&
          f.recommendedAction !== null &&
          (f.classification === 'redundant_or_broken' || f.classification === 'conditional') &&
          !state.ledgerState.whitelists.includes(f.origin)
      )
      .map((f) => f.id);
    if (ids.length === 0) return;
    let working = state;
    let cleanedCount = 0;
    for (const id of ids) {
      const started = await startCanaryFix(working, id, { trigger: 'manual' });
      if (!started.error && started.tx) {
        working = started.nextState;
        if (started.canary) {
          const finalized = await finalizeCanaryWithOracle(working, started.tx.txId, {
            jsErrorsDelta: 0,
            networkErrorsDelta: 0,
            visibleTextDropRatio: 0,
            brokenImagesDelta: 0,
            firstPartyFailure: false,
          });
          working = finalized.nextState;
        }
        cleanedCount += 1;
      }
    }
    setState({
      ...working,
      eventLogs: [
        makeEventLog(
          'DEEP-CLEAN',
          `Quick K3+K4 Safe-Clean: ${cleanedCount} Befund(e) bereinigt & verankert.`,
          `Quick K3+K4 Safe-Clean: ${cleanedCount} finding(s) cleaned & committed.`
        ),
        ...working.eventLogs,
      ].slice(0, 40),
    });
    setBannerMessage({
      tone: 'success',
      text:
        state.locale === 'de'
          ? `Quick K3+K4 Safe-Clean abgeschlossen: ${cleanedCount} Befund(e) sicher bereinigt.`
          : `Quick K3+K4 Safe-Clean complete: ${cleanedCount} finding(s) safely cleaned.`,
    });
  }, [state]);

  // Synchronize Windows System-Tray context menu actions with live UI state
  useEffect(() => {
    if (!desktopStatus.isDesktop) return;
    const timer = window.setInterval(() => {
      void fetchDesktopStatus().then((nextStatus) => {
        setDesktopStatus(nextStatus);
        const cmds = nextStatus.pendingCommands ?? [];
        for (const cmd of cmds) {
          if (cmd === 'quick_clean') {
            void handleSafeCleanK3K4();
          } else if (cmd === 'toggle_panic') {
            void handleTriggerPanic();
          }
        }
      });
    }, 2000);
    return () => window.clearInterval(timer);
  }, [desktopStatus.isDesktop, handleSafeCleanK3K4, handleTriggerPanic]);

  const handleBulkCleanFindings = async (findingIds: string[]) => {
    if (findingIds.length === 0) return;
    let working = state;
    let cleanedCount = 0;
    for (const id of findingIds) {
      const started = await startCanaryFix(working, id, { trigger: 'manual' });
      if (!started.error && started.tx) {
        working = started.nextState;
        if (started.canary) {
          const finalized = await finalizeCanaryWithOracle(working, started.tx.txId, {
            jsErrorsDelta: 0,
            networkErrorsDelta: 0,
            visibleTextDropRatio: 0,
            brokenImagesDelta: 0,
            firstPartyFailure: false,
          });
          working = finalized.nextState;
        }
        cleanedCount += 1;
      }
    }
    setState({
      ...working,
      eventLogs: [
        makeEventLog(
          'DEEP-CLEAN',
          `Bulk Deep-Clean: ${cleanedCount} Befund(e) bereinigt & verankert.`,
          `Bulk Deep-Clean: ${cleanedCount} finding(s) cleaned & committed.`
        ),
        ...working.eventLogs,
      ].slice(0, 40),
    });
    setBannerMessage({
      tone: 'success',
      text:
        state.locale === 'de'
          ? `Bulk Deep-Clean abgeschlossen: ${cleanedCount} Befund(e) sicher bereinigt.`
          : `Bulk Deep-Clean complete: ${cleanedCount} finding(s) safely cleaned.`,
    });
  };

  const handleRestoreFindings = async () => {
    const fixedFindings = state.findings.filter((f) => f.status === 'fixed');
    if (fixedFindings.length === 0) return;
    const pre = state.ledgerState;
    const post = cloneLedgerState(pre);
    post.dynamicRules = post.dynamicRules.filter((r) => !r.sourceActionId.startsWith('act_'));
    post.cleanedStorageKeys = [];
    post.disabledExtensions = [];
    const parentTxId = state.transactions[state.transactions.length - 1]?.txId ?? null;
    const tx = await createTransactionSnapshot({
      parentTxId,
      trigger: 'rollback',
      actionSummary: `Restore ${fixedFindings.length} cleaned finding(s)`,
      origin: 'global',
      reversible: true,
      preState: pre,
      postState: post,
      status: 'committed',
    });

    const nextFindings = state.findings.map((f) =>
      f.status === 'fixed' ? { ...f, status: 'open' as const } : f
    );

    setState((prev) => ({
      ...prev,
      ledgerState: post,
      transactions: [...prev.transactions, tx],
      findings: nextFindings,
      tabs: prev.tabs.map((t) => ({
        ...t,
        healthScore: computeTabHealthScore(t, nextFindings),
      })),
      eventLogs: [
        makeEventLog(
          'RESTORE',
          `${fixedFindings.length} bereinigte Befund(e) wiederhergestellt.`,
          `Restored ${fixedFindings.length} cleaned finding(s).`
        ),
        ...prev.eventLogs,
      ].slice(0, 40),
    }));
    setBannerMessage({
      tone: 'info',
      text:
        state.locale === 'de'
          ? `${fixedFindings.length} bereinigte Befund(e) im Zustand wiederhergestellt.`
          : `Restored ${fixedFindings.length} cleaned finding(s) to open state.`,
    });
  };

  const handleAddCustomRule = async (rule: {
    description: string;
    urlFilter: string;
    actionType: 'block' | 'redirect' | 'modifyHeaders';
    priority: number;
    origin: string;
  }) => {
    const pre = state.ledgerState;
    const post = cloneLedgerState(pre);
    const maxId = post.dynamicRules.reduce((m, r) => Math.max(m, r.id), 2000);
    const cleanedFilter = sanitizeDnrUrlFilter(rule.urlFilter);
    const resourceTypes =
      rule.actionType === 'redirect' || rule.actionType === 'modifyHeaders'
        ? ['main_frame', 'sub_frame', 'script', 'xmlhttprequest']
        : ['script', 'xmlhttprequest'];
    const newRule: DnrRuleRecord = {
      id: maxId + 1,
      priority: rule.priority,
      action:
        rule.actionType === 'redirect'
          ? {
              type: 'redirect',
              redirect: { transform: { queryTransform: { removeParams: ['utm_source', 'fbclid'] } } },
            }
          : rule.actionType === 'modifyHeaders'
            ? {
                type: 'modifyHeaders',
                requestHeaders: [{ header: 'x-client-data', operation: 'remove' }],
              }
            : { type: 'block' },
      condition: {
        ...(cleanedFilter
          ? { urlFilter: cleanedFilter }
          : rule.actionType === 'redirect'
            ? { urlFilter: '|http' }
            : {}),
        resourceTypes,
      },
      origin: rule.origin,
      sourceActionId: `custom_${Date.now()}`,
      phase: 'committed',
      createdAt: Date.now(),
      enabled: true,
      description: rule.description,
    };
    post.dynamicRules.push(newRule);

    const parentTxId = state.transactions[state.transactions.length - 1]?.txId ?? null;
    const tx = await createTransactionSnapshot({
      parentTxId,
      trigger: 'manual',
      actionSummary: `Custom DNR Rule #${newRule.id}: ${rule.description}`,
      origin: rule.origin,
      reversible: true,
      preState: pre,
      postState: post,
      status: 'committed',
    });

    setState((prev) => ({
      ...prev,
      ledgerState: post,
      transactions: [...prev.transactions, tx],
      eventLogs: [
        makeEventLog(
          'DNR-RULE',
          `Eigene DNR-Regel #${newRule.id} (${rule.urlFilter}) verankert.`,
          `Custom DNR rule #${newRule.id} (${rule.urlFilter}) anchored.`
        ),
        ...prev.eventLogs,
      ].slice(0, 40),
    }));
    setBannerMessage({
      tone: 'success',
      text:
        state.locale === 'de'
          ? `Eigene DNR-Regel #${newRule.id} erstellt und im SHA-256-Ledger verankert.`
          : `Custom DNR rule #${newRule.id} created and anchored in SHA-256 ledger.`,
    });
  };

  const handleCreateManualCheckpoint = async () => {
    const parentTxId = state.transactions[state.transactions.length - 1]?.txId ?? null;
    const tx = await createTransactionSnapshot({
      parentTxId,
      trigger: 'manual',
      actionSummary: 'Manual Time-Machine Checkpoint',
      origin: 'global',
      reversible: true,
      preState: state.ledgerState,
      postState: state.ledgerState,
      status: 'committed',
    });
    setState((prev) => ({
      ...prev,
      transactions: [...prev.transactions, tx],
      eventLogs: [
        makeEventLog(
          'CHECKPOINT',
          `Manueller SHA-256-Checkpoint (${tx.txId}) erstellt.`,
          `Manual SHA-256 checkpoint (${tx.txId}) created.`
        ),
        ...prev.eventLogs,
      ].slice(0, 40),
    }));
    setBannerMessage({
      tone: 'success',
      text:
        state.locale === 'de'
          ? `Manueller SHA-256-Checkpoint ${tx.txId} gespeichert.`
          : `Manual SHA-256 checkpoint ${tx.txId} saved.`,
    });
  };

  const handleSimulateTamper = () => {
    if (state.transactions.length === 0) return;
    setState((prev) => ({
      ...prev,
      transactions: prev.transactions.map((tx, idx) =>
        idx === 0 && !tx.actionSummary.includes('[TAMPERED_BIT]')
          ? { ...tx, actionSummary: `${tx.actionSummary} [TAMPERED_BIT]` }
          : tx
      ),
      eventLogs: [
        makeEventLog(
          'TAMPER-LAB',
          'Synthetische Hash-Ketten-Manipulation an Genesis-Transaktion injiziert.',
          'Synthetic tamper bit injected into genesis transaction.'
        ),
        ...prev.eventLogs,
      ].slice(0, 40),
    }));
    setBannerMessage({
      tone: 'warning',
      text:
        state.locale === 'de'
          ? 'Manipulation simuliert: Klicken Sie auf "Hash-Kette prüfen", um die Abweichung aufzudecken.'
          : 'Tamper simulated: click "Verify Hash Chain" to detect the integrity violation.',
    });
  };

  const handleResealChain = async () => {
    const sealed = await resealLedgerChain(state.transactions);
    setState((prev) => ({
      ...prev,
      transactions: sealed,
      eventLogs: [
        makeEventLog(
          'RESEAL',
          `SHA-256-Ledger-Kette (${sealed.length} Snapshots) neu versiegelt.`,
          `SHA-256 ledger chain (${sealed.length} snapshots) resealed.`
        ),
        ...prev.eventLogs,
      ].slice(0, 40),
    }));
    setBannerMessage({
      tone: 'success',
      text:
        state.locale === 'de'
          ? `Ledger-Kette mit ${sealed.length} Snapshot(s) kryptografisch neu versiegelt.`
          : `Ledger chain cryptographically resealed across ${sealed.length} snapshot(s).`,
    });
  };

  const handleInjectBreakageFault = async () => {
    const candidate =
      state.findings.find(
        (f) => f.status === 'open' && f.recommendedAction?.dnrRuleDraft && f.origin === 'news-wire.example'
      ) ??
      state.findings.find((f) => f.recommendedAction?.dnrRuleDraft) ??
      state.findings[0];
    if (!candidate) return;

    const started = await startCanaryFix(state, candidate.id, {
      trigger: 'manual',
      bypassSafeDomain: true,
    });
    if (started.error || !started.tx) return;

    const working = started.nextState;
    if (started.canary) {
      const rolledBack = await finalizeCanaryWithOracle(working, started.tx.txId, {
        jsErrorsDelta: 5,
        networkErrorsDelta: 3,
        visibleTextDropRatio: 0.52,
        brokenImagesDelta: 4,
        firstPartyFailure: true,
      });
      setState({
        ...rolledBack.nextState,
        eventLogs: [
          makeEventLog(
            'FAULT-TEST',
            `Breakage-Fehler injiziert → Auto-Rollback & Quarantäne für ${candidate.origin} (Risk ${rolledBack.riskScore}/100).`,
            `Breakage fault injected → Auto-Rollback & Quarantine for ${candidate.origin} (Risk ${rolledBack.riskScore}/100).`
          ),
          ...rolledBack.nextState.eventLogs,
        ].slice(0, 40),
      });
      setBannerMessage({
        tone: 'danger',
        text:
          state.locale === 'de'
            ? `Injizierter Fehler erkannt (Risk ${rolledBack.riskScore}/100): Auto-Rollback ausgeführt & ${candidate.origin} in Quarantäne.`
            : `Injected breakage detected (Risk ${rolledBack.riskScore}/100): Auto-rollback executed & ${candidate.origin} quarantined.`,
      });
    }
  };

  const handleRunAutopilotCycle = useCallback(async () => {
    setAutopilotRunning(true);
    try {
      const currentAutopilot = state.consentAutopilot ?? createInitialConsentAutopilotState();
      const res = await runFullScenarioAutopilotPass({
        autopilotState: currentAutopilot,
        ledgerState: state.ledgerState,
        transactions: state.transactions,
        quarantineList: state.quarantineList,
        tabs: state.tabs,
      });
      setState((prev) => ({
        ...prev,
        consentAutopilot: res.nextAutopilotState,
        ledgerState: res.nextLedgerState,
        transactions: res.nextTransactions,
        quarantineList: res.nextQuarantineList,
        eventLogs: [
          makeEventLog(
            'MAPE-K',
            `DSGVO-Autopilot-Zyklus abgeschlossen: ${res.executedRecords.length} Szenarien geprüft & SHA-256-versiegelt.`,
            `GDPR Autopilot cycle complete: ${res.executedRecords.length} scenario(s) evaluated & SHA-256 sealed.`
          ),
          ...prev.eventLogs,
        ].slice(0, 40),
      }));
    } finally {
      setAutopilotRunning(false);
    }
  }, [
    state.consentAutopilot,
    state.ledgerState,
    state.transactions,
    state.quarantineList,
    state.tabs,
  ]);

  useEffect(() => {
    const recordsLen = state.consentAutopilot?.records.length ?? 0;
    const enabled = state.consentAutopilot?.autopilotEnabled ?? true;
    if (recordsLen === 0 && enabled && !autopilotRunning) {
      void handleRunAutopilotCycle();
    }
  }, [
    state.consentAutopilot?.records.length,
    state.consentAutopilot?.autopilotEnabled,
    autopilotRunning,
    handleRunAutopilotCycle,
  ]);

  useEffect(() => {
    if (!autopilotLiveTick) return;
    const id = window.setInterval(() => {
      if (!autopilotRunning) {
        void handleRunAutopilotCycle();
      }
    }, 6000);
    return () => window.clearInterval(id);
  }, [autopilotLiveTick, autopilotRunning, handleRunAutopilotCycle]);

  const handleToggleAutopilot = useCallback(() => {
    setState((prev) => {
      const current = prev.consentAutopilot ?? createInitialConsentAutopilotState();
      const nextEnabled = !current.autopilotEnabled;
      return {
        ...prev,
        consentAutopilot: { ...current, autopilotEnabled: nextEnabled },
        eventLogs: [
          makeEventLog(
            'MAPE-K',
            `DSGVO-Consent-Autopilot ${nextEnabled ? 'aktiviert' : 'pausiert'}.`,
            `GDPR Consent Autopilot ${nextEnabled ? 'enabled' : 'paused'}.`
          ),
          ...prev.eventLogs,
        ].slice(0, 40),
      };
    });
  }, []);

  const handleSimulateTabClosePurge = useCallback(
    async (origin: string) => {
      const currentAutopilot = state.consentAutopilot ?? createInitialConsentAutopilotState();
      const res = await executeEphemeralTabClosePurge({
        origin,
        remainingTabsCount: 0,
        autopilotState: currentAutopilot,
        ledgerState: state.ledgerState,
        transactions: state.transactions,
        tabs: state.tabs,
      });
      setState((prev) => ({
        ...prev,
        consentAutopilot: {
          ...res.nextAutopilotState,
          records: res.nextAutopilotState.records.map((r) =>
            r.origin === origin && res.purged
              ? {
                  ...r,
                  action: 'AUTO_PURGE_EXECUTED',
                  ephemeralArmed: false,
                  ephemeralPurged: true,
                  sha256Hash: res.tx?.sha256Hash ?? r.sha256Hash,
                }
              : r
          ),
        },
        ledgerState: res.nextLedgerState,
        transactions: res.nextTransactions,
        eventLogs: [
          makeEventLog(
            'EPHEMERAL-PURGE',
            res.purged
              ? `Tab-Close Auto-Purge für ${origin} ausgeführt & SHA-256-versiegelt.`
              : `Auto-Purge für ${origin} übersprungen (${res.reason}).`,
            res.purged
              ? `Tab-Close Auto-Purge executed for ${origin} & SHA-256 sealed.`
              : `Auto-Purge skipped for ${origin} (${res.reason}).`
          ),
          ...prev.eventLogs,
        ].slice(0, 40),
      }));
      setBannerMessage({
        tone: res.purged ? 'success' : 'info',
        text: res.purged
          ? state.locale === 'de'
            ? `Ephemeral Auto-Purge für ${origin} rückstandslos ausgeführt & versiegelt.`
            : `Ephemeral Auto-Purge executed cleanly & sealed for ${origin}.`
          : state.locale === 'de'
            ? `Origin ${origin} geschützt oder nicht im Ephemeral-Modus (${res.reason}).`
            : `Origin ${origin} protected or not armed (${res.reason}).`,
      });
    },
    [state.consentAutopilot, state.ledgerState, state.transactions, state.tabs, state.locale]
  );

  return (
    <div className="min-h-screen h-screen flex bg-slate-50 dark:bg-[#07090E] text-slate-900 dark:text-slate-100 overflow-hidden">
      <Sidebar
        activeTab={activeTab}
        onSelectTab={(tab) => {
          setActiveTab(tab);
          if (tab !== 'audit') setAuditOriginFilter(undefined);
        }}
        locale={state.locale}
        activeCanariesCount={state.activeCanaries.length}
        openFindingsCount={
          state.findings.filter(
            (f) => f.status === 'open' && f.classification !== 'essential'
          ).length
        }
        autopilotEnabled={state.consentAutopilot?.autopilotEnabled ?? true}
        panicModeActive={state.panicModeActive}
        onOpenSidePanel={() => setSidePanelOpen(true)}
        onTriggerPanic={() => void handleTriggerPanic()}
        mobileOpen={mobileMenuOpen}
        onCloseMobile={() => setMobileMenuOpen(false)}
      />

      <div className="flex-1 flex flex-col min-w-0 overflow-hidden">
        <TopBar
          activeTab={activeTab}
          tabs={state.tabs}
          selectedTabId={state.selectedTabId}
          onSelectTabId={(id) => setState((prev) => ({ ...prev, selectedTabId: id }))}
          onRunAudit={() => void refreshLiveTelemetry()}
          auditing={auditing}
          locale={state.locale}
          onToggleLocale={() =>
            setState((prev) => ({ ...prev, locale: prev.locale === 'de' ? 'en' : 'de' }))
          }
          theme={state.theme}
          onToggleTheme={() =>
            setState((prev) => ({ ...prev, theme: prev.theme === 'dark' ? 'light' : 'dark' }))
          }
          onOpenMobileMenu={() => setMobileMenuOpen(true)}
        />

        <main className="flex-1 overflow-y-auto px-4 sm:px-6 lg:px-8 py-6">
          <div className="max-w-7xl mx-auto space-y-5">
            {bannerMessage && (
              <div
                role="status"
                className={`px-4 py-2.5 rounded-md border text-xs flex items-center justify-between gap-4 ${
                  bannerMessage.tone === 'danger'
                    ? 'bg-rose-50 dark:bg-rose-950/40 border-rose-300 dark:border-rose-800 text-rose-800 dark:text-rose-200'
                    : bannerMessage.tone === 'warning'
                      ? 'bg-amber-50 dark:bg-amber-950/40 border-amber-300 dark:border-amber-800 text-amber-800 dark:text-amber-200'
                      : bannerMessage.tone === 'success'
                        ? 'bg-emerald-50 dark:bg-emerald-950/40 border-emerald-300 dark:border-emerald-800 text-emerald-800 dark:text-emerald-200'
                        : 'bg-cyan-50 dark:bg-cyan-950/40 border-cyan-300 dark:border-cyan-800 text-cyan-800 dark:text-cyan-200'
                }`}
              >
                <span>{bannerMessage.text}</span>
                <button
                  type="button"
                  onClick={() => setBannerMessage(null)}
                  className="font-semibold opacity-75 hover:opacity-100"
                >
                  ×
                </button>
              </div>
            )}

            {activeTab === 'mission' && (
              <MissionControlView
                state={state}
                liveTelemetry={liveTelemetry}
                onNavigateAudit={(origin) => {
                  setAuditOriginFilter(origin);
                  setActiveTab('audit');
                }}
                onDryRunFinding={handleOpenDryRun}
                onCommitCanary={(txId) => void handleCommitCanary(txId)}
                onSimulateCanaryBreakage={(txId) => void handleSimulateCanaryBreakage(txId)}
                onToggleGreenHosting={() =>
                  setState((prev) => ({
                    ...prev,
                    greenHosting: !prev.greenHosting,
                    eventLogs: [
                      makeEventLog(
                        'SWDM-V4',
                        `Green Hosting ${!prev.greenHosting ? 'aktiviert (0 g DC Ops)' : 'deaktiviert'}.`,
                        `Green Hosting ${!prev.greenHosting ? 'enabled (0 g DC Ops)' : 'disabled'}.`
                      ),
                      ...prev.eventLogs,
                    ].slice(0, 40),
                  }))
                }
                onChangeReturnVisitorRatio={(ratio) =>
                  setState((prev) => ({
                    ...prev,
                    returnVisitorRatio: Math.max(0, Math.min(1, ratio)),
                  }))
                }
                onSafeCleanK3K4={() => void handleSafeCleanK3K4()}
              />
            )}

            {activeTab === 'radar' && (
              <RadarGraphView
                state={state}
                onDryRunFinding={handleOpenDryRun}
                onToggleWhitelistOrigin={(origin) => void handleToggleWhitelist(origin)}
                onRestoreFinding={(findingId) =>
                  setState((prev) => {
                    const nextFindings = prev.findings.map((f) =>
                      f.id === findingId ? { ...f, status: 'open' as const } : f
                    );
                    return {
                      ...prev,
                      findings: nextFindings,
                      tabs: prev.tabs.map((t) => ({
                        ...t,
                        healthScore: computeTabHealthScore(t, nextFindings),
                      })),
                      eventLogs: [
                        makeEventLog(
                          'RADAR',
                          `Knoten ${findingId} wiederhergestellt.`,
                          `Node ${findingId} restored.`
                        ),
                        ...prev.eventLogs,
                      ].slice(0, 40),
                    };
                  })
                }
              />
            )}

            {activeTab === 'audit' && (
              <AuditDeepCleanView
                state={state}
                initialOriginFilter={auditOriginFilter}
                onDryRunFinding={handleOpenDryRun}
                onToggleDeepCoverage={() =>
                  setState((prev) => ({
                    ...prev,
                    deepCoverageEnabled: !prev.deepCoverageEnabled,
                  }))
                }
                onIgnoreFinding={(findingId) =>
                  setState((prev) => {
                    const nextFindings = prev.findings.map((f) =>
                      f.id === findingId ? { ...f, status: 'ignored' as const } : f
                    );
                    return {
                      ...prev,
                      findings: nextFindings,
                      tabs: prev.tabs.map((t) => ({
                        ...t,
                        healthScore: computeTabHealthScore(t, nextFindings),
                      })),
                    };
                  })
                }
                onBulkCleanFindings={(ids) => void handleBulkCleanFindings(ids)}
                onRestoreFindings={() => void handleRestoreFindings()}
                onToggleExtension={(extId) =>
                  setState((prev) => ({
                    ...prev,
                    extensions: prev.extensions.map((ext) =>
                      ext.id === extId ? { ...ext, enabled: !ext.enabled } : ext
                    ),
                  }))
                }
                onArchiveBookmarks={() =>
                  setState((prev) => ({
                    ...prev,
                    bookmarks: prev.bookmarks.map((bm) =>
                      bm.issue !== 'healthy' ? { ...bm, archived: true } : bm
                    ),
                  }))
                }
                onCleanStorageBucket={(bucketId) =>
                  setState((prev) => ({
                    ...prev,
                    storageBuckets: prev.storageBuckets.filter((b) => b.id !== bucketId),
                  }))
                }
              />
            )}

            {activeTab === 'consent' && (
              <ConsentAutopilotView
                state={state}
                liveTickEnabled={autopilotLiveTick}
                runningCycle={autopilotRunning}
                onToggleAutopilot={handleToggleAutopilot}
                onToggleGpc={() =>
                  setState((prev) => {
                    const current = prev.consentAutopilot ?? createInitialConsentAutopilotState();
                    return {
                      ...prev,
                      consentAutopilot: { ...current, gpcEnabled: !current.gpcEnabled },
                    };
                  })
                }
                onToggleAdpc={() =>
                  setState((prev) => {
                    const current = prev.consentAutopilot ?? createInitialConsentAutopilotState();
                    return {
                      ...prev,
                      consentAutopilot: { ...current, adpcEnabled: !current.adpcEnabled },
                    };
                  })
                }
                onToggleThirdPartyRefererOnly={() =>
                  setState((prev) => {
                    const current = prev.consentAutopilot ?? createInitialConsentAutopilotState();
                    return {
                      ...prev,
                      consentAutopilot: {
                        ...current,
                        thirdPartyRefererStripOnly: !current.thirdPartyRefererStripOnly,
                      },
                    };
                  })
                }
                onToggleLiveTick={() => setAutopilotLiveTick((v) => !v)}
                onRunAutopilotCycle={() => void handleRunAutopilotCycle()}
                onSimulateTabClosePurge={(origin) => void handleSimulateTabClosePurge(origin)}
                onToggleWhitelistOrigin={(origin) => void handleToggleWhitelist(origin)}
              />
            )}

            {activeTab === 'fixes' && (
              <FixBenchmarkCenterView
                state={state}
                onUpdateScheduler={(patch) =>
                  setState((prev) => ({
                    ...prev,
                    scheduler: { ...prev.scheduler, ...patch },
                  }))
                }
                onRunAutoProfileNow={() => void handleRunAutoProfileNow()}
                onAddWhitelist={(domain) => void handleToggleWhitelist(domain)}
                onRemoveWhitelist={(domain) => void handleToggleWhitelist(domain)}
                onToggleRule={(ruleId) =>
                  setState((prev) => ({
                    ...prev,
                    ledgerState: {
                      ...prev.ledgerState,
                      dynamicRules: prev.ledgerState.dynamicRules.map((r) =>
                        r.id === ruleId ? { ...r, enabled: !r.enabled } : r
                      ),
                    },
                  }))
                }
                onDeleteRule={(ruleId) =>
                  setState((prev) => ({
                    ...prev,
                    ledgerState: {
                      ...prev.ledgerState,
                      dynamicRules: prev.ledgerState.dynamicRules.filter((r) => r.id !== ruleId),
                    },
                  }))
                }
                onAddCustomRule={(rule) => void handleAddCustomRule(rule)}
                onRunAbBenchmark={(origin, seed) => {
                  const result = runAbScientificBenchmark(state, origin, { seed });
                  setState((prev) => ({
                    ...prev,
                    abBenchmarks: [
                      result,
                      ...prev.abBenchmarks.filter((b) => b.origin !== origin),
                    ],
                    eventLogs: [
                      makeEventLog(
                        'BENCHMARK',
                        `A/B-Experiment (${origin}, Seed ${result.seed}): t=${result.tStat}, df=${result.degreesOfFreedom}, d=${result.cohensD}, p=${result.pValue}.`,
                        `A/B Experiment (${origin}, Seed ${result.seed}): t=${result.tStat}, df=${result.degreesOfFreedom}, d=${result.cohensD}, p=${result.pValue}.`
                      ),
                      ...prev.eventLogs,
                    ].slice(0, 40),
                  }));
                }}
              />
            )}

            {activeTab === 'timemachine' && (
              <TimeMachineView
                state={state}
                onRollbackToTx={(txId) => void handleRollbackToTx(txId)}
                onRemoveQuarantine={(origin) =>
                  setState((prev) => ({
                    ...prev,
                    quarantineList: prev.quarantineList.filter((q) => q.origin !== origin),
                  }))
                }
                onExportSignedState={handleExportSignedState}
                onCreateManualCheckpoint={() => void handleCreateManualCheckpoint()}
                onSimulateTamper={handleSimulateTamper}
                onResealChain={handleResealChain}
                onInjectBreakageFault={() => void handleInjectBreakageFault()}
              />
            )}

            {activeTab === 'selftest' && (
              <SelfTestSettingsView
                state={state}
                desktopStatus={desktopStatus}
                onUpdateDesktopSettings={handleUpdateDesktopSettings}
                onQuitDesktopApp={handleQuitDesktopApp}
                onSetLocale={(locale: Locale) => setState((prev) => ({ ...prev, locale }))}
                onSetTheme={(theme: ThemeMode) => setState((prev) => ({ ...prev, theme }))}
                onResetOnboarding={() =>
                  setState((prev) => ({ ...prev, onboardingCompleted: false }))
                }
                onExportReport={handleExportReport}
                onResetAllData={() => {
                  window.localStorage.removeItem(STORAGE_KEY);
                  setState(buildDefaultState());
                  setBannerMessage({
                    tone: 'info',
                    text:
                      state.locale === 'de'
                        ? 'Lab-Zustand auf Werkseinstellungen zurückgesetzt.'
                        : 'Lab state reset to baseline.',
                  });
                }}
              />
            )}
          </div>
        </main>
      </div>

      <SidePanelCockpit
        open={sidePanelOpen}
        onClose={() => setSidePanelOpen(false)}
        state={state}
        desktopStatus={desktopStatus}
        onDryRunFinding={(f) => {
          setSidePanelOpen(false);
          handleOpenDryRun(f);
        }}
        onToggleWhitelistOrigin={(origin) => void handleToggleWhitelist(origin)}
        onToggleAutopilot={handleToggleAutopilot}
        onToggleDeepCoverage={() =>
          setState((prev) => ({ ...prev, deepCoverageEnabled: !prev.deepCoverageEnabled }))
        }
        onQuickCleanOrigin={(origin) => {
          const ids = state.findings
            .filter(
              (f) =>
                f.origin === origin &&
                f.status === 'open' &&
                f.recommendedAction !== null &&
                f.classification !== 'essential'
            )
            .map((f) => f.id);
          void handleBulkCleanFindings(ids);
        }}
        onTriggerPanic={() => void handleTriggerPanic()}
      />

      <DryRunModal
        preview={dryRunPreview}
        locale={state.locale}
        onClose={() => setDryRunPreview(null)}
        onConfirmExecute={(id, bypass) => void handleConfirmFix(id, bypass)}
      />

      <OnboardingModal
        open={!state.onboardingCompleted}
        locale={state.locale}
        initialProfile={state.scheduler.profile}
        whitelists={state.ledgerState.whitelists}
        onSkip={() => setState((prev) => ({ ...prev, onboardingCompleted: true }))}
        onComplete={(profile: ScientificProfile, whitelists: string[]) =>
          setState((prev) => ({
            ...prev,
            onboardingCompleted: true,
            scheduler: { ...prev.scheduler, profile },
            ledgerState: { ...prev.ledgerState, whitelists },
          }))
        }
      />
    </div>
  );
}
