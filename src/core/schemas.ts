export type EvidenceClassification =
  | 'essential'
  | 'mixed'
  | 'conditional'
  | 'redundant_or_broken';

export type FindingCategory =
  | 'loaf'
  | 'error'
  | 'tracker_fp'
  | 'storage_cookie'
  | 'tab_bloat'
  | 'extension'
  | 'bookmark'
  | 'bfcache';

export type FixActionType =
  | 'dnr_strip_params'
  | 'dnr_sanitize_headers'
  | 'dnr_block'
  | 'tab_discard'
  | 'tab_dedupe'
  | 'cookie_clean'
  | 'storage_clean'
  | 'sw_unregister'
  | 'ext_disable'
  | 'bookmark_archive'
  | 'runtime_micro_repair';

export type ScientificProfile = 'conservative' | 'balanced' | 'strict';
export type ThemeMode = 'light' | 'dark';
export type Locale = 'de' | 'en';

export interface DnrRuleDraft {
  id: number;
  priority: number;
  action: {
    type: 'block' | 'modifyHeaders' | 'redirect' | 'allow';
    requestHeaders?: Array<{ header: string; operation: 'remove' | 'set'; value?: string }>;
    redirect?: { transform?: { queryTransform?: { removeParams: string[] } } };
  };
  condition: {
    urlFilter?: string;
    domainType?: 'firstParty' | 'thirdParty';
    initiatorDomains?: string[];
    requestDomains?: string[];
    resourceTypes?: string[];
  };
}

export interface DnrRuleRecord extends DnrRuleDraft {
  origin: string;
  sourceActionId: string;
  phase: 'canary' | 'committed' | 'paused';
  createdAt: number;
  enabled: boolean;
  description: string;
}

export interface FixAction {
  actionId: string;
  type: FixActionType;
  scope: 'domain' | 'global' | 'tab';
  target: string;
  reversible: boolean;
  dryRunSummary: string;
  dnrRuleDraft?: DnrRuleDraft;
}

export interface AuditMetrics {
  transferBytes: number;
  loafBlockingMs: number;
  errorCount: number;
  domNodes: number;
  swdmCo2Grams: number;
}

export interface AuditFinding {
  id: string;
  category: FindingCategory;
  origin: string;
  resourceUrl: string;
  classification: EvidenceClassification;
  confidence: number;
  impactScore: number;
  metrics: AuditMetrics;
  evidence: string;
  explanationPlain: string;
  reversible: boolean;
  recommendedAction: FixAction | null;
  status: 'open' | 'canary' | 'fixed' | 'ignored';
}

export interface BreakageSignals {
  jsErrorsDelta: number;
  networkErrorsDelta: number;
  visibleTextDropRatio: number;
  brokenImagesDelta: number;
  firstPartyFailure: boolean;
}

export interface BreakageReport {
  tabId: number;
  origin: string;
  txId: string;
  riskScore: number;
  signals: BreakageSignals;
  decision: 'pass' | 'warn' | 'auto_rollback';
  timestamp: number;
}

export interface LedgerStateSnapshot {
  dynamicRules: DnrRuleRecord[];
  disabledExtensions: string[];
  discardedTabs: number[];
  closedDuplicateTabs: string[];
  archivedBookmarks: string[];
  cleanedStorageKeys: string[];
  whitelists: string[];
  blacklists: string[];
  domainPolicies: Record<string, 'protected' | 'monitored' | 'quarantined'>;
}

export interface TransactionSnapshot {
  txId: string;
  parentTxId: string | null;
  timestamp: number;
  sha256Hash: string;
  trigger: 'manual' | 'auto' | 'scheduled' | 'rollback' | 'panic';
  actionSummary: string;
  origin: string;
  reversible: boolean;
  preState: LedgerStateSnapshot;
  postState: LedgerStateSnapshot;
  status: 'canary' | 'committed' | 'rolled_back';
  breakageReport?: BreakageReport;
}

export interface BrowserTabSession {
  tabId: number;
  origin: string;
  url: string;
  title: string;
  pinned: boolean;
  activeMedia: boolean;
  dirtyForm: boolean;
  discarded: boolean;
  duplicateOfTabId: number | null;
  inactiveMinutes: number;
  memoryMb: number;
  domNodes: number;
  domDepth: number;
  loafBlockingMs: number;
  inpMs: number;
  clsScore: number;
  transferBytes: number;
  unusedJsRatio: number;
  unusedCssRatio: number;
  bfcacheBlockedReasons: string[];
  healthScore: number;
  isLiveBrowserTab?: boolean;
}

export interface ExtensionAuditItem {
  id: string;
  name: string;
  enabled: boolean;
  permissions: string[];
  conflictGroup: string | null;
  overheadMs: number;
  lastActiveDaysAgo: number;
  recommendation: EvidenceClassification;
}

export interface StorageBucketInfo {
  id: string;
  origin: string;
  kind: 'cookie_3p' | 'cookie_1p' | 'localStorage' | 'indexedDB' | 'cacheStorage' | 'serviceWorker';
  itemCount: number;
  sizeBytes: number;
  staleDays: number;
  authCritical: boolean;
  classification: EvidenceClassification;
}

export interface BookmarkAuditItem {
  id: string;
  title: string;
  url: string;
  folder: string;
  issue: 'duplicate' | 'dead_404' | 'dns_error' | 'healthy';
  archived: boolean;
}

export interface PermissionAuditItem {
  origin: string;
  permissions: Array<'notifications' | 'geolocation' | 'camera' | 'microphone' | 'clipboard-read'>;
  notificationVolumePerWeek: number;
  riskLevel: 'low' | 'medium' | 'high';
}

export interface WebGraphNode {
  id: string;
  label: string;
  kind: 'origin' | 'script' | 'tracker' | 'iframe' | 'storage' | 'fingerprint';
  classification: EvidenceClassification;
  loafMs: number;
  transferKb: number;
  findingId?: string;
}

export interface WebGraphEdge {
  source: string;
  target: string;
  relation: 'loads' | 'injects' | 'writes_storage' | 'exfiltrates' | 'probes_fp';
}

export interface WebGraphData {
  origin: string;
  nodes: WebGraphNode[];
  edges: WebGraphEdge[];
}

export interface AbBenchmarkResult {
  origin: string;
  timestamp: number;
  sampleSize: number;
  seed: number;
  p95BaselineMs: number;
  p95OptimizedMs: number;
  tStat: number;
  degreesOfFreedom: number;
  pValueNum: number;
  pValue: string;
  cohensD: number;
  hedgesG: number;
  ci95Lower: number;
  ci95Upper: number;
  significant: boolean;
  baseline: {
    loafBlockingMs: number;
    transferKb: number;
    domNodes: number;
    requestsCount: number;
    errorCount: number;
    co2Grams: number;
  };
  optimized: {
    loafBlockingMs: number;
    transferKb: number;
    domNodes: number;
    requestsCount: number;
    errorCount: number;
    co2Grams: number;
  };
  delta: {
    loafBlockingMs: number;
    transferKb: number;
    domNodes: number;
    requestsCount: number;
    errorCount: number;
    co2Grams: number;
  };
}

export interface SystemEventLog {
  id: string;
  time: string;
  category: string;
  messageDe: string;
  messageEn: string;
}

export interface SchedulerConfig {
  autoMode: boolean;
  profile: ScientificProfile;
  interval: 'hourly' | 'daily' | 'weekly';
  maxTabsThreshold: number;
  maxBloatMbThreshold: number;
  canaryWindowSeconds: number;
  notificationsEnabled: boolean;
  lastRunAt: number | null;
}

export interface SelfTestAssertion {
  id: string;
  name: string;
  passed: boolean;
  durationMs: number;
  details: string;
}

export interface CanaryTrial {
  txId: string;
  findingId: string;
  origin: string;
  tabId: number;
  ruleId: number | null;
  startedAt: number;
  expiresAt: number;
  actionSummary: string;
}

export interface QuarantineEntry {
  origin: string;
  ruleId: number | null;
  reason: string;
  riskScore: number;
  quarantinedAt: number;
}

export interface PrePanicSnapshot {
  ledgerState: LedgerStateSnapshot;
  activeCanaries: CanaryTrial[];
  findings: AuditFinding[];
}

export type PageConsentState =
  | 'SAFE_DOMAIN'
  | 'STANDARD_CMP_REJECTABLE'
  | 'CMP_BREAKAGE_DETECTED'
  | 'PAY_OR_OKAY_WALL'
  | 'CLEAN_NO_CMP';

export type CmpVendor =
  | 'IAB_TCF_V22'
  | 'USERCENTRICS'
  | 'ONETRUST'
  | 'COOKIEBOT'
  | 'DIDOMI'
  | 'BORLABS'
  | 'COMPLIANZ'
  | 'REAL_COOKIE_BANNER'
  | 'QUANTCAST'
  | 'TRUSTARC'
  | 'KLARO'
  | 'SOURCEPOINT_CONTENTPASS'
  | 'NONE';

export type AutopilotAction =
  | 'NO_OP'
  | 'AUTO_REJECT'
  | 'AUTO_HEAL_SCOPED_UNBLOCK'
  | 'AUTO_ARM_EPHEMERAL'
  | 'AUTO_PURGE_EXECUTED'
  | 'ORACLE_ROLLBACK'
  | 'PASSIVE_GPC_ONLY';

export interface ConsentFairnessBreakdown {
  base: number;
  clickAsymmetryPenalty: number;
  noFirstLayerRejectPenalty: number;
  preConsentPenalty: number;
  visualNudgingPenalty: number;
  payOrOkayPenalty: number;
}

export interface ConsentFairnessResult {
  score: number;
  grade: 'A' | 'B' | 'C' | 'D' | 'F';
  breakdown: ConsentFairnessBreakdown;
}

export interface AutoHealOriginEntry {
  origin: string;
  lastReloadAt: number;
  reloadCountInWindow: number;
  expiresAt: number;
  scopedRuleId: number;
  cmpScriptDomain: string;
}

export interface EphemeralOriginEntry {
  origin: string;
  armedAt: number;
  reason: 'PAY_OR_OKAY_WALL';
  openTabsCount: number;
  badgeTextDe: string;
  badgeTextEn: string;
}

export type BrowserRuntimeMode = 'chromium-mv3' | 'firefox' | 'web-lab';

export type ActiveDomainMeasure =
  | 'NO_OP'
  | 'CMP_HEAL'
  | 'OVERLAY_UNBLOCK'
  | 'SCROLL_UNLOCK'
  | 'STALL_RECOVERY'
  | 'REFERER_HYGIENE'
  | 'PURGE_SCHEDULED';

export type StallDiagnosticReason =
  | 'none'
  | 'blocker_collision'
  | 'missing_element_timeout'
  | 'anti_breakage_fallback';

export interface ConsentAutopilotRecord {
  id: string;
  origin: string;
  url: string;
  scenarioLabelDe: string;
  scenarioLabelEn: string;
  timestamp: number;
  cmpVendor: CmpVendor;
  pageState: PageConsentState;
  action: AutopilotAction;
  cfi: ConsentFairnessResult;
  clickAsymmetryDeltaK: number;
  noFirstLayerReject: boolean;
  preConsentThirdPartyCount: number;
  visualNudging: boolean;
  payOrOkayDetected: boolean;
  scrollRepaired: boolean;
  gpcHeaderActive: boolean;
  adpcHeaderActive: boolean;
  firstPartyRefererPreserved: boolean;
  postVerificationPassed: boolean;
  ephemeralArmed: boolean;
  ephemeralPurged: boolean;
  selectedButtonLabel: string | null;
  negativeGuardBlockedCount: number;
  sha256Hash: string;
  txId: string | null;
  notesDe: string;
  notesEn: string;
  runtimeMode?: BrowserRuntimeMode;
  activeMeasures?: ActiveDomainMeasure[];
  stallDiagnosis?: StallDiagnosticReason;
  dynamicSectionRecovered?: boolean;
  sameSiteRefererPreserved?: boolean;
  overlayUnblocked?: boolean;
  resolvedLocksCount?: number;
  contentLoopActive?: boolean;
  lastTickAt?: number;
  reloadLimitReached?: boolean;
  safeFallbackActive?: boolean;
}

export interface ConsentAutopilotState {
  autopilotEnabled: boolean;
  gpcEnabled: boolean;
  adpcEnabled: boolean;
  thirdPartyRefererStripOnly: boolean;
  ephemeralOrigins: Record<string, EphemeralOriginEntry>;
  autoHealHistory: Record<string, AutoHealOriginEntry>;
  records: ConsentAutopilotRecord[];
  lastCycleAt: number | null;
}

export interface AppState {
  version: number;
  locale: Locale;
  theme: ThemeMode;
  onboardingCompleted: boolean;
  panicModeActive: boolean;
  lastPanicLatencyMs: number | null;
  prePanicSnapshot?: PrePanicSnapshot | null;
  deepCoverageEnabled: boolean;
  greenHosting: boolean;
  returnVisitorRatio: number;
  dataCacheRatio: number;
  selectedTabId: number;
  scheduler: SchedulerConfig;
  ledgerState: LedgerStateSnapshot;
  transactions: TransactionSnapshot[];
  activeCanaries: CanaryTrial[];
  quarantineList: QuarantineEntry[];
  tabs: BrowserTabSession[];
  findings: AuditFinding[];
  extensions: ExtensionAuditItem[];
  storageBuckets: StorageBucketInfo[];
  bookmarks: BookmarkAuditItem[];
  permissions: PermissionAuditItem[];
  abBenchmarks: AbBenchmarkResult[];
  eventLogs: SystemEventLog[];
  consentAutopilot?: ConsentAutopilotState;
}

