import type {
  AppState,
  AuditFinding,
  BookmarkAuditItem,
  BrowserTabSession,
  ExtensionAuditItem,
  LedgerStateSnapshot,
  PermissionAuditItem,
  StorageBucketInfo,
  WebGraphData,
  WebGraphEdge,
  WebGraphNode,
} from './schemas';
import { calculateSwdmV4 } from './swdm';

export interface LiveTelemetrySnapshot {
  domNodes: number;
  domDepth: number;
  resourceCount: number;
  transferBytes: number;
  loafBlockingMs: number;
  clsScore: number;
  storageUsageMb: number;
  storageQuotaMb: number;
  liveErrors: number;
  bfcacheReasons: string[];
}

function measureDomDepth(root: Element | null, maxWalk = 1500): number {
  if (!root) return 0;
  let maxDepth = 1;
  let visited = 0;
  const stack: Array<{ el: Element; depth: number }> = [{ el: root, depth: 1 }];
  while (stack.length > 0 && visited < maxWalk) {
    const current = stack.pop()!;
    visited += 1;
    if (current.depth > maxDepth) maxDepth = current.depth;
    const children = current.el.children;
    for (let i = 0; i < children.length; i++) {
      stack.push({ el: children[i], depth: current.depth + 1 });
    }
  }
  return maxDepth;
}

export async function collectLiveBrowserTelemetry(liveErrorsCount = 0): Promise<LiveTelemetrySnapshot> {
  if (typeof window === 'undefined' || typeof document === 'undefined') {
    return {
      domNodes: 420,
      domDepth: 11,
      resourceCount: 14,
      transferBytes: 380_000,
      loafBlockingMs: 18,
      clsScore: 0.01,
      storageUsageMb: 2.4,
      storageQuotaMb: 2048,
      liveErrors: liveErrorsCount,
      bfcacheReasons: [],
    };
  }

  const domNodes = document.querySelectorAll('*').length;
  const domDepth = measureDomDepth(document.body);
  const resources = performance.getEntriesByType('resource') as PerformanceResourceTiming[];
  let transferBytes = 0;
  for (const r of resources) {
    transferBytes += r.transferSize || r.encodedBodySize || 0;
  }

  const navEntries = performance.getEntriesByType('navigation') as Array<
    PerformanceNavigationTiming & { notRestoredReasons?: { reasons?: Array<{ reason: string }> } }
  >;
  const bfcacheReasons: string[] = [];
  if (navEntries[0]?.notRestoredReasons?.reasons) {
    for (const r of navEntries[0].notRestoredReasons.reasons) {
      if (r.reason) bfcacheReasons.push(r.reason);
    }
  }

  let loafBlockingMs = 0;
  try {
    const supported =
      typeof PerformanceObserver !== 'undefined' && Array.isArray(PerformanceObserver.supportedEntryTypes)
        ? PerformanceObserver.supportedEntryTypes
        : [];
    if (supported.includes('long-animation-frame')) {
      const loafEntries = performance.getEntriesByType('long-animation-frame') as Array<
        PerformanceEntry & { blockingDuration?: number }
      >;
      loafBlockingMs = loafEntries.reduce(
        (sum, t) => sum + (t.blockingDuration ?? Math.max(0, t.duration - 50)),
        0
      );
    }
  } catch {
    loafBlockingMs = 0;
  }

  let storageUsageMb = 0.4;
  let storageQuotaMb = 1024;
  if (navigator.storage && typeof navigator.storage.estimate === 'function') {
    try {
      const est = await navigator.storage.estimate();
      storageUsageMb = Number(((est.usage ?? 400_000) / (1024 * 1024)).toFixed(2));
      storageQuotaMb = Number(((est.quota ?? 1_073_741_824) / (1024 * 1024)).toFixed(0));
    } catch {
      // Fallback values already set
    }
  }

  return {
    domNodes,
    domDepth,
    resourceCount: resources.length,
    transferBytes: Math.max(transferBytes, 145_000),
    loafBlockingMs: Math.round(loafBlockingMs),
    clsScore: 0.008,
    storageUsageMb,
    storageQuotaMb,
    liveErrors: liveErrorsCount,
    bfcacheReasons,
  };
}

export function createInitialLedgerState(): LedgerStateSnapshot {
  return {
    dynamicRules: [],
    disabledExtensions: [],
    discardedTabs: [],
    closedDuplicateTabs: [],
    archivedBookmarks: [],
    cleanedStorageKeys: [],
    whitelists: ['sparkasse.de', 'accounts.google.com'],
    blacklists: [],
    domainPolicies: {
      'sparkasse.de': 'protected',
      'accounts.google.com': 'protected',
      'news-wire.example': 'monitored',
      'metrics-saas.example': 'monitored',
      'shop-checkout.example': 'protected',
    },
  };
}

export function createInitialDataset(liveTelemetry?: LiveTelemetrySnapshot): Omit<
  AppState,
  | 'version'
  | 'locale'
  | 'theme'
  | 'onboardingCompleted'
  | 'panicModeActive'
  | 'lastPanicLatencyMs'
  | 'prePanicSnapshot'
  | 'deepCoverageEnabled'
  | 'greenHosting'
  | 'returnVisitorRatio'
  | 'dataCacheRatio'
  | 'scheduler'
  | 'ledgerState'
  | 'transactions'
  | 'activeCanaries'
  | 'quarantineList'
  | 'abBenchmarks'
  | 'eventLogs'
> {
  const liveOrigin =
    typeof window !== 'undefined' && window.location.hostname
      ? window.location.hostname
      : 'localhost';

  const tabs: BrowserTabSession[] = [
    {
      tabId: 101,
      origin: 'news-wire.example',
      url: 'https://news-wire.example/wissenschaft/browser-telemetrie?utm_source=feed&fbclid=IwAR3x9',
      title: 'NewsWire — Wissenschaft & Netzpolitik',
      pinned: false,
      activeMedia: false,
      dirtyForm: false,
      discarded: false,
      duplicateOfTabId: null,
      inactiveMinutes: 4,
      memoryMb: 412,
      domNodes: 4680,
      domDepth: 28,
      loafBlockingMs: 640,
      inpMs: 310,
      clsScore: 0.19,
      transferBytes: 8_420_000,
      unusedJsRatio: 0.63,
      unusedCssRatio: 0.89,
      bfcacheBlockedReasons: ['unload-listener (legacy-analytics.js)', 'broadcastchannel-open'],
      healthScore: 44,
    },
    {
      tabId: 102,
      origin: 'metrics-saas.example',
      url: 'https://metrics-saas.example/workspace/reports',
      title: 'MetricsLab SaaS — Quarterly Workspace',
      pinned: false,
      activeMedia: false,
      dirtyForm: false,
      discarded: false,
      duplicateOfTabId: null,
      inactiveMinutes: 94,
      memoryMb: 528,
      domNodes: 3120,
      domDepth: 22,
      loafBlockingMs: 340,
      inpMs: 185,
      clsScore: 0.04,
      transferBytes: 4_850_000,
      unusedJsRatio: 0.54,
      unusedCssRatio: 0.84,
      bfcacheBlockedReasons: ['unload-listener'],
      healthScore: 61,
    },
    {
      tabId: 103,
      origin: 'news-wire.example',
      url: 'https://news-wire.example/wissenschaft/browser-telemetrie?utm_source=feed&fbclid=IwAR3x9',
      title: 'NewsWire — Wissenschaft & Netzpolitik (Duplikat)',
      pinned: false,
      activeMedia: false,
      dirtyForm: false,
      discarded: false,
      duplicateOfTabId: 101,
      inactiveMinutes: 142,
      memoryMb: 389,
      domNodes: 4680,
      domDepth: 28,
      loafBlockingMs: 120,
      inpMs: 140,
      clsScore: 0.02,
      transferBytes: 6_100_000,
      unusedJsRatio: 0.63,
      unusedCssRatio: 0.89,
      bfcacheBlockedReasons: ['unload-listener'],
      healthScore: 52,
    },
    {
      tabId: 104,
      origin: 'sparkasse.de',
      url: 'https://sparkasse.de/banking/ueberweisung',
      title: 'Online-Banking — Sicherer Zahlungsverkehr',
      pinned: true,
      activeMedia: false,
      dirtyForm: true,
      discarded: false,
      duplicateOfTabId: null,
      inactiveMinutes: 2,
      memoryMb: 145,
      domNodes: 940,
      domDepth: 14,
      loafBlockingMs: 22,
      inpMs: 38,
      clsScore: 0.0,
      transferBytes: 980_000,
      unusedJsRatio: 0.24,
      unusedCssRatio: 0.42,
      bfcacheBlockedReasons: [],
      healthScore: 96,
    },
    {
      tabId: 105,
      origin: liveOrigin,
      url: typeof window !== 'undefined' ? window.location.href : 'http://localhost:3000/',
      title: 'AETHER Lab — Aktiver Host-Tab (Live-Telemetrie)',
      pinned: false,
      activeMedia: false,
      dirtyForm: false,
      discarded: false,
      duplicateOfTabId: null,
      inactiveMinutes: 0,
      memoryMb: 92,
      domNodes: liveTelemetry?.domNodes ?? 420,
      domDepth: liveTelemetry?.domDepth ?? 11,
      loafBlockingMs: liveTelemetry?.loafBlockingMs ?? 18,
      inpMs: 24,
      clsScore: liveTelemetry?.clsScore ?? 0.008,
      transferBytes: liveTelemetry?.transferBytes ?? 380_000,
      unusedJsRatio: 0.18,
      unusedCssRatio: 0.31,
      bfcacheBlockedReasons: liveTelemetry?.bfcacheReasons ?? [],
      healthScore: 95,
      isLiveBrowserTab: true,
    },
  ];

  const findings: AuditFinding[] = [
    {
      id: 'f_nw_loaf_adbid',
      category: 'loaf',
      origin: 'news-wire.example',
      resourceUrl: 'https://cdn-bidder.adtech.example/prebid-bundle.js',
      classification: 'redundant_or_broken',
      confidence: 96,
      impactScore: 91,
      metrics: {
        transferBytes: 1_840_000,
        loafBlockingMs: 420,
        errorCount: 3,
        domNodes: 1120,
        swdmCo2Grams: calculateSwdmV4(1_840_000).co2Grams,
      },
      evidence: 'W3C LoAF scripts[].blockingDuration = 420ms; 0 First-Party-DOM-Nutzung; 68% ungenutztes JS',
      explanationPlain:
        'Dieses Drittanbieter-Werbeskript blockiert den Main-Thread für 420 ms pro Interaktion und verursacht Layout-Verschiebungen ohne erkennbaren Nutzen für den Artikeltext.',
      reversible: true,
      status: 'open',
      recommendedAction: {
        actionId: 'act_block_prebid',
        type: 'dnr_block',
        scope: 'domain',
        target: 'cdn-bidder.adtech.example',
        reversible: true,
        dryRunSummary: 'Blockiert cdn-bidder.adtech.example selektiv auf news-wire.example per DNR-Regel.',
        dnrRuleDraft: {
          id: 1001,
          priority: 1,
          action: { type: 'block' },
          condition: {
            urlFilter: '||cdn-bidder.adtech.example^',
            initiatorDomains: ['news-wire.example'],
            resourceTypes: ['script', 'xmlhttprequest'],
          },
        },
      },
    },
    {
      id: 'f_nw_mixed_duumviri',
      category: 'tracker_fp',
      origin: 'news-wire.example',
      resourceUrl: 'https://assets.news-wire.example/edge-cdn.js?utm_source=feed&fbclid=IwAR3x9',
      classification: 'mixed',
      confidence: 92,
      impactScore: 76,
      metrics: {
        transferBytes: 620_000,
        loafBlockingMs: 65,
        errorCount: 0,
        domNodes: 80,
        swdmCo2Grams: calculateSwdmV4(620_000).co2Grams,
      },
      evidence: 'Duumviri Dual-Purpose: liefert Artikel-Medien-Lazy-Loader UND sendet fbclid/utm_* + X-Client-ID Header',
      explanationPlain:
        'Misch-Ressource (Duumviri-Prinzip): Ein blindes Blockieren würde Bilder auf der Seite brechen. Die chirurgische Entschärfung entfernt nur Tracking-Parameter und unnötige Header.',
      reversible: true,
      status: 'open',
      recommendedAction: {
        actionId: 'act_duumviri_strip',
        type: 'dnr_strip_params',
        scope: 'domain',
        target: 'news-wire.example',
        reversible: true,
        dryRunSummary: 'Entfernt utm_*, fbclid, gclid und mc_cid per queryTransform ohne Medienfunktionen zu beeinträchtigen.',
        dnrRuleDraft: {
          id: 1002,
          priority: 2,
          action: {
            type: 'redirect',
            redirect: {
              transform: {
                queryTransform: {
                  removeParams: ['utm_source', 'utm_medium', 'utm_campaign', 'fbclid', 'gclid', 'mc_cid'],
                },
              },
            },
          },
          condition: {
            urlFilter: '||news-wire.example^',
            resourceTypes: ['main_frame', 'sub_frame', 'xmlhttprequest'],
          },
        },
      },
    },
    {
      id: 'f_nw_fp_canvas',
      category: 'tracker_fp',
      origin: 'news-wire.example',
      resourceUrl: 'https://fp-probe.telemetry.example/sensor.js',
      classification: 'redundant_or_broken',
      confidence: 98,
      impactScore: 88,
      metrics: {
        transferBytes: 295_000,
        loafBlockingMs: 95,
        errorCount: 1,
        domNodes: 14,
        swdmCo2Grams: calculateSwdmV4(295_000).co2Grams,
      },
      evidence: 'FP-Inspector: 4 versteckte Canvas.toDataURL()-Readbacks, AudioContext-Oscillator & 38 Font-Probes',
      explanationPlain:
        'Verstecktes Browser-Fingerprinting ohne sichtbaren UI-Bestandteil. Erzeugt einen eindeutigen Geräte-Fingerabdruck über Canvas- und Audio-APIs.',
      reversible: true,
      status: 'open',
      recommendedAction: {
        actionId: 'act_block_fp',
        type: 'dnr_block',
        scope: 'domain',
        target: 'fp-probe.telemetry.example',
        reversible: true,
        dryRunSummary: 'Blockiert fp-probe.telemetry.example auf news-wire.example und stoppt Canvas/Audio-Probing.',
        dnrRuleDraft: {
          id: 1003,
          priority: 1,
          action: { type: 'block' },
          condition: {
            urlFilter: '||fp-probe.telemetry.example^',
            initiatorDomains: ['news-wire.example'],
            resourceTypes: ['script', 'xmlhttprequest', 'ping'],
          },
        },
      },
    },
    {
      id: 'f_nw_error_loop',
      category: 'error',
      origin: 'news-wire.example',
      resourceUrl: 'https://beacon-retry.adtech.example/collect',
      classification: 'redundant_or_broken',
      confidence: 99,
      impactScore: 84,
      metrics: {
        transferBytes: 410_000,
        loafBlockingMs: 60,
        errorCount: 27,
        domNodes: 0,
        swdmCo2Grams: calculateSwdmV4(410_000).co2Grams,
      },
      evidence: '27 fehlgeschlagene HTTP-503-Retry-Requests in 4 Minuten (Exponential-Backoff defekt)',
      explanationPlain:
        'Eine defekte Telemetrie-Endlosschleife sendet ununterbrochen fehlgeschlagene Anfragen und verschwendet CPU-Zeit sowie Bandbreite.',
      reversible: true,
      status: 'open',
      recommendedAction: {
        actionId: 'act_block_error_loop',
        type: 'dnr_block',
        scope: 'domain',
        target: 'beacon-retry.adtech.example',
        reversible: true,
        dryRunSummary: 'Stoppt die 503-Endlosschleife zu beacon-retry.adtech.example sofort via DNR.',
        dnrRuleDraft: {
          id: 1004,
          priority: 1,
          action: { type: 'block' },
          condition: {
            urlFilter: '||beacon-retry.adtech.example^',
            initiatorDomains: ['news-wire.example'],
            resourceTypes: ['xmlhttprequest', 'ping'],
          },
        },
      },
    },
    {
      id: 'f_nw_core_essential',
      category: 'loaf',
      origin: 'news-wire.example',
      resourceUrl: 'https://news-wire.example/static/article-reader.mjs',
      classification: 'essential',
      confidence: 99,
      impactScore: 14,
      metrics: {
        transferBytes: 185_000,
        loafBlockingMs: 12,
        errorCount: 0,
        domNodes: 640,
        swdmCo2Grams: calculateSwdmV4(185_000).co2Grams,
      },
      evidence: 'First-Party Artikel-Renderer; kontrolliert <main>-Typografie & Inhaltsverzeichnis',
      explanationPlain:
        'Essentielles First-Party-Modul für die Darstellung des Seiteninhalts. Darf nicht blockiert werden.',
      reversible: true,
      status: 'open',
      recommendedAction: null,
    },
    {
      id: 'f_ms_zombie_timer',
      category: 'loaf',
      origin: 'metrics-saas.example',
      resourceUrl: 'https://metrics-saas.example/workers/poller-legacy.js',
      classification: 'redundant_or_broken',
      confidence: 94,
      impactScore: 79,
      metrics: {
        transferBytes: 340_000,
        loafBlockingMs: 260,
        errorCount: 4,
        domNodes: 42,
        swdmCo2Grams: calculateSwdmV4(340_000).co2Grams,
      },
      evidence: 'Zombie-Timer: setInterval(120ms) aktiv in Tab mit 94 Min. Inaktivität; 260ms Main-Thread-Last',
      explanationPlain:
        'Ein aggressiver Polling-Timer läuft in einem seit über 90 Minuten inaktiven Hintergrund-Tab weiter und weckt die CPU unnötig auf.',
      reversible: true,
      status: 'open',
      recommendedAction: {
        actionId: 'act_throttle_zombie',
        type: 'runtime_micro_repair',
        scope: 'tab',
        target: 'Tab #102 (metrics-saas.example)',
        reversible: true,
        dryRunSummary: 'Drosselt inaktive Polling-Timer auf 5000ms-Intervalle und gibt Main-Thread-Budget frei.',
      },
    },
    {
      id: 'f_ms_bfcache_unload',
      category: 'bfcache',
      origin: 'metrics-saas.example',
      resourceUrl: 'https://metrics-saas.example/static/session-unload.js',
      classification: 'conditional',
      confidence: 91,
      impactScore: 68,
      metrics: {
        transferBytes: 98_000,
        loafBlockingMs: 80,
        errorCount: 0,
        domNodes: 0,
        swdmCo2Grams: calculateSwdmV4(98_000).co2Grams,
      },
      evidence: 'notRestoredReasons: ["unload-listener"] blockiert Back/Forward-Cache vollständig',
      explanationPlain:
        'Ein veralteter unload-Event-Handler verhindert die sofortige Vor-/Zurück-Navigation aus dem Browser-Cache (bfcache).',
      reversible: true,
      status: 'open',
      recommendedAction: {
        actionId: 'act_fix_bfcache',
        type: 'runtime_micro_repair',
        scope: 'domain',
        target: 'metrics-saas.example',
        reversible: true,
        dryRunSummary: 'Neutralisiert den blockierenden unload-Listener auf metrics-saas.example und migriert auf pagehide.',
      },
    },
    {
      id: 'f_ms_sw_corrupt',
      category: 'error',
      origin: 'metrics-saas.example',
      resourceUrl: 'https://metrics-saas.example/sw-cache-v1.js',
      classification: 'redundant_or_broken',
      confidence: 95,
      impactScore: 82,
      metrics: {
        transferBytes: 512_000,
        loafBlockingMs: 45,
        errorCount: 9,
        domNodes: 0,
        swdmCo2Grams: calculateSwdmV4(512_000).co2Grams,
      },
      evidence: 'Service Worker CacheStorage-Quota-Fehler (9x TypeError: Failed to execute put on Cache)',
      explanationPlain:
        'Ein veralteter Service Worker wirft wiederholte Cache-Fehler und verzögert den Seitenaufbau. Deregistrierung stellt saubere Netzwerkpakete wieder her.',
      reversible: true,
      status: 'open',
      recommendedAction: {
        actionId: 'act_sw_unreg',
        type: 'sw_unregister',
        scope: 'domain',
        target: 'metrics-saas.example',
        reversible: true,
        dryRunSummary: 'Deregistriert den fehlerhaften Service Worker sw-cache-v1.js auf metrics-saas.example.',
      },
    },
    {
      id: 'f_tab_duplicate_103',
      category: 'tab_bloat',
      origin: 'news-wire.example',
      resourceUrl: 'Tab #103 (Duplikat von #101)',
      classification: 'conditional',
      confidence: 99,
      impactScore: 74,
      metrics: {
        transferBytes: 6_100_000,
        loafBlockingMs: 120,
        errorCount: 0,
        domNodes: 4680,
        swdmCo2Grams: calculateSwdmV4(6_100_000).co2Grams,
      },
      evidence: 'Identische kanonische URL zu Tab #101; 389 MB RAM belegt; 142 Min. inaktiv',
      explanationPlain:
        'Dieser geöffnete Tab ist ein exaktes Duplikat von Tab #101 und belegt 389 MB Arbeitsspeicher.',
      reversible: true,
      status: 'open',
      recommendedAction: {
        actionId: 'act_tab_dedupe_103',
        type: 'tab_dedupe',
        scope: 'tab',
        target: 'Tab #103',
        reversible: true,
        dryRunSummary: 'Schließt Duplikat-Tab #103 (URL im Rollback-Ledger gesichert) und gibt ~389 MB RAM frei.',
      },
    },
    {
      id: 'f_storage_3p_cookies',
      category: 'storage_cookie',
      origin: 'news-wire.example',
      resourceUrl: 'Third-Party Cookie Jar (42 Tracking-Cookies)',
      classification: 'redundant_or_broken',
      confidence: 95,
      impactScore: 71,
      metrics: {
        transferBytes: 128_000,
        loafBlockingMs: 15,
        errorCount: 0,
        domNodes: 0,
        swdmCo2Grams: calculateSwdmV4(128_000).co2Grams,
      },
      evidence: '42 Third-Party-Cookies von Ad-Exchanges (keine Auth-/Session-Relevanz, > 45 Tage alt)',
      explanationPlain:
        'Verwaiste Drittanbieter-Cookies erhöhen den HTTP-Header-Overhead bei jeder Anfrage und ermöglichen seitenübergreifendes Tracking.',
      reversible: false,
      status: 'open',
      recommendedAction: {
        actionId: 'act_cookie_clean_nw',
        type: 'cookie_clean',
        scope: 'domain',
        target: 'news-wire.example (42 3P Cookies)',
        reversible: false,
        dryRunSummary: 'Löscht dauerhaft 42 Drittanbieter-Tracking-Cookies. First-Party- und Banking-Cookies bleiben geschützt.',
      },
    },
    {
      id: 'f_ext_conflict',
      category: 'extension',
      origin: 'browser://extensions',
      resourceUrl: 'CouponFinder Legacy Helper (ext_coupon_legacy)',
      classification: 'conditional',
      confidence: 88,
      impactScore: 69,
      metrics: {
        transferBytes: 940_000,
        loafBlockingMs: 185,
        errorCount: 2,
        domNodes: 0,
        swdmCo2Grams: calculateSwdmV4(940_000).co2Grams,
      },
      evidence: 'Content-Script injiziert auf allen URLs (<all_urls>), überlappt mit Ad-Blocker; seit 64 Tagen ungenutzt',
      explanationPlain:
        'Diese selten genutzte Erweiterung injiziert auf jeder Webseite Skripte, verursacht 185 ms Overhead und steht im Konflikt mit aktiven Inhaltsfiltern.',
      reversible: true,
      status: 'open',
      recommendedAction: {
        actionId: 'act_ext_disable_coupon',
        type: 'ext_disable',
        scope: 'global',
        target: 'ext_coupon_legacy',
        reversible: true,
        dryRunSummary: 'Deaktiviert "CouponFinder Legacy Helper" kontrolliert via chrome.management.setEnabled(false).',
      },
    },
    {
      id: 'f_bookmark_dead',
      category: 'bookmark',
      origin: 'browser://bookmarks',
      resourceUrl: 'https://old-tech-archive.invalid/docs-v1',
      classification: 'conditional',
      confidence: 97,
      impactScore: 32,
      metrics: {
        transferBytes: 0,
        loafBlockingMs: 0,
        errorCount: 1,
        domNodes: 0,
        swdmCo2Grams: 0,
      },
      evidence: 'DNS-Auflösung fehlgeschlagen (NXDOMAIN) + 2 doppelte Lesezeichen im Ordner "Recherche"',
      explanationPlain:
        'Tote und doppelte Lesezeichen können verlustfrei in den Backup-Ordner "AETHER_Archiv" verschoben werden.',
      reversible: true,
      status: 'open',
      recommendedAction: {
        actionId: 'act_bm_archive',
        type: 'bookmark_archive',
        scope: 'global',
        target: 'bm_dead_1',
        reversible: true,
        dryRunSummary: 'Verschiebt tote/doppelte Lesezeichen sicher in den Archiv-Ordner "AETHER_Archiv".',
      },
    },
    {
      id: 'f_bank_essential',
      category: 'storage_cookie',
      origin: 'sparkasse.de',
      resourceUrl: 'https://sparkasse.de/session-auth',
      classification: 'essential',
      confidence: 100,
      impactScore: 0,
      metrics: {
        transferBytes: 42_000,
        loafBlockingMs: 4,
        errorCount: 0,
        domNodes: 120,
        swdmCo2Grams: calculateSwdmV4(42_000).co2Grams,
      },
      evidence: 'Safe-Domain-Schutzschicht aktiv: Banking/Auth + angepinnter Tab + Dirty-Formular erkannt',
      explanationPlain:
        'Kritische Banking-Session mit ungesicherten Formularfeldern. Vollständig durch die AETHER-Safe-Domain-Schutzschicht vor Eingriffen geschützt.',
      reversible: true,
      status: 'open',
      recommendedAction: null,
    },
  ];

  const extensions: ExtensionAuditItem[] = [
    {
      id: 'ext_ublock_core',
      name: 'uBlock Origin Lite (Filter)',
      enabled: true,
      permissions: ['declarativeNetRequest', 'storage'],
      conflictGroup: 'content-filter',
      overheadMs: 8,
      lastActiveDaysAgo: 0,
      recommendation: 'essential',
    },
    {
      id: 'ext_coupon_legacy',
      name: 'CouponFinder Legacy Helper',
      enabled: true,
      permissions: ['<all_urls>', 'cookies', 'tabs', 'webRequest'],
      conflictGroup: 'content-filter',
      overheadMs: 185,
      lastActiveDaysAgo: 64,
      recommendation: 'conditional',
    },
    {
      id: 'ext_pdf_viewer_old',
      name: 'Classic PDF Annotator 2021',
      enabled: false,
      permissions: ['<all_urls>', 'downloads'],
      conflictGroup: null,
      overheadMs: 0,
      lastActiveDaysAgo: 190,
      recommendation: 'redundant_or_broken',
    },
    {
      id: 'ext_pass_vault',
      name: 'Bitwarden Password Manager',
      enabled: true,
      permissions: ['storage', 'clipboardWrite', 'contextMenus'],
      conflictGroup: null,
      overheadMs: 14,
      lastActiveDaysAgo: 0,
      recommendation: 'essential',
    },
  ];

  const storageBuckets: StorageBucketInfo[] = [
    {
      id: 'st_nw_3p',
      origin: 'news-wire.example',
      kind: 'cookie_3p',
      itemCount: 42,
      sizeBytes: 128_000,
      staleDays: 47,
      authCritical: false,
      classification: 'redundant_or_broken',
    },
    {
      id: 'st_ms_idb',
      origin: 'metrics-saas.example',
      kind: 'indexedDB',
      itemCount: 1840,
      sizeBytes: 48_500_000,
      staleDays: 31,
      authCritical: false,
      classification: 'conditional',
    },
    {
      id: 'st_ms_sw',
      origin: 'metrics-saas.example',
      kind: 'serviceWorker',
      itemCount: 1,
      sizeBytes: 512_000,
      staleDays: 92,
      authCritical: false,
      classification: 'redundant_or_broken',
    },
    {
      id: 'st_bank_1p',
      origin: 'sparkasse.de',
      kind: 'cookie_1p',
      itemCount: 4,
      sizeBytes: 6_400,
      staleDays: 0,
      authCritical: true,
      classification: 'essential',
    },
  ];

  const bookmarks: BookmarkAuditItem[] = [
    {
      id: 'bm_dead_1',
      title: 'Legacy API Spec v1 (Archiviert 2022)',
      url: 'https://old-tech-archive.invalid/docs-v1',
      folder: 'Recherche',
      issue: 'dns_error',
      archived: false,
    },
    {
      id: 'bm_dup_2',
      title: 'W3C Long Animation Frames Spec',
      url: 'https://w3c.github.io/long-animation-frames/',
      folder: 'Performance',
      issue: 'duplicate',
      archived: false,
    },
    {
      id: 'bm_ok_3',
      title: 'Sustainable Web Design Model v4',
      url: 'https://sustainablewebdesign.org/estimating-digital-emissions/',
      folder: 'Research',
      issue: 'healthy',
      archived: false,
    },
  ];

  const permissions: PermissionAuditItem[] = [
    {
      origin: 'news-wire.example',
      permissions: ['notifications', 'geolocation'],
      notificationVolumePerWeek: 34,
      riskLevel: 'high',
    },
    {
      origin: 'metrics-saas.example',
      permissions: ['clipboard-read'],
      notificationVolumePerWeek: 0,
      riskLevel: 'medium',
    },
    {
      origin: 'sparkasse.de',
      permissions: [],
      notificationVolumePerWeek: 0,
      riskLevel: 'low',
    },
  ];

  return {
    selectedTabId: 101,
    tabs,
    findings,
    extensions,
    storageBuckets,
    bookmarks,
    permissions,
  };
}

export function buildWebGraphForOrigin(
  origin: string,
  findings: AuditFinding[],
  tabs: BrowserTabSession[]
): WebGraphData {
  const originTab = tabs.find((t) => t.origin === origin);
  const originFindings = findings.filter((f) => f.origin === origin);

  const nodes: WebGraphNode[] = [
    {
      id: `root:${origin}`,
      label: origin,
      kind: 'origin',
      classification: 'essential',
      loafMs: originTab?.loafBlockingMs ?? 0,
      transferKb: Math.round((originTab?.transferBytes ?? 0) / 1024),
    },
  ];

  const edges: WebGraphEdge[] = [];

  for (const f of originFindings) {
    let kind: WebGraphNode['kind'] = 'script';
    let relation: WebGraphEdge['relation'] = 'loads';
    if (f.category === 'tracker_fp') {
      kind = f.resourceUrl.includes('fp-') ? 'fingerprint' : 'tracker';
      relation = kind === 'fingerprint' ? 'probes_fp' : 'exfiltrates';
    } else if (f.category === 'storage_cookie') {
      kind = 'storage';
      relation = 'writes_storage';
    } else if (f.category === 'tab_bloat') {
      kind = 'iframe';
      relation = 'injects';
    }

    let shortLabel = f.resourceUrl;
    try {
      const u = new URL(f.resourceUrl);
      shortLabel = u.hostname + (u.pathname !== '/' ? u.pathname : '');
    } catch {
      shortLabel = f.resourceUrl;
    }

    const nodeId = `node:${f.id}`;
    nodes.push({
      id: nodeId,
      label: shortLabel,
      kind,
      classification: f.classification,
      loafMs: f.metrics.loafBlockingMs,
      transferKb: Math.round(f.metrics.transferBytes / 1024),
      findingId: f.id,
    });
    edges.push({
      source: `root:${origin}`,
      target: nodeId,
      relation,
    });
  }

  // Add synthetic DOM & Storage leaf nodes if few findings exist for clean topology
  if (nodes.length < 3) {
    nodes.push({
      id: `node:dom_${origin}`,
      label: `DOM (${originTab?.domNodes ?? 420} Knoten)`,
      kind: 'iframe',
      classification: 'essential',
      loafMs: 6,
      transferKb: 48,
    });
    edges.push({
      source: `root:${origin}`,
      target: `node:dom_${origin}`,
      relation: 'loads',
    });
  }

  return { origin, nodes, edges };
}
