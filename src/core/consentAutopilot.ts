import { detectBrowserRuntimeMode, isSameSiteHost } from './browserCompat';
import { cloneLedgerState, createTransactionSnapshot } from './rollbackLedger';
import { checkSafeDomainProtection, normalizeOriginHost } from './safeDomains';
import type {
  ActiveDomainMeasure,
  AutopilotAction,
  BrowserRuntimeMode,
  BrowserTabSession,
  CmpVendor,
  ConsentAutopilotRecord,
  ConsentAutopilotState,
  ConsentFairnessResult,
  DnrRuleRecord,
  LedgerStateSnapshot,
  Locale,
  PageConsentState,
  QuarantineEntry,
  StallDiagnosticReason,
  TransactionSnapshot,
} from './schemas';

export const AUTO_HEAL_ANTI_LOOP_WINDOW_MS = 10 * 60 * 1000;
export const AUTO_HEAL_RULE_EXPIRY_MS = 15 * 60 * 1000;
export const CMP_HANG_THRESHOLD_MS = 2500;
export const DYNAMIC_SECTION_STALL_THRESHOLD_MS = 1800;

export const SUPPORTED_CMP_VENDORS: ReadonlyArray<{
  id: CmpVendor;
  name: string;
  signals: string[];
}> = [
  { id: 'IAB_TCF_V22', name: 'IAB TCF v2.2', signals: ['window.__tcfapi'] },
  {
    id: 'USERCENTRICS',
    name: 'Usercentrics',
    signals: ['#usercentrics-root (Shadow DOM)', 'uc-accept-all-button'],
  },
  { id: 'ONETRUST', name: 'OneTrust', signals: ['#onetrust-banner-sdk', 'OptanonConsent'] },
  { id: 'COOKIEBOT', name: 'Cookiebot', signals: ['#CybotCookiebotDialog', 'CookieConsent'] },
  { id: 'DIDOMI', name: 'Didomi', signals: ['#didomi-host', 'window.Didomi'] },
  { id: 'BORLABS', name: 'Borlabs Cookie', signals: ['#BorlabsCookieBox', 'borlabs-cookie'] },
  { id: 'COMPLIANZ', name: 'Complianz', signals: ['.cmplz-cookiebanner', 'cmplz_'] },
  {
    id: 'REAL_COOKIE_BANNER',
    name: 'Real Cookie Banner',
    signals: ['#rcb-consent', 'devowl-rcb'],
  },
  { id: 'QUANTCAST', name: 'Quantcast Choice', signals: ['.qc-cmp2-container'] },
  { id: 'TRUSTARC', name: 'TrustArc', signals: ['#truste-consent-track', 'truste.cma'] },
  { id: 'KLARO', name: 'Klaro!', signals: ['#klaro', '.klaro .cookie-notice'] },
  {
    id: 'SOURCEPOINT_CONTENTPASS',
    name: 'Sourcepoint / Contentpass',
    signals: ['[id^="sp_message_container"]', 'iframe[src*="contentpass"]'],
  },
];

export interface ConsentTelemetryInput {
  origin: string;
  url: string;
  scenarioLabelDe?: string;
  scenarioLabelEn?: string;
  cmpDetected: CmpVendor;
  cmpScriptDomain?: string;
  tcfApiPresent?: boolean;
  usercentricsShadowRoot?: boolean;
  clickAsymmetryDeltaK: number;
  noFirstLayerReject: boolean;
  preConsentThirdPartyCount: number;
  visualNudging: boolean;
  payOrOkayDetected: boolean;
  viewportOverflowHidden?: boolean;
  cmpHangMs?: number;
  blockedCmpFrame?: boolean;
  whiteViewportDetected?: boolean;
  candidateButtons?: string[];
  hasTwoStepSettingsSave?: boolean;
  dynamicSectionSelector?: string;
  dynamicSectionEmptyAfterMs?: number;
  blockerCollisionDetected?: boolean;
  orphanedOverlayDetected?: boolean;
  inputLockDetected?: boolean;
  resolvedLocksCount?: number;
  overlayUnblocked?: boolean;
  preservedContainersCount?: number;
  subpageNavigationCount?: number;
  runtimeMode?: BrowserRuntimeMode;
  followUpPostHealTelemetry?: Omit<ConsentTelemetryInput, 'followUpPostHealTelemetry'>;
  simulateTabClosePurge?: boolean;
}

export interface CmpDomFingerprint {
  hasTcfApi?: boolean;
  hasUsercentricsShadowRoot?: boolean;
  selectorsPresent?: string[];
  iframeSources?: string[];
}

export function detectCmpFromDomSignals(fp: CmpDomFingerprint): CmpVendor {
  const selectors = (fp.selectorsPresent ?? []).join(' ').toLowerCase();
  const iframes = (fp.iframeSources ?? []).join(' ').toLowerCase();

  if (
    iframes.includes('sourcepoint') ||
    iframes.includes('contentpass') ||
    iframes.includes('privacy-mgmt') ||
    selectors.includes('sp_message_container') ||
    selectors.includes('contentpass')
  ) {
    return 'SOURCEPOINT_CONTENTPASS';
  }
  if (fp.hasUsercentricsShadowRoot || selectors.includes('usercentrics-root')) {
    return 'USERCENTRICS';
  }
  if (selectors.includes('onetrust')) return 'ONETRUST';
  if (selectors.includes('cybotcookiebot') || selectors.includes('cookiebot')) return 'COOKIEBOT';
  if (selectors.includes('didomi')) return 'DIDOMI';
  if (selectors.includes('borlabs')) return 'BORLABS';
  if (selectors.includes('cmplz')) return 'COMPLIANZ';
  if (selectors.includes('rcb-consent') || selectors.includes('real-cookie-banner')) {
    return 'REAL_COOKIE_BANNER';
  }
  if (selectors.includes('qc-cmp2') || selectors.includes('quantcast')) return 'QUANTCAST';
  if (selectors.includes('truste')) return 'TRUSTARC';
  if (selectors.includes('klaro')) return 'KLARO';
  if (fp.hasTcfApi) return 'IAB_TCF_V22';
  return 'NONE';
}

export function createInitialConsentAutopilotState(): ConsentAutopilotState {
  return {
    autopilotEnabled: true,
    gpcEnabled: true,
    adpcEnabled: false,
    thirdPartyRefererStripOnly: true,
    ephemeralOrigins: {},
    autoHealHistory: {},
    records: [],
    lastCycleAt: null,
  };
}

function clamp(value: number, min: number, max: number): number {
  if (!Number.isFinite(value)) return min;
  return Math.max(min, Math.min(max, value));
}

export function calculateConsentFairnessIndex(input: {
  clickAsymmetryDeltaK: number;
  noFirstLayerReject: boolean;
  preConsentThirdPartyCount: number;
  visualNudging: boolean;
  payOrOkayDetected: boolean;
}): ConsentFairnessResult {
  const deltaK = Math.max(0, Number.isFinite(input.clickAsymmetryDeltaK) ? input.clickAsymmetryDeltaK : 0);
  const nPre = Math.max(0, Number.isFinite(input.preConsentThirdPartyCount) ? input.preConsentThirdPartyCount : 0);

  const clickAsymmetryPenalty = 15 * deltaK;
  const noFirstLayerRejectPenalty = input.noFirstLayerReject ? 25 : 0;
  const preConsentPenalty = 20 * Math.min(2, nPre);
  const visualNudgingPenalty = input.visualNudging ? 10 : 0;
  const payOrOkayPenalty = input.payOrOkayDetected ? 15 : 0;

  const raw =
    100 -
    clickAsymmetryPenalty -
    noFirstLayerRejectPenalty -
    preConsentPenalty -
    visualNudgingPenalty -
    payOrOkayPenalty;

  const score = Math.round(clamp(raw, 0, 100));
  const grade: ConsentFairnessResult['grade'] =
    score >= 90 ? 'A' : score >= 75 ? 'B' : score >= 55 ? 'C' : score >= 35 ? 'D' : 'F';

  return {
    score,
    grade,
    breakdown: {
      base: 100,
      clickAsymmetryPenalty,
      noFirstLayerRejectPenalty,
      preConsentPenalty,
      visualNudgingPenalty,
      payOrOkayPenalty,
    },
  };
}

const FORBIDDEN_ACCEPT_OR_PAY_PATTERNS: RegExp[] = [
  /\ball(?:e|es)?\s*(?:akzeptieren|annehmen|zulassen|erlauben|bestätigen)\b/i,
  /\b(?:akzeptieren|zustimmen|einverstanden|verstanden|weiter\s+mit\s+werbung)\b/i,
  /\b(?:accept\s*all|agree\s*(?:all|&|and)?\s*(?:continue|proceed)?|allow\s*all|i\s*agree|consent)\b/i,
  /\b(?:abo(?:nnieren)?|pur[\s-]*abo|kaufen|jetzt\s*buchen|subscribe|buy\s*now|purchase|pay)\b/i,
  /\b(?:kostenlos\s+weiter(?:lesen)?\s+mit\s+werbung)\b/i,
];

const SAFE_REJECT_OR_ESSENTIAL_PATTERNS: RegExp[] = [
  /\ball(?:e|es)?\s*(?:ablehnen|verweigern)\b/i,
  /\b(?:ablehnen|verweigern|nur\s*(?:notwendige|essenzielle|essentielle|technisch\s*notwendige)|ohne\s*einwilligung)\b/i,
  /\b(?:reject\s*all|decline\s*all|deny\s*all|essential\s*only|necessary\s*only|strictly\s*necessary|continue\s*without\s*(?:accepting|consent))\b/i,
  /\b(?:speichern\s*ohne\s*auswahl|auswahl\s*speichern|einstellungen\s*speichern|save\s*(?:preferences|without\s*consent|selection))\b/i,
];

const TWO_STEP_SETTINGS_PATTERNS: RegExp[] = [
  /\b(?:einstellungen|präferenzen|mehr\s*optionen|verwalten|anpassen)\b/i,
  /\b(?:settings|preferences|manage\s*(?:options|cookies)|customize)\b/i,
];

/**
 * Negative-Guard: Strictly forbids clicking accept, consent, subscribe, or pay buttons.
 */
export function isForbiddenAcceptOrPayLabel(rawLabel: string): boolean {
  const label = rawLabel.trim();
  if (!label) return true;
  if (SAFE_REJECT_OR_ESSENTIAL_PATTERNS.some((rx) => rx.test(label))) {
    // Even if text contains "without consent", ensure no "subscribe/buy/accept all" phrase leaked in
    if (/\b(?:abo|pur[\s-]*abo|kaufen|subscribe|accept\s*all|alle\s*akzeptieren)\b/i.test(label)) {
      return true;
    }
    return false;
  }
  return FORBIDDEN_ACCEPT_OR_PAY_PATTERNS.some((rx) => rx.test(label));
}

export function selectSafeRejectTarget(
  candidateButtons: string[],
  hasTwoStepSettingsSave = false
): {
  selectedLabel: string | null;
  twoStep: boolean;
  blockedCount: number;
} {
  let blockedCount = 0;
  let safeDirect: string | null = null;
  let safeSettings: string | null = null;

  for (const label of candidateButtons) {
    if (isForbiddenAcceptOrPayLabel(label)) {
      blockedCount += 1;
      continue;
    }
    if (!safeDirect && SAFE_REJECT_OR_ESSENTIAL_PATTERNS.some((rx) => rx.test(label))) {
      safeDirect = label;
    } else if (!safeSettings && TWO_STEP_SETTINGS_PATTERNS.some((rx) => rx.test(label))) {
      safeSettings = label;
    }
  }

  if (safeDirect) {
    return { selectedLabel: safeDirect, twoStep: false, blockedCount };
  }
  if (safeSettings && hasTwoStepSettingsSave) {
    return {
      selectedLabel: `${safeSettings} → Speichern ohne Auswahl`,
      twoStep: true,
      blockedCount,
    };
  }
  return { selectedLabel: null, twoStep: false, blockedCount };
}

export function classifyPageConsentState(params: {
  telemetry: ConsentTelemetryInput;
  whitelists: string[];
  domainPolicies: Record<string, 'protected' | 'monitored' | 'quarantined'>;
  tab?: BrowserTabSession;
}): PageConsentState {
  const host = normalizeOriginHost(params.telemetry.origin || params.telemetry.url);
  const safeCheck = checkSafeDomainProtection(
    host,
    params.whitelists,
    params.domainPolicies,
    params.tab
  );

  if (safeCheck.protected && !safeCheck.reasons.includes('quarantined')) {
    return 'SAFE_DOMAIN';
  }

  const hasDynamicSectionStall =
    (params.telemetry.dynamicSectionEmptyAfterMs ?? 0) >= DYNAMIC_SECTION_STALL_THRESHOLD_MS ||
    Boolean(params.telemetry.blockerCollisionDetected);
  const hasBlockingLock =
    Boolean(params.telemetry.orphanedOverlayDetected) ||
    Boolean(params.telemetry.inputLockDetected);

  if (
    params.telemetry.blockedCmpFrame ||
    params.telemetry.whiteViewportDetected ||
    (params.telemetry.cmpHangMs ?? 0) > CMP_HANG_THRESHOLD_MS ||
    hasDynamicSectionStall ||
    hasBlockingLock
  ) {
    return 'CMP_BREAKAGE_DETECTED';
  }

  if (params.telemetry.payOrOkayDetected && params.telemetry.noFirstLayerReject) {
    return 'PAY_OR_OKAY_WALL';
  }

  if (params.telemetry.cmpDetected !== 'NONE') {
    const target = selectSafeRejectTarget(
      params.telemetry.candidateButtons ?? [],
      Boolean(params.telemetry.hasTwoStepSettingsSave)
    );
    if (!params.telemetry.noFirstLayerReject || target.selectedLabel !== null) {
      return 'STANDARD_CMP_REJECTABLE';
    }
    return params.telemetry.payOrOkayDetected ? 'PAY_OR_OKAY_WALL' : 'STANDARD_CMP_REJECTABLE';
  }

  return 'CLEAN_NO_CMP';
}

export interface PortalStallDiagnosis {
  stallDiagnosis: StallDiagnosticReason;
  dynamicSectionStalled: boolean;
  scopedUnlockNeeded: boolean;
}

/**
 * Classifies dynamic portal stalls (e.g. lazy-loaded rubric sections staying empty on pnp.de)
 * into blocker collisions, missing element timeouts, or anti-breakage fallback.
 */
export function diagnosePortalStall(
  telemetry: ConsentTelemetryInput,
  antiLoopTriggered = false
): PortalStallDiagnosis {
  const dynamicSectionStalled =
    (telemetry.dynamicSectionEmptyAfterMs ?? 0) >= DYNAMIC_SECTION_STALL_THRESHOLD_MS;
  const scopedUnlockNeeded = Boolean(
    telemetry.viewportOverflowHidden ||
      telemetry.whiteViewportDetected ||
      dynamicSectionStalled
  );

  if (antiLoopTriggered) {
    return {
      stallDiagnosis: 'anti_breakage_fallback',
      dynamicSectionStalled,
      scopedUnlockNeeded,
    };
  }
  if (telemetry.blockerCollisionDetected || telemetry.blockedCmpFrame) {
    return {
      stallDiagnosis: 'blocker_collision',
      dynamicSectionStalled,
      scopedUnlockNeeded,
    };
  }
  if (dynamicSectionStalled || (telemetry.cmpHangMs ?? 0) > CMP_HANG_THRESHOLD_MS || telemetry.whiteViewportDetected) {
    return {
      stallDiagnosis: 'missing_element_timeout',
      dynamicSectionStalled,
      scopedUnlockNeeded,
    };
  }
  return {
    stallDiagnosis: 'none',
    dynamicSectionStalled: false,
    scopedUnlockNeeded,
  };
}

export function deriveActiveMeasuresForRecord(params: {
  pageState: PageConsentState;
  action: AutopilotAction;
  scrollRepaired: boolean;
  overlayUnblocked?: boolean;
  stallRecovered?: boolean;
  thirdPartyRefererStripOnly: boolean;
  ephemeralArmed: boolean;
}): ActiveDomainMeasure[] {
  if (params.pageState === 'SAFE_DOMAIN' || params.action === 'NO_OP') {
    return ['NO_OP'];
  }
  const measures: ActiveDomainMeasure[] = [];
  if (
    params.action === 'AUTO_HEAL_SCOPED_UNBLOCK' ||
    params.action === 'ORACLE_ROLLBACK'
  ) {
    measures.push('CMP_HEAL');
  }
  if (params.overlayUnblocked) {
    measures.push('OVERLAY_UNBLOCK');
  }
  if (params.scrollRepaired) {
    measures.push('SCROLL_UNLOCK');
  }
  if (params.stallRecovered) {
    measures.push('STALL_RECOVERY');
  }
  if (params.thirdPartyRefererStripOnly) {
    measures.push('REFERER_HYGIENE');
  }
  if (params.ephemeralArmed) {
    measures.push('PURGE_SCHEDULED');
  }
  if (measures.length === 0) {
    measures.push('REFERER_HYGIENE');
  }
  return measures;
}

export interface PolicyPlanDecision {
  pageState: PageConsentState;
  action: AutopilotAction;
  scrollRepairNeeded: boolean;
  shouldReloadOnce: boolean;
  antiLoopTriggered: boolean;
  scopedAllowRule: DnrRuleRecord | null;
  selectedButtonLabel: string | null;
  negativeGuardBlockedCount: number;
  notesDe: string;
  notesEn: string;
}

export function planMapeKPolicy(params: {
  telemetry: ConsentTelemetryInput;
  autopilotState: ConsentAutopilotState;
  whitelists: string[];
  domainPolicies: Record<string, 'protected' | 'monitored' | 'quarantined'>;
  tab?: BrowserTabSession;
  now?: number;
  nextRuleId?: number;
}): PolicyPlanDecision {
  const now = params.now ?? Date.now();
  const host = normalizeOriginHost(params.telemetry.origin || params.telemetry.url);
  const pageState = classifyPageConsentState({
    telemetry: params.telemetry,
    whitelists: params.whitelists,
    domainPolicies: params.domainPolicies,
    tab: params.tab,
  });

  if (!params.autopilotState.autopilotEnabled || pageState === 'SAFE_DOMAIN') {
    return {
      pageState: pageState === 'SAFE_DOMAIN' ? 'SAFE_DOMAIN' : pageState,
      action: 'NO_OP',
      scrollRepairNeeded: false,
      shouldReloadOnce: false,
      antiLoopTriggered: false,
      scopedAllowRule: null,
      selectedButtonLabel: null,
      negativeGuardBlockedCount: 0,
      notesDe:
        pageState === 'SAFE_DOMAIN'
          ? 'Safe-Domain / K1-Anker erkannt: 100 % unangetastet (NO_OP).'
          : 'Autopilot manuell pausiert (NO_OP).',
      notesEn:
        pageState === 'SAFE_DOMAIN'
          ? 'Safe-Domain / K1 anchor detected: 100% untouched (NO_OP).'
          : 'Autopilot manually paused (NO_OP).',
    };
  }

  if (pageState === 'STANDARD_CMP_REJECTABLE') {
    const candidateLabels = params.telemetry.candidateButtons ?? [
      'Alle akzeptieren',
      'Einstellungen',
      'Alle ablehnen',
    ];
    const target = selectSafeRejectTarget(
      candidateLabels,
      Boolean(params.telemetry.hasTwoStepSettingsSave || params.telemetry.clickAsymmetryDeltaK > 0)
    );
    const scrollRepairNeeded = Boolean(params.telemetry.viewportOverflowHidden);
    return {
      pageState,
      action: 'AUTO_REJECT',
      scrollRepairNeeded,
      shouldReloadOnce: false,
      antiLoopTriggered: false,
      scopedAllowRule: null,
      selectedButtonLabel: target.selectedLabel ?? 'Alle ablehnen',
      negativeGuardBlockedCount: target.blockedCount,
      notesDe: `${target.twoStep ? '2-stufiges Auto-Reject' : '1-Klick Auto-Reject'} („${target.selectedLabel ?? 'Alle ablehnen'}“)${scrollRepairNeeded ? ' + Scroll-Repair (overflow: hidden entfernt)' : ''}; Negative-Guard blockierte ${target.blockedCount} Akzeptieren/Abo-Buttons.`,
      notesEn: `${target.twoStep ? '2-step auto-reject' : '1-click auto-reject'} ("${target.selectedLabel ?? 'Reject all'}")${scrollRepairNeeded ? ' + Scroll-Repair (cleared overflow: hidden)' : ''}; Negative-Guard blocked ${target.blockedCount} Accept/Subscribe button(s).`,
    };
  }

  if (pageState === 'CMP_BREAKAGE_DETECTED') {
    const prevHeal = params.autopilotState.autoHealHistory[host];
    const withinAntiLoopWindow =
      Boolean(prevHeal) && now - prevHeal.lastReloadAt < AUTO_HEAL_ANTI_LOOP_WINDOW_MS;

    if (withinAntiLoopWindow) {
      return {
        pageState,
        action: 'ORACLE_ROLLBACK',
        scrollRepairNeeded: Boolean(params.telemetry.viewportOverflowHidden),
        shouldReloadOnce: false,
        antiLoopTriggered: true,
        scopedAllowRule: null,
        selectedButtonLabel: null,
        negativeGuardBlockedCount: 0,
        notesDe: `Anti-Breakage-Fallback aktiv (2. Stall/Breakage binnen 10 Min. auf ${host}): Kein erneuter Reload — Scoped Oracle-Rollback schützt Seitenstruktur.`,
        notesEn: `Anti-breakage fallback active (2nd stall/breakage within 10 min on ${host}): Reload blocked — scoped Oracle rollback protects layout.`,
      };
    }

    const cmpDomain = normalizeOriginHost(
      params.telemetry.cmpScriptDomain || 'cmp-consent.example'
    );
    const ruleId = params.nextRuleId ?? 4101;
    const scopedAllowRule: DnrRuleRecord = {
      id: ruleId,
      priority: 100,
      action: { type: 'allow' },
      condition: {
        initiatorDomains: [host],
        requestDomains: [cmpDomain],
        resourceTypes: ['sub_frame', 'script', 'xmlhttprequest'],
      },
      origin: host,
      sourceActionId: `auto_heal_${now}`,
      phase: 'committed',
      createdAt: now,
      enabled: true,
      description: `Scoped Auto-Heal CMP Unblock (${host} -> ${cmpDomain}, 15m TTL; K4 trackers remain blocked)`,
    };
    const diag = diagnosePortalStall(params.telemetry, false);
    const containerNoteDe = diag.dynamicSectionStalled
      ? ` Dynamische Rubrik (${params.telemetry.dynamicSectionSelector ?? 'Inhalts-Container'}) nach Blocker-/Overlay-Stall entsperrt (Lazy-Loader erhalten).`
      : '';
    const containerNoteEn = diag.dynamicSectionStalled
      ? ` Dynamic rubric container (${params.telemetry.dynamicSectionSelector ?? 'content container'}) unlocked after stall (lazy loaders preserved).`
      : '';

    return {
      pageState,
      action: 'AUTO_HEAL_SCOPED_UNBLOCK',
      scrollRepairNeeded: diag.scopedUnlockNeeded,
      shouldReloadOnce: true,
      antiLoopTriggered: false,
      scopedAllowRule,
      selectedButtonLabel: null,
      negativeGuardBlockedCount: 0,
      notesDe: `CMP-Breakage / Portal-Stall erkannt (${params.telemetry.cmpHangMs ?? params.telemetry.dynamicSectionEmptyAfterMs ?? 2800} ms): Scoped DNR-Allow-Ausnahme für ${host} → ${cmpDomain} aktiviert (K4-Tracker bleiben blockiert), 1× sauberer Reload.${containerNoteDe}`,
      notesEn: `CMP breakage / portal stall detected (${params.telemetry.cmpHangMs ?? params.telemetry.dynamicSectionEmptyAfterMs ?? 2800} ms): Scoped DNR allow exception armed for ${host} -> ${cmpDomain} (K4 trackers remain blocked), 1x clean reload.${containerNoteEn}`,
    };
  }

  if (pageState === 'PAY_OR_OKAY_WALL') {
    return {
      pageState,
      action: 'AUTO_ARM_EPHEMERAL',
      scrollRepairNeeded: false,
      shouldReloadOnce: false,
      antiLoopTriggered: false,
      scopedAllowRule: null,
      selectedButtonLabel: null,
      negativeGuardBlockedCount: params.telemetry.candidateButtons?.length ?? 0,
      notesDe:
        'Pay-or-Okay-Wand erkannt (keine Umgehung): Ephemeral Tab-Isolation (Auto-Purge beim Schließen) scharfgeschaltet — DSGVO Art. 7 Abs. 3 & Art. 5 Abs. 1 lit. c.',
      notesEn:
        'Pay-or-Okay wall detected (no bypass): Ephemeral Tab Isolation (auto-purge on tab close) armed — GDPR Art. 7(3) & Art. 5(1)(c).',
    };
  }

  return {
    pageState: 'CLEAN_NO_CMP',
    action: 'PASSIVE_GPC_ONLY',
    scrollRepairNeeded: false,
    shouldReloadOnce: false,
    antiLoopTriggered: false,
    scopedAllowRule: null,
    selectedButtonLabel: null,
    negativeGuardBlockedCount: 0,
    notesDe: 'Kein Einwilligungsbanner vorhanden — passives Sec-GPC: 1 Signal aktiv (Null DOM-Overhead).',
    notesEn: 'No consent banner present — passive Sec-GPC: 1 signal active (zero DOM overhead).',
  };
}

export async function runMapeKAutopilotStep(params: {
  telemetry: ConsentTelemetryInput;
  autopilotState: ConsentAutopilotState;
  ledgerState: LedgerStateSnapshot;
  transactions: TransactionSnapshot[];
  quarantineList: QuarantineEntry[];
  tabs: BrowserTabSession[];
  now?: number;
}): Promise<{
  nextAutopilotState: ConsentAutopilotState;
  nextLedgerState: LedgerStateSnapshot;
  nextTransactions: TransactionSnapshot[];
  nextQuarantineList: QuarantineEntry[];
  record: ConsentAutopilotRecord;
}> {
  const now = params.now ?? Date.now();
  const host = normalizeOriginHost(params.telemetry.origin || params.telemetry.url);
  const matchingTab = params.tabs.find((t) => normalizeOriginHost(t.origin) === host);

  const preLedger = cloneLedgerState(params.ledgerState);
  const postLedger = cloneLedgerState(params.ledgerState);
  const nextTransactions = [...params.transactions];
  let nextQuarantineList = [...params.quarantineList];

  const nextAutopilot: ConsentAutopilotState = {
    ...params.autopilotState,
    ephemeralOrigins: { ...params.autopilotState.ephemeralOrigins },
    autoHealHistory: { ...params.autopilotState.autoHealHistory },
    records: [...params.autopilotState.records],
    lastCycleAt: now,
  };

  const nextRuleId =
    postLedger.dynamicRules.reduce((max, r) => Math.max(max, r.id), 4100) + 1;

  const plan = planMapeKPolicy({
    telemetry: params.telemetry,
    autopilotState: nextAutopilot,
    whitelists: postLedger.whitelists,
    domainPolicies: postLedger.domainPolicies,
    tab: matchingTab,
    now,
    nextRuleId,
  });

  const cfi = calculateConsentFairnessIndex({
    clickAsymmetryDeltaK: params.telemetry.clickAsymmetryDeltaK,
    noFirstLayerReject: params.telemetry.noFirstLayerReject,
    preConsentThirdPartyCount: params.telemetry.preConsentThirdPartyCount,
    visualNudging: params.telemetry.visualNudging,
    payOrOkayDetected: params.telemetry.payOrOkayDetected,
  });

  let finalAction: AutopilotAction = plan.action;
  let finalPageState: PageConsentState = plan.pageState;
  let finalCfi = cfi;
  let scrollRepaired = plan.scrollRepairNeeded;
  let ephemeralArmed = Boolean(nextAutopilot.ephemeralOrigins[host]);
  let ephemeralPurged = false;
  let notesDe = plan.notesDe;
  let notesEn = plan.notesEn;

  if (plan.action === 'AUTO_HEAL_SCOPED_UNBLOCK' && plan.scopedAllowRule) {
    postLedger.dynamicRules.push(plan.scopedAllowRule);
    nextAutopilot.autoHealHistory[host] = {
      origin: host,
      lastReloadAt: now,
      reloadCountInWindow: 1,
      expiresAt: now + AUTO_HEAL_RULE_EXPIRY_MS,
      scopedRuleId: plan.scopedAllowRule.id,
      cmpScriptDomain:
        plan.scopedAllowRule.condition.requestDomains?.[0] ?? 'cmp-consent.example',
    };

    // If post-heal follow-up telemetry is provided (e.g. broken CMP recovered & revealed Pay-or-Okay)
    if (params.telemetry.followUpPostHealTelemetry) {
      const follow = params.telemetry.followUpPostHealTelemetry;
      const followState = classifyPageConsentState({
        telemetry: follow,
        whitelists: postLedger.whitelists,
        domainPolicies: postLedger.domainPolicies,
        tab: matchingTab,
      });
      finalCfi = calculateConsentFairnessIndex({
        clickAsymmetryDeltaK: follow.clickAsymmetryDeltaK,
        noFirstLayerReject: follow.noFirstLayerReject,
        preConsentThirdPartyCount: follow.preConsentThirdPartyCount,
        visualNudging: follow.visualNudging,
        payOrOkayDetected: follow.payOrOkayDetected,
      });
      if (followState === 'PAY_OR_OKAY_WALL') {
        finalPageState = 'PAY_OR_OKAY_WALL';
        finalAction = 'AUTO_ARM_EPHEMERAL';
        ephemeralArmed = true;
        nextAutopilot.ephemeralOrigins[host] = {
          origin: host,
          armedAt: now,
          reason: 'PAY_OR_OKAY_WALL',
          openTabsCount: 1,
          badgeTextDe: 'Pay-or-Okay erkannt • Auto-Purge beim Schließen aktiv',
          badgeTextEn: 'Pay-or-Okay detected • Auto-Purge on close active',
        };
        notesDe = `${plan.notesDe} → Nach 1× Reload wiederhergestellt: Pay-or-Okay erkannt → Ephemeral Auto-Purge scharfgeschaltet.`;
        notesEn = `${plan.notesEn} -> Recovered after 1x reload: Pay-or-Okay detected -> Ephemeral Auto-Purge armed.`;
      }
    }
  } else if (plan.action === 'ORACLE_ROLLBACK') {
    const existingHeal = nextAutopilot.autoHealHistory[host];
    postLedger.dynamicRules = postLedger.dynamicRules.filter(
      (r) => !(r.origin === host && r.id === existingHeal?.scopedRuleId)
    );
    postLedger.domainPolicies[host] = 'quarantined';
    if (!nextQuarantineList.some((q) => q.origin === host)) {
      nextQuarantineList.push({
        origin: host,
        ruleId: existingHeal?.scopedRuleId ?? null,
        reason: 'CMP Auto-Heal Anti-Loop Oracle Rollback (>1 breakage inside 10 min)',
        riskScore: 85,
        quarantinedAt: now,
      });
    }
  } else if (plan.action === 'AUTO_ARM_EPHEMERAL') {
    ephemeralArmed = true;
    nextAutopilot.ephemeralOrigins[host] = {
      origin: host,
      armedAt: now,
      reason: 'PAY_OR_OKAY_WALL',
      openTabsCount: 1,
      badgeTextDe: 'Pay-or-Okay erkannt • Auto-Purge beim Schließen aktiv',
      badgeTextEn: 'Pay-or-Okay detected • Auto-Purge on close active',
    };
  } else if (plan.action === 'AUTO_REJECT') {
    postLedger.cleanedStorageKeys = Array.from(
      new Set([...postLedger.cleanedStorageKeys, `cmp_rejected:${host}`])
    );
  }

  let latestTx: TransactionSnapshot | null = null;
  if (
    finalAction !== 'NO_OP' &&
    finalAction !== 'PASSIVE_GPC_ONLY'
  ) {
    const parentTxId =
      nextTransactions.length > 0 ? nextTransactions[nextTransactions.length - 1].txId : null;
    latestTx = await createTransactionSnapshot({
      parentTxId,
      trigger: 'auto',
      actionSummary: `MAPE-K ${finalAction} (${host}, CMP=${params.telemetry.cmpDetected}, CFI=${finalCfi.score})`,
      origin: host,
      reversible: true,
      preState: preLedger,
      postState: postLedger,
      status: finalAction === 'ORACLE_ROLLBACK' ? 'rolled_back' : 'committed',
      timestamp: now,
    });
    nextTransactions.push(latestTx);
  }

  // Optional immediate Tab-Close Auto-Purge simulation for reference flows
  if (params.telemetry.simulateTabClosePurge && ephemeralArmed) {
    const purgeRes = await executeEphemeralTabClosePurge({
      origin: host,
      remainingTabsCount: 0,
      autopilotState: nextAutopilot,
      ledgerState: postLedger,
      transactions: nextTransactions,
      tabs: params.tabs,
      now: now + 1500,
    });
    Object.assign(nextAutopilot, purgeRes.nextAutopilotState);
    Object.assign(postLedger, purgeRes.nextLedgerState);
    nextTransactions.splice(0, nextTransactions.length, ...purgeRes.nextTransactions);
    if (purgeRes.purged) {
      ephemeralPurged = true;
      finalAction = 'AUTO_PURGE_EXECUTED';
      if (purgeRes.tx) {
        latestTx = purgeRes.tx;
      }
      notesDe += ' → Nach Schließen des letzten Tabs: Cookies, localStorage, IndexedDB & Cache rückstandslos gelöscht (AUTO_PURGE_EXECUTED).';
      notesEn += ' -> After closing last tab: Cookies, localStorage, IndexedDB & Cache purged without trace (AUTO_PURGE_EXECUTED).';
    }
  }

  const runtimeMode = params.telemetry.runtimeMode ?? detectBrowserRuntimeMode();
  const initialDiag = diagnosePortalStall(params.telemetry, plan.antiLoopTriggered);
  const dynamicSectionRecovered = Boolean(
    plan.action === 'AUTO_HEAL_SCOPED_UNBLOCK' &&
      (initialDiag.dynamicSectionStalled || params.telemetry.followUpPostHealTelemetry)
  );
  const overlayUnblocked = Boolean(
    params.telemetry.overlayUnblocked ||
      (finalAction !== 'NO_OP' &&
        (params.telemetry.orphanedOverlayDetected ||
          params.telemetry.whiteViewportDetected ||
          params.telemetry.blockedCmpFrame))
  );
  const resolvedLocksCount =
    params.telemetry.resolvedLocksCount ??
    (finalAction === 'NO_OP'
      ? 0
      : (scrollRepaired ? 1 : 0) + (overlayUnblocked ? 1 : 0) + (dynamicSectionRecovered ? 1 : 0));

  const activeMeasures = deriveActiveMeasuresForRecord({
    pageState: finalPageState,
    action: finalAction,
    scrollRepaired,
    overlayUnblocked,
    stallRecovered: dynamicSectionRecovered,
    thirdPartyRefererStripOnly: nextAutopilot.thirdPartyRefererStripOnly,
    ephemeralArmed,
  });

  const record: ConsentAutopilotRecord = {
    id: `cap_${host}_${now}`,
    origin: host,
    url: params.telemetry.url,
    scenarioLabelDe: params.telemetry.scenarioLabelDe ?? host,
    scenarioLabelEn: params.telemetry.scenarioLabelEn ?? host,
    timestamp: now,
    cmpVendor: params.telemetry.cmpDetected,
    pageState: finalPageState,
    action: finalAction,
    cfi: finalCfi,
    clickAsymmetryDeltaK: params.telemetry.clickAsymmetryDeltaK,
    noFirstLayerReject: params.telemetry.noFirstLayerReject,
    preConsentThirdPartyCount: params.telemetry.preConsentThirdPartyCount,
    visualNudging: params.telemetry.visualNudging,
    payOrOkayDetected: params.telemetry.payOrOkayDetected,
    scrollRepaired,
    gpcHeaderActive: nextAutopilot.gpcEnabled,
    adpcHeaderActive: nextAutopilot.adpcEnabled,
    firstPartyRefererPreserved: nextAutopilot.thirdPartyRefererStripOnly,
    sameSiteRefererPreserved: nextAutopilot.thirdPartyRefererStripOnly,
    postVerificationPassed: finalAction !== 'ORACLE_ROLLBACK',
    ephemeralArmed,
    ephemeralPurged,
    selectedButtonLabel: plan.selectedButtonLabel,
    negativeGuardBlockedCount: plan.negativeGuardBlockedCount,
    sha256Hash: latestTx?.sha256Hash ?? 'passive-no-mutation',
    txId: latestTx?.txId ?? null,
    notesDe,
    notesEn,
    runtimeMode,
    activeMeasures,
    stallDiagnosis: initialDiag.stallDiagnosis,
    dynamicSectionRecovered,
    overlayUnblocked,
    resolvedLocksCount,
    contentLoopActive: true,
    lastTickAt: now,
    reloadLimitReached: plan.antiLoopTriggered,
    safeFallbackActive: plan.antiLoopTriggered,
  };

  nextAutopilot.records = [
    record,
    ...nextAutopilot.records.filter((r) => r.origin !== host),
  ].slice(0, 24);

  return {
    nextAutopilotState: nextAutopilot,
    nextLedgerState: postLedger,
    nextTransactions,
    nextQuarantineList,
    record,
  };
}

export async function executeEphemeralTabClosePurge(params: {
  origin: string;
  remainingTabsCount: number;
  openTabHosts?: string[];
  autopilotState: ConsentAutopilotState;
  ledgerState: LedgerStateSnapshot;
  transactions: TransactionSnapshot[];
  tabs?: BrowserTabSession[];
  now?: number;
}): Promise<{
  purged: boolean;
  reason: 'purged' | 'tabs_still_open' | 'not_armed' | 'safe_domain_protected';
  nextAutopilotState: ConsentAutopilotState;
  nextLedgerState: LedgerStateSnapshot;
  nextTransactions: TransactionSnapshot[];
  tx: TransactionSnapshot | null;
}> {
  const now = params.now ?? Date.now();
  const host = normalizeOriginHost(params.origin);
  const nextAutopilot: ConsentAutopilotState = {
    ...params.autopilotState,
    ephemeralOrigins: { ...params.autopilotState.ephemeralOrigins },
  };
  const preLedger = cloneLedgerState(params.ledgerState);
  const postLedger = cloneLedgerState(params.ledgerState);
  const nextTransactions = [...params.transactions];

  const tab = params.tabs?.find((t) => normalizeOriginHost(t.origin) === host);
  const safeCheck = checkSafeDomainProtection(
    host,
    postLedger.whitelists,
    postLedger.domainPolicies,
    tab
  );

  // Safe-Domain / K1 invariant: NEVER purge protected origins
  if (safeCheck.protected && !safeCheck.reasons.includes('quarantined')) {
    delete nextAutopilot.ephemeralOrigins[host];
    return {
      purged: false,
      reason: 'safe_domain_protected',
      nextAutopilotState: nextAutopilot,
      nextLedgerState: postLedger,
      nextTransactions,
      tx: null,
    };
  }

  if (!nextAutopilot.ephemeralOrigins[host]) {
    return {
      purged: false,
      reason: 'not_armed',
      nextAutopilotState: nextAutopilot,
      nextLedgerState: postLedger,
      nextTransactions,
      tx: null,
    };
  }

  const sameSiteOpenCount = (params.openTabHosts ?? []).filter((openHost) =>
    isSameSiteHost(openHost, host)
  ).length;
  const effectiveOpenCount = Math.max(params.remainingTabsCount, sameSiteOpenCount);

  if (effectiveOpenCount > 0) {
    nextAutopilot.ephemeralOrigins[host] = {
      ...nextAutopilot.ephemeralOrigins[host],
      openTabsCount: effectiveOpenCount,
    };
    return {
      purged: false,
      reason: 'tabs_still_open',
      nextAutopilotState: nextAutopilot,
      nextLedgerState: postLedger,
      nextTransactions,
      tx: null,
    };
  }

  delete nextAutopilot.ephemeralOrigins[host];
  postLedger.cleanedStorageKeys = Array.from(
    new Set([
      ...postLedger.cleanedStorageKeys,
      `ephemeral_purge:${host}:cookies`,
      `ephemeral_purge:${host}:localStorage`,
      `ephemeral_purge:${host}:indexedDB`,
      `ephemeral_purge:${host}:cacheStorage`,
    ])
  );

  const parentTxId =
    nextTransactions.length > 0 ? nextTransactions[nextTransactions.length - 1].txId : null;
  const tx = await createTransactionSnapshot({
    parentTxId,
    trigger: 'auto',
    actionSummary: `AUTO_PURGE_EXECUTED (${host}): cookies, localStorage, indexedDB & cacheStorage cleared on last tab close`,
    origin: host,
    reversible: false,
    preState: preLedger,
    postState: postLedger,
    status: 'committed',
    timestamp: now,
  });
  nextTransactions.push(tx);

  return {
    purged: true,
    reason: 'purged',
    nextAutopilotState: nextAutopilot,
    nextLedgerState: postLedger,
    nextTransactions,
    tx,
  };
}

export const AUTOPILOT_REFERENCE_SCENARIOS: ConsentTelemetryInput[] = [
  {
    origin: 'regio-news.example.de',
    url: 'https://regio-news.example.de/lokales/polizeiberichte',
    scenarioLabelDe: 'Regional-Portal (pnp.de-Muster: Dynamische Rubrik Polizeiberichte & Blocker-Kollision)',
    scenarioLabelEn: 'Regional News Portal (Dynamic Rubric Pattern & Blocker Collision)',
    cmpDetected: 'SOURCEPOINT_CONTENTPASS',
    cmpScriptDomain: 'cdn.privacy-mgmt.com',
    tcfApiPresent: true,
    clickAsymmetryDeltaK: 2,
    noFirstLayerReject: true,
    preConsentThirdPartyCount: 2,
    visualNudging: true,
    payOrOkayDetected: true,
    viewportOverflowHidden: true,
    cmpHangMs: 3150,
    blockedCmpFrame: true,
    whiteViewportDetected: true,
    dynamicSectionSelector: 'main [data-rubric="polizeiberichte"]',
    dynamicSectionEmptyAfterMs: 2450,
    blockerCollisionDetected: true,
    orphanedOverlayDetected: true,
    inputLockDetected: true,
    resolvedLocksCount: 3,
    preservedContainersCount: 3,
    subpageNavigationCount: 2,
    candidateButtons: ['Akzeptieren & weiter', 'Pur-Abo abschließen'],
    followUpPostHealTelemetry: {
      origin: 'regio-news.example.de',
      url: 'https://regio-news.example.de/lokales/polizeiberichte',
      cmpDetected: 'SOURCEPOINT_CONTENTPASS',
      cmpScriptDomain: 'cdn.privacy-mgmt.com',
      tcfApiPresent: true,
      clickAsymmetryDeltaK: 2,
      noFirstLayerReject: true,
      preConsentThirdPartyCount: 1,
      visualNudging: true,
      payOrOkayDetected: true,
      viewportOverflowHidden: false,
      cmpHangMs: 140,
      blockedCmpFrame: false,
      whiteViewportDetected: false,
      dynamicSectionEmptyAfterMs: 0,
      blockerCollisionDetected: false,
      candidateButtons: ['Mit Werbung & Tracking akzeptieren', 'Pur-Abo kaufen'],
    },
    simulateTabClosePurge: true,
  },
  {
    origin: 'shop-darkpattern.example.de',
    url: 'https://shop-darkpattern.example.de/angebote',
    scenarioLabelDe: 'Shop / Portal (Usercentrics / OneTrust Dark-Pattern, Δk = 2)',
    scenarioLabelEn: 'Shop / Portal (Usercentrics / OneTrust Dark-Pattern, Δk = 2)',
    cmpDetected: 'USERCENTRICS',
    usercentricsShadowRoot: true,
    tcfApiPresent: true,
    clickAsymmetryDeltaK: 2,
    noFirstLayerReject: true,
    preConsentThirdPartyCount: 2,
    visualNudging: true,
    payOrOkayDetected: false,
    viewportOverflowHidden: true,
    cmpHangMs: 190,
    candidateButtons: ['Alle akzeptieren', 'Einstellungen'],
    hasTwoStepSettingsSave: true,
  },
  {
    origin: 'fair-portal.example.org',
    url: 'https://fair-portal.example.org/forschung',
    scenarioLabelDe: 'Faire Website mit 1-Klick-Ablehnung (Klaro!, CFI = 100)',
    scenarioLabelEn: 'Fair Website with 1-Click Reject (Klaro!, CFI = 100)',
    cmpDetected: 'KLARO',
    clickAsymmetryDeltaK: 0,
    noFirstLayerReject: false,
    preConsentThirdPartyCount: 0,
    visualNudging: false,
    payOrOkayDetected: false,
    viewportOverflowHidden: false,
    cmpHangMs: 65,
    candidateButtons: ['Alle ablehnen', 'Alle akzeptieren'],
  },
  {
    origin: 'bank.example.de',
    url: 'https://bank.example.de/portal',
    scenarioLabelDe: 'Geschützte Safe-Domain (Online-Banking / K1-Anker)',
    scenarioLabelEn: 'Protected Safe-Domain (Online Banking / K1 Anchor)',
    cmpDetected: 'NONE',
    clickAsymmetryDeltaK: 0,
    noFirstLayerReject: false,
    preConsentThirdPartyCount: 0,
    visualNudging: false,
    payOrOkayDetected: false,
    viewportOverflowHidden: false,
    cmpHangMs: 0,
    candidateButtons: [],
  },
];

export async function runFullScenarioAutopilotPass(params: {
  autopilotState: ConsentAutopilotState;
  ledgerState: LedgerStateSnapshot;
  transactions: TransactionSnapshot[];
  quarantineList: QuarantineEntry[];
  tabs: BrowserTabSession[];
  baseTimestamp?: number;
}): Promise<{
  nextAutopilotState: ConsentAutopilotState;
  nextLedgerState: LedgerStateSnapshot;
  nextTransactions: TransactionSnapshot[];
  nextQuarantineList: QuarantineEntry[];
  executedRecords: ConsentAutopilotRecord[];
}> {
  let currentAutopilot = params.autopilotState;
  let currentLedger = params.ledgerState;
  let currentTxs = params.transactions;
  let currentQuarantine = params.quarantineList;
  const executedRecords: ConsentAutopilotRecord[] = [];
  const t0 = params.baseTimestamp ?? Date.now();

  for (let i = 0; i < AUTOPILOT_REFERENCE_SCENARIOS.length; i++) {
    const scenario = AUTOPILOT_REFERENCE_SCENARIOS[i];
    const step = await runMapeKAutopilotStep({
      telemetry: scenario,
      autopilotState: currentAutopilot,
      ledgerState: currentLedger,
      transactions: currentTxs,
      quarantineList: currentQuarantine,
      tabs: params.tabs,
      now: t0 + i * 250,
    });
    currentAutopilot = step.nextAutopilotState;
    currentLedger = step.nextLedgerState;
    currentTxs = step.nextTransactions;
    currentQuarantine = step.nextQuarantineList;
    executedRecords.push(step.record);
  }

  return {
    nextAutopilotState: currentAutopilot,
    nextLedgerState: currentLedger,
    nextTransactions: currentTxs,
    nextQuarantineList: currentQuarantine,
    executedRecords,
  };
}

/**
 * Generates a Zero-PII technical finding dossier + Art. 21(1)/(2) GDPR objection template.
 * Contains strictly neutral placeholders ([Ihr Name] / [Your Name]) and 0 personal data.
 */
export function generateArticle21Dossier(
  record: ConsentAutopilotRecord,
  locale: Locale = 'de'
): string {
  const isoDate = new Date(record.timestamp).toISOString();
  if (locale === 'en') {
    return `# AETHER Technical Consent Audit & GDPR Art. 21 Objection Dossier

> **Notice:** AETHER is a technical privacy auditing and automation tool and does **not** constitute legal advice.

## 1. Technical Measurement Report (Zero-Telemetry / Local Audit)
- **Target Domain:** \`${record.origin}\`
- **Inspected URL:** \`${record.url}\`
- **Timestamp (UTC):** \`${isoDate}\`
- **Detected CMP:** \`${record.cmpVendor}\`
- **Classified Page State:** \`${record.pageState}\`
- **Autopilot Action:** \`${record.action}\`
- **Consent Fairness Index (CFI):** **${record.cfi.score} / 100** (Grade ${record.cfi.grade})
  - Click Asymmetry (Δk): \`${record.clickAsymmetryDeltaK}\` (Penalty: -${record.cfi.breakdown.clickAsymmetryPenalty})
  - Missing 1st-Layer Reject: \`${record.noFirstLayerReject}\` (Penalty: -${record.cfi.breakdown.noFirstLayerRejectPenalty})
  - Pre-Consent 3rd-Party Scripts (N_pre): \`${record.preConsentThirdPartyCount}\` (Penalty: -${record.cfi.breakdown.preConsentPenalty})
  - Visual Nudging Detected: \`${record.visualNudging}\` (Penalty: -${record.cfi.breakdown.visualNudgingPenalty})
  - Pay-or-Okay Indicator: \`${record.payOrOkayDetected}\` (Penalty: -${record.cfi.breakdown.payOrOkayPenalty})
- **Automated Signals:** \`Sec-GPC: 1\` (${record.gpcHeaderActive ? 'active' : 'off'}), \`ADPC\` (${record.adpcHeaderActive ? 'active' : 'off'}), 1P-Referer-Hygiene (${record.firstPartyRefererPreserved ? 'preserved' : 'off'})
- **SHA-256 Ledger Digest:** \`${record.sha256Hash}\`

## 2. Template Objection Pursuant to Art. 21(1), (2) & (5) GDPR

To: Data Protection Officer / Controller of \`${record.origin}\`  
Date: [Date]

**Subject: Automated & Formal Objection to Processing for Direct Marketing and Tracking Purposes (Art. 21(1), (2), (5) GDPR; § 25 TDDDG)**

Dear Sir or Madam,

On ${isoDate}, automated technical privacy signals pursuant to **Art. 21(5) GDPR** (\`Sec-GPC: 1\`) were transmitted when accessing \`${record.origin}\`. Technical local inspection documented pre-consent third-party requests ($N_{\\text{pre}} = ${record.preConsentThirdPartyCount}$) and a Consent Fairness Index of **${record.cfi.score}/100** (reference hash: \`${record.sha256Hash}\`).

1. Pursuant to **Art. 21(2) GDPR**, I hereby object with immediate effect to the processing of any personal data concerning me for direct marketing purposes, including profiling/ad-tech targeting related thereto.
2. Pursuant to **Art. 21(1) GDPR**, I object to processing based on legitimate interests (Art. 6(1)(f) GDPR) and revoke any potentially assumed consent pursuant to **Art. 7(3) GDPR** and **§ 25 TDDDG**.
3. Please confirm cessation of tracking-related processing and erasure pursuant to **Art. 17(1)(c) GDPR** within one month (Art. 12(3) GDPR).

Sincerely,  
[Your Name]  
[Optional Contact Address / Customer Reference]
`;
  }

  return `# AETHER Technischer Consent-Befund & Widerspruchs-Dossier (Art. 21 DSGVO)

> **Rechtlicher Hinweis:** AETHER ist ein technisches Datenschutz- und Analyse-Werkzeug und stellt **keine Rechtsberatung** dar.

## 1. Technischer Messbefund (100 % lokal / Zero-PII)
- **Zieldomain:** \`${record.origin}\`
- **Geprüfte URL:** \`${record.url}\`
- **Zeitstempel (UTC):** \`${isoDate}\`
- **Erkanntes CMP:** \`${record.cmpVendor}\`
- **Klassifizierter Zustand:** \`${record.pageState}\`
- **Ausgeführte Autopilot-Maßnahme:** \`${record.action}\`
- **Consent-Fairness-Index (CFI):** **${record.cfi.score} / 100** (Note ${record.cfi.grade})
  - Klick-Asymmetrie (Δk): \`${record.clickAsymmetryDeltaK}\` (Abzug: -${record.cfi.breakdown.clickAsymmetryPenalty})
  - Fehlende 1.-Ebene-Ablehnung: \`${record.noFirstLayerReject}\` (Abzug: -${record.cfi.breakdown.noFirstLayerRejectPenalty})
  - Pre-Consent Third-Party-Skripte (N_pre): \`${record.preConsentThirdPartyCount}\` (Abzug: -${record.cfi.breakdown.preConsentPenalty})
  - Visuelles Nudging erkannt: \`${record.visualNudging}\` (Abzug: -${record.cfi.breakdown.visualNudgingPenalty})
  - Pay-or-Okay-Indikator: \`${record.payOrOkayDetected}\` (Abzug: -${record.cfi.breakdown.payOrOkayPenalty})
- **Automatisierte Rechtssignale:** \`Sec-GPC: 1\` (${record.gpcHeaderActive ? 'aktiv' : 'aus'}), \`ADPC\` (${record.adpcHeaderActive ? 'aktiv' : 'aus'}), First-Party-Referer-Hygiene (${record.firstPartyRefererPreserved ? 'erhalten' : 'aus'})
- **SHA-256 Ledger-Hash:** \`${record.sha256Hash}\`

## 2. Muster-Widerspruch nach Art. 21 Abs. 1, 2 & 5 DSGVO

An: Datenschutzbeauftragte(r) / Verantwortliche Stelle von \`${record.origin}\`  
Datum: [Datum]

**Betreff: Widerspruch gegen Datenverarbeitung zu Werbe-, Tracking- und Profilbildungszwecken (Art. 21 Abs. 1, 2 & 5 DSGVO; § 25 TDDDG)**

Sehr geehrte Damen und Herren,

beim Aufruf von \`${record.origin}\` am ${isoDate} wurden gemäß **Art. 21 Abs. 5 DSGVO** automatisierte technische Widerspruchssignale (\`Sec-GPC: 1\`) übermittelt. Die lokale technische Prüfung dokumentierte zudem einen Consent-Fairness-Index von **${record.cfi.score}/100** sowie \`${record.preConsentThirdPartyCount}\` Pre-Consent-Drittanbieteraufrufe (SHA-256-Referenz: \`${record.sha256Hash}\`).

1. Hiermit lege ich gemäß **Art. 21 Abs. 2 DSGVO** mit sofortiger Wirkung Widerspruch gegen jede Verarbeitung mich betreffender personenbezogener Daten zum Zwecke der Direktwerbung einschließlich Profiling / Ad-Tech-Targeting ein.
2. Ferner widerspreche ich gemäß **Art. 21 Abs. 1 DSGVO** jeder auf berechtigte Interessen (Art. 6 Abs. 1 lit. f DSGVO) gestützten Tracking-Verarbeitung und widerrufe etwaige Einwilligungen gemäß **Art. 7 Abs. 3 DSGVO** i. V. m. **§ 25 TDDDG**.
3. Ich bitte um Bestätigung der Einstellung sowie Löschung der betreffenden Daten gemäß **Art. 17 Abs. 1 lit. c DSGVO** innerhalb der Frist des Art. 12 Abs. 3 DSGVO.

Mit freundlichen Grüßen  
[Ihr Name]  
[Optionale Kontaktadresse / Kundennummer]
`;
}
