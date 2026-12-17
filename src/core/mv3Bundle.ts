import {
  type ExtensionTargetBrowser,
  FIREFOX_GECKO_EXTENSION_ID,
  generateBrowserCompatRuntimeJs,
} from './browserCompat';
import type { DnrRuleDraft, DnrRuleRecord } from './schemas';

export interface Mv3FileEntry {
  path: string;
  description: string;
  content: string | Uint8Array;
}

export interface ExportedDnrRule {
  id: number;
  priority: number;
  action: DnrRuleDraft['action'];
  condition: {
    urlFilter?: string;
    domainType?: 'firstParty' | 'thirdParty';
    initiatorDomains?: string[];
    requestDomains?: string[];
    resourceTypes?: string[];
    excludedInitiatorDomains: string[];
    excludedRequestDomains: string[];
  };
}

export function sanitizeDnrUrlFilter(raw: string | undefined): string | undefined {
  if (!raw) return undefined;
  const trimmed = raw.trim();
  if (!trimmed || trimmed === '*' || trimmed === '||*') {
    return undefined;
  }
  return trimmed;
}

export function normalizeDnrRuleForExport(
  rule: {
    id: number;
    priority: number;
    action: DnrRuleDraft['action'];
    condition: DnrRuleDraft['condition'];
  },
  safeDomains: string[]
): ExportedDnrRule {
  const uniqueSafe = Array.from(new Set(safeDomains.filter(Boolean)));
  const cleanedFilter = sanitizeDnrUrlFilter(rule.condition.urlFilter);
  const rawTypes = rule.condition.resourceTypes ?? ['script', 'xmlhttprequest'];
  const requiresMainFrame =
    rule.action.type === 'redirect' ||
    (rule.action.type === 'modifyHeaders' && rule.condition.domainType !== 'thirdParty');
  const resourceTypes = requiresMainFrame
    ? Array.from(new Set(['main_frame', ...rawTypes]))
    : Array.from(new Set(rawTypes));

  const condition: ExportedDnrRule['condition'] = {
    resourceTypes,
    excludedInitiatorDomains: uniqueSafe,
    excludedRequestDomains: uniqueSafe,
  };

  if (cleanedFilter) {
    condition.urlFilter = cleanedFilter;
  } else if (rule.action.type === 'redirect') {
    condition.urlFilter = '|http';
  }

  if (rule.condition.domainType) {
    condition.domainType = rule.condition.domainType;
  }

  if (rule.condition.initiatorDomains && rule.condition.initiatorDomains.length > 0) {
    condition.initiatorDomains = rule.condition.initiatorDomains;
  }

  if (rule.condition.requestDomains && rule.condition.requestDomains.length > 0) {
    condition.requestDomains = rule.condition.requestDomains;
  }

  return {
    id: rule.id,
    priority: rule.priority,
    action: rule.action,
    condition,
  };
}

/**
 * Generates standardized Art. 21(5) GDPR privacy signal DNR rules (`Sec-GPC: 1`, optional `ADPC`)
 * plus proactive Anti-Breakage Referer hygiene: NEVER strips Referer on `firstParty` requests;
 * strips `Referer` exclusively on `domainType: "thirdParty"`.
 */
export function buildPrivacySignalDnrRules(
  safeDomains: string[],
  options?: { adpcEnabled?: boolean }
): ExportedDnrRule[] {
  const rules: ExportedDnrRule[] = [
    normalizeDnrRuleForExport(
      {
        id: 9001,
        priority: 10,
        action: {
          type: 'modifyHeaders',
          requestHeaders: [{ header: 'Sec-GPC', operation: 'set', value: '1' }],
        },
        condition: {
          urlFilter: '|http',
          resourceTypes: ['main_frame', 'sub_frame', 'script', 'xmlhttprequest'],
        },
      },
      safeDomains
    ),
    normalizeDnrRuleForExport(
      {
        id: 9002,
        priority: 11,
        action: {
          type: 'modifyHeaders',
          requestHeaders: [{ header: 'Referer', operation: 'remove' }],
        },
        condition: {
          urlFilter: '|http',
          domainType: 'thirdParty',
          resourceTypes: ['sub_frame', 'script', 'xmlhttprequest', 'image', 'ping'],
        },
      },
      safeDomains
    ),
  ];

  if (options?.adpcEnabled) {
    rules.push(
      normalizeDnrRuleForExport(
        {
          id: 9003,
          priority: 10,
          action: {
            type: 'modifyHeaders',
            requestHeaders: [
              { header: 'ADPC', operation: 'set', value: 'withdraw=*, object=*' },
            ],
          },
          condition: {
            urlFilter: '|http',
            resourceTypes: ['main_frame', 'sub_frame', 'xmlhttprequest'],
          },
        },
        safeDomains
      )
    );
  }

  return rules;
}

function crc32(bytes: Uint8Array): number {
  let crc = 0xffffffff;
  for (let i = 0; i < bytes.length; i++) {
    crc ^= bytes[i];
    for (let j = 0; j < 8; j++) {
      const mask = -(crc & 1);
      crc = (crc >>> 1) ^ (0xedb88320 & mask);
    }
  }
  return (crc ^ 0xffffffff) >>> 0;
}

function adler32(bytes: Uint8Array): number {
  let a = 1;
  let b = 0;
  for (let i = 0; i < bytes.length; i++) {
    a = (a + bytes[i]) % 65521;
    b = (b + a) % 65521;
  }
  return ((b << 16) | a) >>> 0;
}

function pngChunk(type: string, data: Uint8Array): Uint8Array {
  const typeBytes = new TextEncoder().encode(type);
  const out = new Uint8Array(12 + data.length);
  const dv = new DataView(out.buffer);
  dv.setUint32(0, data.length, false);
  out.set(typeBytes, 4);
  out.set(data, 8);
  const crcInput = new Uint8Array(4 + data.length);
  crcInput.set(typeBytes, 0);
  crcInput.set(data, 4);
  dv.setUint32(8 + data.length, crc32(crcInput), false);
  return out;
}

export function generateAetherPngBytes(size: number): Uint8Array {
  const raw = new Uint8Array(size * (1 + size * 4));
  const half = (size - 1) / 2;
  const outerR = size * 0.38;
  const innerR = size * 0.16;
  let offset = 0;

  for (let y = 0; y < size; y++) {
    raw[offset++] = 0;
    for (let x = 0; x < size; x++) {
      const dx = x - half;
      const dy = y - half;
      const dist = Math.hypot(dx, dy);
      let r = 7;
      let g = 9;
      let b = 14;
      const a = 255;

      if (Math.abs(dist - outerR) <= Math.max(1.2, size * 0.06)) {
        r = 6;
        g = 182;
        b = 212;
      } else if (dist <= innerR) {
        r = 16;
        g = 185;
        b = 129;
      }
      raw[offset++] = r;
      raw[offset++] = g;
      raw[offset++] = b;
      raw[offset++] = a;
    }
  }

  const blocks: Uint8Array[] = [];
  blocks.push(new Uint8Array([0x78, 0x01]));
  const maxBlock = 65535;
  for (let i = 0; i < raw.length; i += maxBlock) {
    const slice = raw.subarray(i, Math.min(raw.length, i + maxBlock));
    const isFinal = i + maxBlock >= raw.length ? 1 : 0;
    const hdr = new Uint8Array(5);
    const hdv = new DataView(hdr.buffer);
    hdr[0] = isFinal;
    hdv.setUint16(1, slice.length, true);
    hdv.setUint16(3, (~slice.length) & 0xffff, true);
    blocks.push(hdr, slice);
  }
  const adler = new Uint8Array(4);
  new DataView(adler.buffer).setUint32(0, adler32(raw), false);
  blocks.push(adler);

  const zlen = blocks.reduce((s, x) => s + x.length, 0);
  const compressed = new Uint8Array(zlen);
  let cur = 0;
  for (const part of blocks) {
    compressed.set(part, cur);
    cur += part.length;
  }

  const ihdrData = new Uint8Array(13);
  const idv = new DataView(ihdrData.buffer);
  idv.setUint32(0, size, false);
  idv.setUint32(4, size, false);
  ihdrData[8] = 8;
  ihdrData[9] = 6;
  ihdrData[10] = 0;
  ihdrData[11] = 0;
  ihdrData[12] = 0;

  const sig = new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
  const ihdr = pngChunk('IHDR', ihdrData);
  const idat = pngChunk('IDAT', compressed);
  const iend = pngChunk('IEND', new Uint8Array(0));

  const png = new Uint8Array(sig.length + ihdr.length + idat.length + iend.length);
  let p = 0;
  for (const part of [sig, ihdr, idat, iend]) {
    png.set(part, p);
    p += part.length;
  }
  return png;
}

export function generateMv3ExtensionFiles(options?: {
  whitelists?: string[];
  dynamicRules?: DnrRuleRecord[];
  locale?: 'de' | 'en';
  adpcEnabled?: boolean;
  targetBrowser?: ExtensionTargetBrowser;
}): Array<Mv3FileEntry & { content: string }> {
  const safeDomains = options?.whitelists ?? ['sparkasse.de', 'accounts.google.com'];
  const dynamicRules = options?.dynamicRules ?? [];
  const isDe = (options?.locale ?? 'de') === 'de';
  const adpcEnabled = Boolean(options?.adpcEnabled);
  const targetBrowser: ExtensionTargetBrowser = options?.targetBrowser ?? 'chromium';

  const chromiumManifestJson = {
    manifest_version: 3,
    name: '__MSG_extName__',
    description: '__MSG_extDescription__',
    version: '1.2.0',
    default_locale: 'de',
    icons: {
      16: 'icons/icon16.png',
      48: 'icons/icon48.png',
      128: 'icons/icon128.png',
    },
    permissions: [
      'storage',
      'sidePanel',
      'declarativeNetRequest',
      'declarativeNetRequestFeedback',
      'tabs',
      'alarms',
      'browsingData',
      'cookies',
      'management',
      'scripting',
      'webNavigation',
      'notifications',
    ],
    optional_permissions: ['debugger', 'bookmarks'],
    host_permissions: ['<all_urls>'],
    background: {
      service_worker: 'background/service-worker.js',
      type: 'module',
    },
    declarative_net_request: {
      rule_resources: [
        {
          id: 'aether_ruleset_active',
          enabled: true,
          path: 'rules/aether_dnr_rules.json',
        },
        {
          id: 'aether_privacy_signals',
          enabled: true,
          path: 'rules/aether_privacy_signals.json',
        },
      ],
    },
    side_panel: {
      default_path: 'ui/sidepanel.html',
    },
    action: {
      default_title: 'AETHER Side Panel',
      default_popup: 'ui/popup.html',
      default_icon: {
        16: 'icons/icon16.png',
        48: 'icons/icon48.png',
      },
    },
    commands: {
      'toggle-sidepanel': {
        suggested_key: {
          default: 'Alt+Shift+S',
        },
        description: '__MSG_sidePanelCommandDesc__',
      },
      'panic-circuit-breaker': {
        suggested_key: {
          default: 'Alt+Shift+R',
        },
        description: '__MSG_panicCommandDesc__',
      },
    },
    content_scripts: [
      {
        matches: ['<all_urls>'],
        js: ['content_scripts/privacy_signals_main.js'],
        run_at: 'document_start',
        all_frames: true,
        match_origin_as_fallback: true,
        world: 'MAIN',
      },
      {
        matches: ['<all_urls>'],
        js: ['shared/browser-compat.js', 'content_scripts/consent_autopilot.js'],
        run_at: 'document_end',
        all_frames: true,
        match_origin_as_fallback: true,
      },
      {
        matches: ['<all_urls>'],
        js: ['shared/browser-compat.js', 'content/telemetry-agent.js'],
        run_at: 'document_idle',
      },
    ],
  };

  const firefoxManifestJson = {
    manifest_version: 3,
    name: '__MSG_extName__',
    description: '__MSG_extDescription__',
    version: '1.2.0',
    default_locale: 'de',
    browser_specific_settings: {
      gecko: {
        id: FIREFOX_GECKO_EXTENSION_ID,
        strict_min_version: '115.0',
      },
    },
    icons: {
      16: 'icons/icon16.png',
      48: 'icons/icon48.png',
      128: 'icons/icon128.png',
    },
    permissions: [
      'storage',
      'declarativeNetRequest',
      'declarativeNetRequestFeedback',
      'webRequest',
      'webRequestBlocking',
      'tabs',
      'alarms',
      'browsingData',
      'cookies',
      'scripting',
      'webNavigation',
      'notifications',
    ],
    optional_permissions: ['bookmarks'],
    host_permissions: ['<all_urls>'],
    background: {
      scripts: ['shared/browser-compat.js', 'background/service-worker.js'],
      type: 'module',
    },
    declarative_net_request: {
      rule_resources: [
        {
          id: 'aether_ruleset_active',
          enabled: true,
          path: 'rules/aether_dnr_rules.json',
        },
        {
          id: 'aether_privacy_signals',
          enabled: true,
          path: 'rules/aether_privacy_signals.json',
        },
      ],
    },
    sidebar_action: {
      default_panel: 'ui/sidepanel.html',
      default_title: 'AETHER Side Panel',
      default_icon: {
        16: 'icons/icon16.png',
        48: 'icons/icon48.png',
      },
      open_at_install: false,
    },
    action: {
      default_title: 'AETHER Side Panel',
      default_popup: 'ui/popup.html',
      default_icon: {
        16: 'icons/icon16.png',
        48: 'icons/icon48.png',
      },
    },
    commands: {
      _execute_sidebar_action: {
        suggested_key: {
          default: 'Alt+Shift+S',
        },
        description: '__MSG_sidePanelCommandDesc__',
      },
      'panic-circuit-breaker': {
        suggested_key: {
          default: 'Alt+Shift+R',
        },
        description: '__MSG_panicCommandDesc__',
      },
    },
    content_scripts: [
      {
        matches: ['<all_urls>'],
        js: ['content_scripts/privacy_signals_main.js'],
        run_at: 'document_start',
        all_frames: true,
      },
      {
        matches: ['<all_urls>'],
        js: ['shared/browser-compat.js', 'content_scripts/consent_autopilot.js'],
        run_at: 'document_end',
        all_frames: true,
      },
      {
        matches: ['<all_urls>'],
        js: ['shared/browser-compat.js', 'content/telemetry-agent.js'],
        run_at: 'document_idle',
      },
    ],
  };

  const manifestJson = targetBrowser === 'firefox' ? firefoxManifestJson : chromiumManifestJson;
  const browserCompatJs = generateBrowserCompatRuntimeJs();

  const deMessages = {
    extName: { message: 'AETHER — Scientific Browser Hygiene & GDPR Autopilot' },
    extDescription: {
      message:
        'Wissenschaftlicher DSGVO-/TDDDG-Consent-Autopilot (MAPE-K), GPC/ADPC, Anti-Breakage-Heilung, Ephemeral Tab-Isolation & SHA-256-Ledger.',
    },
    sidePanelCommandDesc: {
      message: 'AETHER Side Panel / Sidebar Cockpit öffnen oder schließen',
    },
    panicCommandDesc: {
      message: 'Emergency Panic Circuit Breaker: Alle Regeln pausieren & letzte sichere Version laden',
    },
  };

  const enMessages = {
    extName: { message: 'AETHER — Scientific Browser Hygiene & GDPR Autopilot' },
    extDescription: {
      message:
        'Scientific GDPR/TDDDG Consent Autopilot (MAPE-K), GPC/ADPC, anti-breakage auto-heal, ephemeral tab isolation & SHA-256 ledger.',
    },
    sidePanelCommandDesc: {
      message: 'Toggle AETHER Side Panel / Sidebar Cockpit',
    },
    panicCommandDesc: {
      message: 'Emergency Panic Circuit Breaker: Pause rules & restore known-good snapshot',
    },
  };

  const privacySignalsMainJs = `// AETHER MV3 MAIN-World Legal Privacy Signal (GDPR Art. 21(5) — Global Privacy Control)
(() => {
  try {
    if (typeof Navigator !== 'undefined' && !('globalPrivacyControl' in Navigator.prototype)) {
      Object.defineProperty(Navigator.prototype, 'globalPrivacyControl', {
        get: () => true,
        configurable: true,
        enumerable: true,
      });
    } else if (typeof navigator !== 'undefined' && navigator.globalPrivacyControl !== true) {
      Object.defineProperty(navigator, 'globalPrivacyControl', {
        get: () => true,
        configurable: true,
      });
    }
  } catch {
    // Non-fatal in locked environments
  }
})();
`;

  const consentAutopilotContentJs = `// AETHER Cross-Browser Content Consent Autopilot (MAPE-K Monitor/Analyze/Execute — strict CSP, 0 eval)
(() => {
  const host = (location.hostname || '').toLowerCase();
  if (!host || location.protocol.startsWith('chrome') || location.protocol.startsWith('moz-extension') || location.protocol.startsWith('about')) return;

  const compat = globalThis.AetherBrowser;
  const extApi = compat?.api || globalThis.browser || globalThis.chrome || null;
  const runtimeMode = compat ? compat.detectRuntimeMode() : 'chromium-mv3';

  if (typeof globalThis.__aetherRunAutopilotPass === 'function') {
    try { void globalThis.__aetherRunAutopilotPass('reinject'); } catch {}
    return;
  }

  const REJECT_RX = /\\b(alle\\s*ablehnen|ablehnen|nur\\s*(?:notwendige|essenzielle|essentielle|technisch\\s*notwendige)|ohne\\s*einwilligung|reject\\s*all|decline\\s*all|essential\\s*only|necessary\\s*only|speichern\\s*ohne\\s*auswahl)\\b/i;
  const FORBIDDEN_RX = /\\b(alle\\s*akzeptieren|akzeptieren|zustimmen|alle\\s*zulassen|einverstanden|accept\\s*all|agree|allow\\s*all|abo|pur-?abo|kaufen|subscribe|buy)\\b/i;
  const SETTINGS_RX = /\\b(einstellungen|präferenzen|mehr\\s*optionen|settings|preferences|manage)\\b/i;
  const PAYWALL_RX = /\\b(pur-?abo|paywall|bezahlschranke|plus-?artikel|abo\\s*abschlie|mit\\s*werbung\\s*und\\s*tracking)\\b/i;
  const LOCK_CLASSES = [
    'sp-message-open',
    'didomi-popup-open',
    'onetrust-overflow-hidden',
    'uc-overflow-hidden',
    'modal-open',
    'no-scroll',
    'overflow-hidden',
    'noscroll',
  ];
  const KNOWN_BACKDROP_SELECTORS = [
    '.sp_veil',
    '.onetrust-pc-dark-filter',
    '.didomi-popup-backdrop',
    '#uc-overlay',
    '.qc-cmp2-backdrop',
  ];

  let mountedAt = Date.now();
  let totalResolvedLocks = 0;
  let lastDiagnosis = null;
  let preConsentThirdPartyCount = 0;

  try {
    const entries = performance.getEntriesByType('resource') || [];
    for (const entry of entries) {
      try {
        const u = new URL(entry.name);
        if (u.hostname && !(compat ? compat.isSameSiteHost(u.hostname, host) : u.hostname === host || u.hostname.endsWith('.' + host))) {
          preConsentThirdPartyCount += 1;
        }
      } catch {}
    }
  } catch {}

  function collectRoots(maxDepth = 5) {
    const roots = [document];
    const seen = new Set([document]);
    const queue = [{ node: document.documentElement || document, depth: 0 }];
    let visited = 0;
    while (queue.length > 0 && visited < 2500) {
      const current = queue.shift();
      if (!current || !current.node) continue;
      if (current.node.shadowRoot && !seen.has(current.node.shadowRoot)) {
        seen.add(current.node.shadowRoot);
        roots.push(current.node.shadowRoot);
        if (current.depth < maxDepth) {
          queue.push({ node: current.node.shadowRoot, depth: current.depth + 1 });
        }
      }
      if (current.depth < maxDepth && current.node.querySelectorAll) {
        const children = current.node.querySelectorAll('*');
        for (let i = 0; i < children.length && visited < 2500; i += 1) {
          visited += 1;
          const child = children[i];
          if (child.shadowRoot && !seen.has(child.shadowRoot)) {
            seen.add(child.shadowRoot);
            roots.push(child.shadowRoot);
            queue.push({ node: child.shadowRoot, depth: current.depth + 1 });
          }
        }
      }
    }
    return roots;
  }

  function queryAllDeep(selector, roots) {
    const out = [];
    for (const r of roots) {
      try {
        out.push(...Array.from(r.querySelectorAll(selector)));
      } catch {}
    }
    return out;
  }

  function detectCmp(roots) {
    if (queryAllDeep('iframe[src*="sourcepoint"], iframe[src*="contentpass"], iframe[src*="privacy-mgmt"], [id^="sp_message_container"], .sp_veil', roots).length > 0) {
      return 'SOURCEPOINT_CONTENTPASS';
    }
    if (queryAllDeep('#usercentrics-root, #usercentrics-cmp-ui, #uc-overlay', roots).length > 0) return 'USERCENTRICS';
    if (queryAllDeep('#onetrust-banner-sdk, .onetrust-pc-dark-filter', roots).length > 0) return 'ONETRUST';
    if (queryAllDeep('#CybotCookiebotDialog', roots).length > 0) return 'COOKIEBOT';
    if (queryAllDeep('#didomi-host, .didomi-popup-backdrop', roots).length > 0) return 'DIDOMI';
    if (queryAllDeep('#BorlabsCookieBox', roots).length > 0) return 'BORLABS';
    if (queryAllDeep('.cmplz-cookiebanner', roots).length > 0) return 'COMPLIANZ';
    if (queryAllDeep('#rcb-consent', roots).length > 0) return 'REAL_COOKIE_BANNER';
    if (queryAllDeep('.qc-cmp2-container, .qc-cmp2-backdrop', roots).length > 0) return 'QUANTCAST';
    if (queryAllDeep('#truste-consent-track', roots).length > 0) return 'TRUSTARC';
    if (queryAllDeep('#klaro', roots).length > 0) return 'KLARO';
    if (typeof window.__tcfapi === 'function') return 'IAB_TCF_V22';
    return 'NONE';
  }

  function computeCfi(params) {
    const raw =
      100 -
      15 * Math.max(0, params.deltaK) -
      25 * (params.noFirstLayerReject ? 1 : 0) -
      20 * Math.min(2, params.nPre) -
      10 * (params.visualNudging ? 1 : 0) -
      15 * (params.payOrOkay ? 1 : 0);
    return Math.max(0, Math.min(100, Math.round(raw)));
  }

  function isPrimaryContentElement(el) {
    if (!el || el === document.documentElement || el === document.body) return true;
    const tag = (el.tagName || '').toLowerCase();
    if (tag === 'main' || tag === 'article' || tag === 'header' || tag === 'nav') return true;
    if (el.id === 'content' || el.id === '__next' || el.id === 'app' || el.id === 'root' || el.id === 'aether-ephemeral-badge') return true;
    if (el.getAttribute && (el.getAttribute('role') === 'main' || el.hasAttribute('data-rubric'))) return true;
    if (el.querySelector && el.querySelector('main, article, #content, [role="main"]')) return true;
    return false;
  }

  function isPaywallGate(el) {
    if (!el) return false;
    const sig = ((el.id || '') + ' ' + (typeof el.className === 'string' ? el.className : '') + ' ' + ((el.innerText || '').slice(0, 300))).toLowerCase();
    if (!PAYWALL_RX.test(sig)) return false;
    return Boolean(el.querySelector('a, button, form') && (el.innerText || '').trim().length >= 35);
  }

  // SCROLL_UNLOCK: enforces !important inline overrides on html, body, and locked top-level wrappers without dropping content.
  function repairScopedCmpAndScrollLock(roots) {
    let locksFixed = 0;
    try {
      const rootTargets = [document.documentElement, document.body].filter(Boolean);
      const wrappers = queryAllDeep('#__next, #app, #root, main, #content, [role="main"], [data-rubric], .article-feed, body > div', roots);

      for (const el of rootTargets) {
        if (el.classList) {
          for (const cls of LOCK_CLASSES) {
            if (el.classList.contains(cls)) {
              el.classList.remove(cls);
              locksFixed += 1;
            }
          }
        }
        const cs = getComputedStyle(el);
        if (cs.overflow === 'hidden' || cs.overflow === 'clip' || cs.overflowY === 'hidden' || cs.overflowY === 'clip') {
          el.style.setProperty('overflow', 'auto', 'important');
          el.style.setProperty('overflow-y', 'auto', 'important');
          locksFixed += 1;
        }
        if (cs.position === 'fixed') {
          el.style.setProperty('position', 'static', 'important');
          locksFixed += 1;
        }
        if (cs.touchAction === 'none') {
          el.style.setProperty('touch-action', 'auto', 'important');
          locksFixed += 1;
        }
        if (cs.pointerEvents === 'none') {
          el.style.setProperty('pointer-events', 'auto', 'important');
          locksFixed += 1;
        }
      }

      for (const el of wrappers) {
        if (!el || el === document.body || el === document.documentElement) continue;
        const cs = getComputedStyle(el);
        const isRootWrapper = el.matches('#__next, #app, #root, main, #content, [role="main"], [data-rubric], .article-feed');
        const hasLockClass = el.classList && LOCK_CLASSES.some((cls) => el.classList.contains(cls));
        if (el.hasAttribute('inert')) {
          el.removeAttribute('inert');
          locksFixed += 1;
        }
        if (el.getAttribute('aria-hidden') === 'true' && isRootWrapper) {
          el.removeAttribute('aria-hidden');
          locksFixed += 1;
        }
        if (isRootWrapper || hasLockClass) {
          if (cs.overflow === 'hidden' || cs.overflow === 'clip' || cs.overflowY === 'hidden' || cs.overflowY === 'clip') {
            el.style.setProperty('overflow', 'auto', 'important');
            el.style.setProperty('overflow-y', 'auto', 'important');
            locksFixed += 1;
          }
          if (cs.pointerEvents === 'none') {
            el.style.setProperty('pointer-events', 'auto', 'important');
            locksFixed += 1;
          }
          if (cs.touchAction === 'none') {
            el.style.setProperty('touch-action', 'auto', 'important');
            locksFixed += 1;
          }
        }
      }

      if (locksFixed > 0) {
        window.dispatchEvent(new Event('resize'));
        window.dispatchEvent(new Event('scroll'));
        document.dispatchEvent(new CustomEvent('aether:rubric-unblock'));
      }
    } catch (err) {
      compat?.logCompatError?.('repairScopedCmpAndScrollLock', err);
    }
    return locksFixed;
  }

  // OVERLAY_UNBLOCK: neutralizes orphaned/blocking high-z-index backdrops across document & open Shadow DOM without touching Paywalls or <main>.
  function unblockOrphanedOverlays(roots, cmpVendor) {
    let unblockedCount = 0;
    try {
      const vw = window.innerWidth || document.documentElement?.clientWidth || 1024;
      const vh = window.innerHeight || document.documentElement?.clientHeight || 768;
      const candidates = new Set();

      for (const sel of KNOWN_BACKDROP_SELECTORS) {
        for (const el of queryAllDeep(sel, roots)) candidates.add(el);
      }
      for (const r of roots) {
        try {
          const all = r.querySelectorAll('div, section, aside');
          for (let i = 0; i < all.length && i < 600; i += 1) {
            const el = all[i];
            if (el.dataset?.aetherUnblocked === '1') continue;
            const cs = getComputedStyle(el);
            if (cs.display === 'none' || cs.visibility === 'hidden') continue;
            if (cs.position !== 'fixed' && cs.position !== 'sticky') continue;
            const z = parseInt(cs.zIndex || '0', 10);
            if (!Number.isFinite(z) || z < 900) continue;
            const rect = el.getBoundingClientRect();
            if (rect.width >= vw * 0.85 && rect.height >= vh * 0.85) {
              candidates.add(el);
            }
          }
        } catch {}
      }

      for (const el of candidates) {
        if (!el || el.dataset?.aetherUnblocked === '1') continue;
        if (isPrimaryContentElement(el) || isPaywallGate(el)) continue;
        const text = (el.innerText || '').trim();
        if (text.length > 350) continue;

        const isKnownBackdrop = KNOWN_BACKDROP_SELECTORS.some((s) => el.matches?.(s));
        const hasInteractiveAuthOrMedia = Boolean(el.querySelector?.('input:not([type="hidden"]), form, video'));
        const isAriaHiddenBlocking = el.getAttribute?.('aria-hidden') === 'true';
        const isEmptyBackdrop = text.length < 40 && !hasInteractiveAuthOrMedia;

        if (!isKnownBackdrop && !isEmptyBackdrop && !(isAriaHiddenBlocking && cmpVendor !== 'NONE')) {
          continue;
        }

        el.style.setProperty('pointer-events', 'none', 'important');
        if (isKnownBackdrop || isEmptyBackdrop) {
          el.style.setProperty('display', 'none', 'important');
        }
        if (el.dataset) el.dataset.aetherUnblocked = '1';
        unblockedCount += 1;
      }

      if (unblockedCount > 0) {
        window.dispatchEvent(new Event('resize'));
        window.dispatchEvent(new Event('scroll'));
        document.dispatchEvent(new CustomEvent('aether:rubric-unblock'));
      }
    } catch (err) {
      compat?.logCompatError?.('unblockOrphanedOverlays', err);
    }
    return unblockedCount;
  }

  function detectDynamicPortalStall(cmpVendor, roots) {
    try {
      const elapsedMs = Date.now() - mountedAt;
      const dynamicContainers = queryAllDeep('main, [data-rubric], .article-feed, #content', roots);
      let emptyDynamicContainer = false;
      for (const c of dynamicContainers) {
        const hasLazyTrigger = Boolean(c.querySelector('[data-src], [data-lazy], .intersection-sentinel'));
        if (elapsedMs > 1800 && (c.innerText || '').trim().length < 25 && (c.children.length === 0 || hasLazyTrigger)) {
          emptyDynamicContainer = true;
          break;
        }
      }
      const blockedFrame = Boolean(
        queryAllDeep('iframe[src*="sourcepoint"], iframe[src*="privacy-mgmt"]', roots).length > 0 &&
        cmpVendor !== 'NONE' &&
        (document.body?.innerText || '').trim().length < 40
      );
      return { emptyDynamicContainer, blockedFrame, elapsedMs };
    } catch {
      return { emptyDynamicContainer: false, blockedFrame: false, elapsedMs: 0 };
    }
  }

  function mountEphemeralBadge() {
    try {
      if (document.getElementById('aether-ephemeral-badge')) return;
      const badge = document.createElement('div');
      badge.id = 'aether-ephemeral-badge';
      badge.textContent = 'Pay-or-Okay erkannt • Auto-Purge beim Schließen aktiv';
      badge.style.cssText =
        'position:fixed;bottom:14px;right:14px;z-index:2147483647;background:#0b0f17;color:#34d399;border:1px solid #0891b2;padding:8px 12px;border-radius:6px;font:600 12px/1.4 system-ui,sans-serif;';
      document.body?.appendChild(badge);
    } catch {}
  }

  function collectButtons(roots) {
    return queryAllDeep('button, [role="button"], a', roots);
  }

  function isOverflowLocked() {
    try {
      const rootCs = document.documentElement ? getComputedStyle(document.documentElement) : null;
      const bodyCs = document.body ? getComputedStyle(document.body) : null;
      return Boolean(
        rootCs?.overflow === 'hidden' ||
        rootCs?.overflow === 'clip' ||
        rootCs?.overflowY === 'hidden' ||
        bodyCs?.overflow === 'hidden' ||
        bodyCs?.overflow === 'clip' ||
        bodyCs?.overflowY === 'hidden' ||
        bodyCs?.position === 'fixed'
      );
    } catch {
      return false;
    }
  }

  function dispatchDiag(msg) {
    if (compat) {
      return compat.sendMessage(msg);
    }
    if (extApi?.runtime?.sendMessage) {
      return new Promise((resolve) => {
        try {
          extApi.runtime.sendMessage(msg, (res) => resolve(res || null));
        } catch {
          resolve(null);
        }
      });
    }
    return Promise.resolve(null);
  }

  async function runEvaluate(triggerReason = 'auto') {
    const nowTick = Date.now();
    let cmpVendor = 'NONE';
    let pageState = 'CLEAN_NO_CMP';
    let localAction = 'PASSIVE_GPC_ONLY';
    let scrollLocksFixed = 0;
    let overlayLocksFixed = 0;
    let scrollRepaired = false;
    let overlayUnblocked = false;
    let whiteViewport = false;
    let stallDiagnosis = 'none';
    let cfiScore = 100;
    let deltaK = 0;
    let payOrOkay = false;
    let inputLockDetected = false;
    let portalStall = { emptyDynamicContainer: false, blockedFrame: false, elapsedMs: 0 };

    try {
      const roots = collectRoots();
      cmpVendor = detectCmp(roots);
      const buttons = collectButtons(roots);
      let rejectBtn = null;
      let settingsBtn = null;
      let hasAccept = false;

      for (const el of buttons) {
        const txt = (el.textContent || '').trim();
        if (!txt) continue;
        if (PAYWALL_RX.test(txt)) {
          payOrOkay = true;
        }
        if (FORBIDDEN_RX.test(txt) && !REJECT_RX.test(txt)) {
          hasAccept = true;
          continue;
        }
        if (!rejectBtn && REJECT_RX.test(txt)) {
          rejectBtn = el;
        } else if (!settingsBtn && SETTINGS_RX.test(txt)) {
          settingsBtn = el;
        }
      }

      portalStall = detectDynamicPortalStall(cmpVendor, roots);
      const bodyTextLen = (document.body?.innerText || '').trim().length;
      whiteViewport = (bodyTextLen < 40 && cmpVendor !== 'NONE') || portalStall.emptyDynamicContainer;
      const overflowLockedBefore = isOverflowLocked();
      inputLockDetected = Boolean(
        document.documentElement && getComputedStyle(document.documentElement).pointerEvents === 'none'
      ) || Boolean(
        document.body && (getComputedStyle(document.body).pointerEvents === 'none' || getComputedStyle(document.body).touchAction === 'none')
      );

      // Always unblock orphaned blocking overlays and stuck locks first so UI remains responsive
      overlayLocksFixed = unblockOrphanedOverlays(roots, cmpVendor);
      overlayUnblocked = overlayLocksFixed > 0;

      const noFirstLayerReject = cmpVendor !== 'NONE' && !rejectBtn;
      deltaK = rejectBtn ? 0 : settingsBtn ? 1 : hasAccept ? 2 : 0;
      cfiScore = computeCfi({
        deltaK,
        noFirstLayerReject,
        nPre: preConsentThirdPartyCount,
        visualNudging: hasAccept && noFirstLayerReject,
        payOrOkay,
      });

      if (whiteViewport || portalStall.blockedFrame || overlayUnblocked) {
        pageState = whiteViewport || portalStall.blockedFrame ? 'CMP_BREAKAGE_DETECTED' : payOrOkay && noFirstLayerReject ? 'PAY_OR_OKAY_WALL' : 'CMP_BREAKAGE_DETECTED';
        localAction = pageState === 'PAY_OR_OKAY_WALL' ? 'AUTO_ARM_EPHEMERAL' : 'AUTO_HEAL_SCOPED_UNBLOCK';
        stallDiagnosis = portalStall.blockedFrame || overlayUnblocked ? 'blocker_collision' : 'missing_element_timeout';
        scrollLocksFixed = repairScopedCmpAndScrollLock(roots);
        scrollRepaired = scrollLocksFixed > 0;
        if (pageState === 'PAY_OR_OKAY_WALL') mountEphemeralBadge();
      } else if (payOrOkay && noFirstLayerReject) {
        pageState = 'PAY_OR_OKAY_WALL';
        localAction = 'AUTO_ARM_EPHEMERAL';
        mountEphemeralBadge();
        if (overflowLockedBefore || inputLockDetected) {
          scrollLocksFixed = repairScopedCmpAndScrollLock(roots);
          scrollRepaired = scrollLocksFixed > 0;
        }
      } else if (rejectBtn) {
        pageState = 'STANDARD_CMP_REJECTABLE';
        localAction = 'AUTO_REJECT';
        rejectBtn.click();
        scrollLocksFixed = repairScopedCmpAndScrollLock(roots);
        overlayLocksFixed += unblockOrphanedOverlays(collectRoots(), cmpVendor);
        scrollRepaired = scrollLocksFixed > 0;
        overlayUnblocked = overlayLocksFixed > 0;
      } else if (cmpVendor !== 'NONE' && settingsBtn) {
        pageState = 'STANDARD_CMP_REJECTABLE';
        localAction = 'AUTO_REJECT';
        settingsBtn.click();
        setTimeout(() => {
          try {
            const innerRoots = collectRoots();
            const saveBtn = collectButtons(innerRoots).find((b) => REJECT_RX.test((b.textContent || '').trim()));
            if (saveBtn) saveBtn.click();
            repairScopedCmpAndScrollLock(innerRoots);
            unblockOrphanedOverlays(innerRoots, cmpVendor);
          } catch {}
        }, 350);
      } else if (overflowLockedBefore || inputLockDetected || triggerReason === 'manual_force_heal') {
        scrollLocksFixed = repairScopedCmpAndScrollLock(roots);
        scrollRepaired = scrollLocksFixed > 0;
      }
    } catch (err) {
      compat?.logCompatError?.('evaluateAndAct', err);
      // Fail-safe fallback: always attempt scroll & overlay recovery even if detection threw
      try {
        const roots = collectRoots();
        overlayLocksFixed = unblockOrphanedOverlays(roots, cmpVendor);
        scrollLocksFixed = repairScopedCmpAndScrollLock(roots);
        overlayUnblocked = overlayLocksFixed > 0;
        scrollRepaired = scrollLocksFixed > 0;
      } catch {}
    }

    totalResolvedLocks += scrollLocksFixed + overlayLocksFixed;
    const stallRecovered = Boolean(
      portalStall.emptyDynamicContainer || portalStall.blockedFrame || overlayUnblocked || scrollRepaired
    );

    const activeMeasures = ['REFERER_HYGIENE'];
    if (localAction === 'AUTO_HEAL_SCOPED_UNBLOCK') activeMeasures.push('CMP_HEAL');
    if (overlayUnblocked) activeMeasures.push('OVERLAY_UNBLOCK');
    if (scrollRepaired) activeMeasures.push('SCROLL_UNLOCK');
    if (stallRecovered) activeMeasures.push('STALL_RECOVERY');
    if (localAction === 'AUTO_ARM_EPHEMERAL') activeMeasures.push('PURGE_SCHEDULED');

    lastDiagnosis = {
      origin: host,
      url: location.href,
      runtimeMode,
      cmpVendor,
      pageState,
      localAction,
      cfiScore,
      deltaK,
      preConsentThirdPartyCount,
      payOrOkay,
      whiteViewport,
      scrollRepaired,
      overlayUnblocked,
      inputLockDetected,
      resolvedLocksCount: totalResolvedLocks,
      contentLoopActive: true,
      lastTickAt: nowTick,
      stallDiagnosis,
      activeMeasures,
      triggerReason,
    };

    const msg = {
      type: 'AETHER_CONSENT_DIAGNOSIS',
      diagnosis: lastDiagnosis,
    };
    await dispatchDiag(msg);

    setTimeout(() => {
      try {
        if (isOverflowLocked() || portalStall.emptyDynamicContainer) {
          const roots = collectRoots();
          unblockOrphanedOverlays(roots, cmpVendor);
          repairScopedCmpAndScrollLock(roots);
        }
      } catch {}
    }, 1500);

    return lastDiagnosis;
  }

  globalThis.__aetherRunAutopilotPass = runEvaluate;

  // Listen for direct Force-Heal trigger from Side Panel / Background
  if (extApi?.runtime?.onMessage?.addListener && !globalThis.__aetherMsgAttached) {
    globalThis.__aetherMsgAttached = true;
    try {
      extApi.runtime.onMessage.addListener((msg, _sender, sendResponse) => {
        if (msg?.type === 'AETHER_FORCE_HEAL_TAB') {
          Promise.resolve(runEvaluate('manual_force_heal'))
            .then((diag) => sendResponse({ ok: true, diagnosis: diag }))
            .catch((err) => sendResponse({ ok: false, error: String(err) }));
          return true;
        }
        return false;
      });
    } catch {}
  }

  // SPA navigation listener (history.pushState / replaceState / popstate / hashchange)
  if (!globalThis.__aetherSpaHooked) {
    globalThis.__aetherSpaHooked = true;
    const onSpaNavigate = () => {
      mountedAt = Date.now();
      setTimeout(() => { void runEvaluate('spa_navigation'); }, 450);
    };
    try {
      const origPush = history.pushState;
      const origReplace = history.replaceState;
      history.pushState = function (...args) {
        const res = origPush.apply(this, args);
        onSpaNavigate();
        return res;
      };
      history.replaceState = function (...args) {
        const res = origReplace.apply(this, args);
        onSpaNavigate();
        return res;
      };
    } catch {}
    window.addEventListener('popstate', onSpaNavigate);
    window.addEventListener('hashchange', onSpaNavigate);
  }

  if (!globalThis.__aetherObserverAttached) {
    globalThis.__aetherObserverAttached = true;
    let debounceTimer = null;
    const observer = new MutationObserver(() => {
      if (debounceTimer) clearTimeout(debounceTimer);
      debounceTimer = setTimeout(() => { void runEvaluate('mutation'); }, 450);
    });
    if (document.documentElement) {
      observer.observe(document.documentElement, { childList: true, subtree: true });
    }
    setTimeout(() => { void runEvaluate('init'); }, 450);
  }
})();
`;

  const serviceWorkerJs = `// AETHER Cross-Browser Autonomous MAPE-K Background Worker (Chromium MV3 + Firefox)
import '../shared/browser-compat.js';

const compat = globalThis.AetherBrowser;
const extApi = compat?.api;
const STATE_KEY = 'aether_mv3_state_v2';
const ANTI_LOOP_WINDOW_MS = 10 * 60 * 1000;
const AUTO_HEAL_EXPIRY_MS = 15 * 60 * 1000;

async function sha256Hex(text) {
  const bytes = new TextEncoder().encode(text);
  const digest = await crypto.subtle.digest('SHA-256', bytes);
  return Array.from(new Uint8Array(digest)).map((b) => b.toString(16).padStart(2, '0')).join('');
}

async function loadState() {
  const res = extApi?.storage?.local
    ? await compat.callApi(extApi.storage.local, 'get', STATE_KEY).catch(() => ({}))
    : {};
  return res[STATE_KEY] || {
    autopilotEnabled: true,
    adpcEnabled: ${adpcEnabled},
    whitelists: ${JSON.stringify(safeDomains)},
    ephemeralOrigins: {},
    autoHealHistory: {},
    tabDiagnoses: {},
    lastEvent: null,
    lastTickAt: null,
  };
}

async function saveState(st) {
  if (extApi?.storage?.local) {
    await compat.callApi(extApi.storage.local, 'set', { [STATE_KEY]: st }).catch(() => {});
  }
}

function isSafeHost(host, whitelists) {
  const h = (host || '').toLowerCase();
  if (!h) return false;
  return whitelists.some((w) => h === w || h.endsWith('.' + w) || h.includes(w));
}

async function appendLedgerEvent(st, action, origin, cmpVendor, cfiScore) {
  const ts = Date.now();
  const digest = await sha256Hex(JSON.stringify({ action, origin, cmpVendor, cfiScore, ts }));
  st.lastEvent = { action, origin, cmpVendor, cfiScore, ts, sha256Hash: digest };
  return st.lastEvent;
}

// Firefox MAIN-world GPC injection fallback for browsers where static manifest world: "MAIN" is omitted
if (extApi?.tabs?.onUpdated && compat?.detectRuntimeMode?.() === 'firefox') {
  extApi.tabs.onUpdated.addListener((tabId, changeInfo, tab) => {
    try {
      if (changeInfo.status !== 'loading' || !tab?.url || !/^https?:/i.test(tab.url)) return;
      if (extApi?.scripting?.executeScript) {
        void compat.callApi(extApi.scripting, 'executeScript', {
          target: { tabId, allFrames: true },
          world: 'MAIN',
          files: ['content_scripts/privacy_signals_main.js'],
        }).catch(() => {});
      }
    } catch {}
  });
}

// Cross-browser webRequest fallback for Firefox / environments where DNR modifyHeaders is partial
if (extApi?.webRequest?.onBeforeSendHeaders) {
  try {
    extApi.webRequest.onBeforeSendHeaders.addListener(
      (details) => {
        try {
          const targetHost = new URL(details.url).hostname.toLowerCase();
          const initSource = details.initiator || details.originUrl || details.documentUrl || '';
          const initHost = initSource ? new URL(initSource).hostname.toLowerCase() : targetHost;
          const headers = details.requestHeaders ? [...details.requestHeaders] : [];
          const hasGpc = headers.some((h) => h.name.toLowerCase() === 'sec-gpc');
          if (!hasGpc) {
            headers.push({ name: 'Sec-GPC', value: '1' });
          }
          // Strip Referer strictly on third-party requests; preserve First-Party & Same-Site (e.g. pnp.de subpages)
          if (initHost && !compat.isSameSiteHost(initHost, targetHost)) {
            return { requestHeaders: headers.filter((h) => h.name.toLowerCase() !== 'referer') };
          }
          return { requestHeaders: headers };
        } catch {
          return {};
        }
      },
      { urls: ['<all_urls>'] },
      ['blocking', 'requestHeaders']
    );
  } catch {
    // Fallback unavailable in non-blocking DNR-only runtime (Chromium MV3)
  }
}

async function triggerPanicBreaker() {
  const start = performance.now();
  const dnr = extApi?.declarativeNetRequest;
  if (dnr) {
    if (typeof dnr.getSessionRules === 'function' && typeof dnr.updateSessionRules === 'function') {
      const sessionRules = await compat.callApi(dnr, 'getSessionRules').catch(() => []);
      if (Array.isArray(sessionRules) && sessionRules.length > 0) {
        await compat.callApi(dnr, 'updateSessionRules', { removeRuleIds: sessionRules.map((r) => r.id) }).catch(() => {});
      }
    }
    if (typeof dnr.getDynamicRules === 'function' && typeof dnr.updateDynamicRules === 'function') {
      const activeDynamic = await compat.callApi(dnr, 'getDynamicRules').catch(() => []);
      if (Array.isArray(activeDynamic) && activeDynamic.length > 0) {
        await compat.callApi(dnr, 'updateDynamicRules', { removeRuleIds: activeDynamic.map((r) => r.id) }).catch(() => {});
      }
    }
    if (typeof dnr.updateEnabledRulesets === 'function') {
      await compat.callApi(dnr, 'updateEnabledRulesets', {
        disableRulesetIds: ['aether_ruleset_active', 'aether_privacy_signals'],
      }).catch(() => {});
    }
  }
  const activeTabs = extApi?.tabs ? await compat.callApi(extApi.tabs, 'query', { active: true, currentWindow: true }).catch(() => []) : [];
  if (activeTabs?.[0]?.id != null) {
    await compat.callApi(extApi.tabs, 'reload', activeTabs[0].id).catch(() => {});
  }
  const latency = Math.round(performance.now() - start);
  extApi?.action?.setBadgeText?.({ text: 'SAFE' });
  extApi?.action?.setBadgeBackgroundColor?.({ color: '#dc2626' });
  return latency;
}

extApi?.runtime?.onInstalled?.addListener(async () => {
  if (extApi?.sidePanel?.setPanelBehavior) {
    await compat.callApi(extApi.sidePanel, 'setPanelBehavior', { openPanelOnActionClick: true }).catch(() => {});
  }
  extApi?.alarms?.create?.('aether_hygiene_tick', { periodInMinutes: 15 });
});

extApi?.commands?.onCommand?.addListener(async (command) => {
  if (command === 'panic-circuit-breaker') {
    await triggerPanicBreaker();
  } else if (command === 'toggle-sidepanel' || command === '_execute_sidebar_action') {
    await compat.openSidebarOrPanel();
  }
});

extApi?.alarms?.onAlarm?.addListener(async (alarm) => {
  if (alarm.name === 'aether_hygiene_tick' || alarm.name.startsWith('aether_autoheal_expire:')) {
    const st = await loadState();
    const now = Date.now();
    const expiredIds = [];
    for (const [origin, entry] of Object.entries(st.autoHealHistory || {})) {
      if (entry.expiresAt && now >= entry.expiresAt) {
        if (entry.scopedRuleId) expiredIds.push(entry.scopedRuleId);
        delete st.autoHealHistory[origin];
      }
    }
    if (expiredIds.length > 0 && extApi?.declarativeNetRequest?.updateDynamicRules) {
      await compat.callApi(extApi.declarativeNetRequest, 'updateDynamicRules', { removeRuleIds: expiredIds }).catch(() => {});
      await saveState(st);
    }
  }
});

extApi?.tabs?.onRemoved?.addListener(async (tabId) => {
  const st = await loadState();
  const diag = st.tabDiagnoses[String(tabId)];
  delete st.tabDiagnoses[String(tabId)];
  if (!diag?.origin) {
    await saveState(st);
    return;
  }
  const originHost = diag.origin;
  if (isSafeHost(originHost, st.whitelists) || !st.ephemeralOrigins[originHost]) {
    await saveState(st);
    return;
  }

  // Same-site protection: keep session/consent intact if another same-site subpage or subdomain tab is still open
  const allTabs = extApi?.tabs ? await compat.callApi(extApi.tabs, 'query', {}).catch(() => []) : [];
  const remainingSameSite = (allTabs || []).some((t) => {
    try {
      const openHost = new URL(t.url || '').hostname.toLowerCase();
      return compat.isSameSiteHost(openHost, originHost);
    } catch {
      return false;
    }
  });

  if (!remainingSameSite) {
    const entry = st.ephemeralOrigins[originHost];
    await compat.purgeOrigin(originHost, entry.originUrl || ('https://' + originHost), diag.cookieStoreId);
    delete st.ephemeralOrigins[originHost];
    await appendLedgerEvent(st, 'AUTO_PURGE_EXECUTED', originHost, diag.cmpVendor || 'NONE', diag.cfiScore ?? 0);
  }
  await saveState(st);
});

extApi?.runtime?.onMessage?.addListener((msg, sender, sendResponse) => {
  if (msg?.type === 'AETHER_CONSENT_DIAGNOSIS') {
    (async () => {
      try {
        const st = await loadState();
        const d = msg.diagnosis || {};
        const host = (d.origin || '').toLowerCase();
        const tabId = sender.tab?.id;
        const cookieStoreId = sender.tab?.cookieStoreId;
        const runtimeMode = d.runtimeMode || compat.detectRuntimeMode();
        const now = Date.now();
        st.lastTickAt = d.lastTickAt || now;

        if (isSafeHost(host, st.whitelists)) {
          const statusObj = {
            ...d,
            runtimeMode,
            cookieStoreId,
            contentLoopActive: true,
            lastTickAt: st.lastTickAt,
            resolvedLocksCount: 0,
            reloadLimitReached: false,
            safeFallbackActive: false,
            statusLabel: 'SAFE-DOMAIN',
            action: 'NO_OP',
            activeMeasures: ['NO_OP'],
            stallDiagnosis: 'none',
          };
          if (tabId != null) st.tabDiagnoses[String(tabId)] = statusObj;
          await appendLedgerEvent(st, 'NO_OP', host, d.cmpVendor || 'NONE', 100);
          await saveState(st);
          sendResponse({ ok: true, status: statusObj });
          return;
        }

        if (!st.autopilotEnabled) {
          const pausedObj = {
            ...d,
            runtimeMode,
            contentLoopActive: false,
            lastTickAt: st.lastTickAt,
            statusLabel: 'PAUSED',
            action: 'NO_OP',
            activeMeasures: ['NO_OP'],
          };
          if (tabId != null) st.tabDiagnoses[String(tabId)] = pausedObj;
          await saveState(st);
          sendResponse({ ok: true, status: pausedObj });
          return;
        }

        let statusLabel = 'PASSIVE GPC';
        let finalAction = d.localAction || 'PASSIVE_GPC_ONLY';
        let stallDiagnosis = d.stallDiagnosis || 'none';
        let reloadLimitReached = false;
        let safeFallbackActive = false;
        const measures = new Set(Array.isArray(d.activeMeasures) ? d.activeMeasures : ['REFERER_HYGIENE']);

        if (d.pageState === 'CMP_BREAKAGE_DETECTED') {
          const prev = st.autoHealHistory[host];
          if (prev && now - prev.lastReloadAt < ANTI_LOOP_WINDOW_MS) {
            if (prev.scopedRuleId && extApi?.declarativeNetRequest?.updateDynamicRules) {
              await compat.callApi(extApi.declarativeNetRequest, 'updateDynamicRules', { removeRuleIds: [prev.scopedRuleId] }).catch(() => {});
            }
            reloadLimitReached = true;
            safeFallbackActive = true;
            statusLabel = 'SAFE-FALLBACK (1×/10m)';
            finalAction = 'ORACLE_ROLLBACK';
            stallDiagnosis = 'anti_breakage_fallback';
            measures.add('CMP_HEAL');
            measures.add('STALL_RECOVERY');
            if (d.overlayUnblocked) measures.add('OVERLAY_UNBLOCK');
            if (d.scrollRepaired) measures.add('SCROLL_UNLOCK');
            await appendLedgerEvent(st, 'ORACLE_ROLLBACK', host, d.cmpVendor || 'NONE', d.cfiScore ?? 0);
          } else {
            const scopedRuleId = 8000 + (Math.abs(host.split('').reduce((a, c) => a + c.charCodeAt(0), 0)) % 900);
            if (extApi?.declarativeNetRequest?.updateDynamicRules) {
              await compat.callApi(extApi.declarativeNetRequest, 'updateDynamicRules', {
                removeRuleIds: [scopedRuleId],
                addRules: [
                  {
                    id: scopedRuleId,
                    priority: 100,
                    action: { type: 'allow' },
                    condition: {
                      initiatorDomains: [host],
                      resourceTypes: ['sub_frame', 'script', 'xmlhttprequest'],
                    },
                  },
                ],
              }).catch(() => {});
            }
            st.autoHealHistory[host] = {
              lastReloadAt: now,
              expiresAt: now + AUTO_HEAL_EXPIRY_MS,
              scopedRuleId,
            };
            extApi?.alarms?.create?.('aether_autoheal_expire:' + host, { delayInMinutes: 15 });
            statusLabel = 'AUTO-HEALED';
            finalAction = 'AUTO_HEAL_SCOPED_UNBLOCK';
            measures.add('CMP_HEAL');
            measures.add('STALL_RECOVERY');
            if (d.overlayUnblocked) measures.add('OVERLAY_UNBLOCK');
            if (d.scrollRepaired) measures.add('SCROLL_UNLOCK');
            await appendLedgerEvent(st, 'AUTO_HEAL_SCOPED_UNBLOCK', host, d.cmpVendor || 'NONE', d.cfiScore ?? 0);
            if (tabId != null && extApi?.tabs && d.whiteViewport) {
              await compat.callApi(extApi.tabs, 'reload', tabId).catch(() => {});
            }
          }
        } else if (d.pageState === 'PAY_OR_OKAY_WALL') {
          const originUrl = (() => {
            try { return new URL(d.url || ('https://' + host)).origin; } catch { return 'https://' + host; }
          })();
          st.ephemeralOrigins[host] = { originUrl, armedAt: now };
          statusLabel = 'EPHEMERAL ARMED';
          finalAction = 'AUTO_ARM_EPHEMERAL';
          measures.add('PURGE_SCHEDULED');
          await appendLedgerEvent(st, 'AUTO_ARM_EPHEMERAL', host, d.cmpVendor || 'NONE', d.cfiScore ?? 0);
        } else if (d.pageState === 'STANDARD_CMP_REJECTABLE') {
          statusLabel = 'AUTO-REJECTED';
          finalAction = 'AUTO_REJECT';
          if (d.overlayUnblocked) measures.add('OVERLAY_UNBLOCK');
          if (d.scrollRepaired) measures.add('SCROLL_UNLOCK');
          await appendLedgerEvent(st, 'AUTO_REJECT', host, d.cmpVendor || 'NONE', d.cfiScore ?? 0);
        } else if (d.overlayUnblocked || d.scrollRepaired) {
          statusLabel = 'SPERREN GELÖST';
          finalAction = 'AUTO_HEAL_SCOPED_UNBLOCK';
          if (d.overlayUnblocked) measures.add('OVERLAY_UNBLOCK');
          if (d.scrollRepaired) measures.add('SCROLL_UNLOCK');
          measures.add('STALL_RECOVERY');
        }

        const statusObj = {
          ...d,
          runtimeMode,
          cookieStoreId,
          contentLoopActive: true,
          lastTickAt: st.lastTickAt,
          reloadLimitReached,
          safeFallbackActive,
          statusLabel,
          action: finalAction,
          stallDiagnosis,
          activeMeasures: Array.from(measures),
        };
        if (tabId != null) st.tabDiagnoses[String(tabId)] = statusObj;
        await saveState(st);
        sendResponse({ ok: true, status: statusObj });
      } catch (err) {
        compat?.logCompatError?.('AETHER_CONSENT_DIAGNOSIS', err);
        sendResponse({ ok: false, error: String(err) });
      }
    })();
    return true;
  }

  if (msg?.type === 'AETHER_FORCE_HEAL_TAB') {
    (async () => {
      try {
        const activeTabs = extApi?.tabs
          ? await compat.callApi(extApi.tabs, 'query', { active: true, currentWindow: true }).catch(() => [])
          : [];
        const targetTabId = msg.tabId ?? activeTabs?.[0]?.id;
        if (targetTabId == null) {
          sendResponse({ ok: false, error: 'no_active_tab' });
          return;
        }
        let res = await compat.sendTabMessage(targetTabId, { type: 'AETHER_FORCE_HEAL_TAB' });
        if (!res?.ok && extApi?.scripting?.executeScript) {
          await compat.callApi(extApi.scripting, 'executeScript', {
            target: { tabId: targetTabId, allFrames: true },
            files: ['shared/browser-compat.js', 'content_scripts/consent_autopilot.js'],
          }).catch(() => {});
          res = await compat.sendTabMessage(targetTabId, { type: 'AETHER_FORCE_HEAL_TAB' });
        }
        sendResponse({ ok: Boolean(res?.ok), diagnosis: res?.diagnosis || null });
      } catch (err) {
        compat?.logCompatError?.('AETHER_FORCE_HEAL_TAB', err);
        sendResponse({ ok: false, error: String(err) });
      }
    })();
    return true;
  }

  if (msg?.type === 'AETHER_GET_AUTOPILOT_STATE') {
    (async () => {
      try {
        const st = await loadState();
        const activeTabs = extApi?.tabs ? await compat.callApi(extApi.tabs, 'query', { active: true, currentWindow: true }).catch(() => []) : [];
        const activeTab = activeTabs?.[0];
        const activeDiag = activeTab?.id != null ? st.tabDiagnoses[String(activeTab.id)] : null;
        let activeTabOrigin = null;
        try {
          if (activeTab?.url) activeTabOrigin = new URL(activeTab.url).hostname;
        } catch {}
        sendResponse({
          ok: true,
          runtimeMode: compat.detectRuntimeMode(),
          autopilotEnabled: st.autopilotEnabled,
          whitelists: st.whitelists,
          activeTabOrigin,
          activeDiag,
          lastEvent: st.lastEvent,
          lastTickAt: st.lastTickAt || null,
          recentErrors: compat.getRecentErrors ? compat.getRecentErrors() : [],
        });
      } catch (err) {
        sendResponse({ ok: false, error: String(err) });
      }
    })();
    return true;
  }

  if (msg?.type === 'AETHER_TOGGLE_AUTOPILOT') {
    (async () => {
      const st = await loadState();
      st.autopilotEnabled = !st.autopilotEnabled;
      await saveState(st);
      sendResponse({ ok: true, autopilotEnabled: st.autopilotEnabled });
    })();
    return true;
  }

  if (msg?.type === 'AETHER_TOGGLE_SAFE_DOMAIN') {
    (async () => {
      const st = await loadState();
      const host = (msg.origin || '').toLowerCase();
      if (host) {
        if (st.whitelists.includes(host)) {
          st.whitelists = st.whitelists.filter((w) => w !== host);
        } else {
          st.whitelists.push(host);
        }
        await saveState(st);
      }
      sendResponse({ ok: true, whitelists: st.whitelists });
    })();
    return true;
  }

  if (msg?.type === 'AETHER_TELEMETRY_PING') {
    loadState().then((st) =>
      sendResponse({
        ok: true,
        runtimeMode: compat.detectRuntimeMode(),
        whitelisted: st.whitelists.some((w) => (sender.tab?.url || '').includes(w)),
      })
    );
    return true;
  }

  if (msg?.type === 'AETHER_PANIC') {
    triggerPanicBreaker().then((latencyMs) => sendResponse({ ok: true, latencyMs }));
    return true;
  }
  return false;
});
`;

  const contentAgentJs = `// AETHER Cross-Browser Content Telemetry Agent (LoAF, WebGraph-Light, Dirty-Form Guard)
(() => {
  const compat = globalThis.AetherBrowser;
  const telemetry = {
    origin: location.hostname,
    loafBlockingMs: 0,
    jsErrors: 0,
    dirtyForm: false,
    domNodes: 0,
  };

  try {
    const observer = new PerformanceObserver((list) => {
      for (const entry of list.getEntries()) {
        telemetry.loafBlockingMs += entry.blockingDuration || Math.max(0, entry.duration - 50);
      }
    });
    observer.observe({ type: 'long-animation-frame', buffered: true });
  } catch {
    try {
      const fallback = new PerformanceObserver((list) => {
        for (const entry of list.getEntries()) {
          telemetry.loafBlockingMs += Math.max(0, entry.duration - 50);
        }
      });
      fallback.observe({ type: 'longtask', buffered: true });
    } catch {}
  }

  window.addEventListener('error', () => { telemetry.jsErrors += 1; });
  window.addEventListener('unhandledrejection', () => { telemetry.jsErrors += 1; });
  document.addEventListener('input', () => { telemetry.dirtyForm = true; }, { passive: true });

  if (compat) {
    void compat.sendMessage({ type: 'AETHER_TELEMETRY_PING', telemetry });
  } else {
    chrome.runtime?.sendMessage?.({ type: 'AETHER_TELEMETRY_PING', telemetry }, () => {});
  }
})();
`;

  const sidepanelHtml = `<!doctype html>
<html lang="de">
<head>
  <meta charset="utf-8" />
  <title>AETHER Side Panel — DSGVO Autopilot</title>
  <style>
    body { font-family: system-ui, sans-serif; margin: 16px; background: #07090e; color: #f1f5f9; }
    h2 { margin: 0 0 4px; font-size: 15px; }
    .subtitle { margin: 0 0 12px; color: #94a3b8; font-size: 11px; }
    .card { background: #0d121c; border: 1px solid #1e293b; border-radius: 8px; padding: 12px; margin-bottom: 12px; }
    .row { display: flex; justify-content: space-between; align-items: center; gap: 8px; font-size: 12px; margin-top: 6px; }
    .row-top { margin-top: 0; }
    .mono { font-family: ui-monospace, SFMono-Regular, monospace; }
    .badge { display: inline-block; padding: 3px 8px; border-radius: 4px; font-size: 11px; font-weight: 700; background: #083344; color: #22d3ee; border: 1px solid #0e7490; }
    .badge-ok { background: #064e3b; color: #6ee7b7; border-color: #059669; }
    .badge-warn { background: #78350f; color: #fde68a; border-color: #d97706; }
    .measures { display: flex; flex-wrap: wrap; gap: 4px; margin-top: 8px; }
    .measure-tag { font-family: ui-monospace, monospace; font-size: 10px; padding: 2px 6px; border-radius: 4px; background: #1e293b; color: #34d399; border: 1px solid #334155; }
    .btn { border: 1px solid #334155; background: #111827; color: #f1f5f9; padding: 8px 12px; border-radius: 6px; cursor: pointer; font-weight: 600; width: 100%; margin-bottom: 8px; font-size: 12px; }
    .btn-primary { background: #0e7490; border-color: #0891b2; color: #fff; }
    .btn-panic { background: #dc2626; border-color: #dc2626; color: #fff; margin-bottom: 8px; }
    .muted { color: #94a3b8; font-size: 11px; }
    .notice { font-size: 10px; color: #94a3b8; line-height: 1.4; border-top: 1px solid #1e293b; padding-top: 8px; }
  </style>
</head>
<body>
  <h2>AETHER Side Panel</h2>
  <p class="subtitle">Cross-Browser DSGVO-/TDDDG-Autopilot (MAPE-K)</p>

  <div class="card">
    <div class="row row-top">
      <span class="muted">Runtime</span>
      <span id="runtimeValue" class="mono">chromium-mv3</span>
    </div>
    <div class="row">
      <span class="muted">Content-Loop</span>
      <span id="loopValue" class="badge badge-ok">Aktiv</span>
    </div>
    <div class="row">
      <span class="muted">Autopilot-Status</span>
      <span id="statusBadge" class="badge">PASSIVE GPC</span>
    </div>
    <div class="row">
      <span class="muted">Erkanntes CMP</span>
      <strong id="cmpValue" class="mono">NONE</strong>
    </div>
    <div class="row">
      <span class="muted">CFI-Score (0–100)</span>
      <strong id="cfiValue" class="mono">100 / 100</strong>
    </div>
    <div class="row">
      <span class="muted">Sperren gelöst</span>
      <strong id="locksValue" class="mono">0</strong>
    </div>
    <div class="row">
      <span class="muted">Lade-Diagnose / Schutz</span>
      <span id="diagValue" class="mono">Nominal (0 Stall)</span>
    </div>
    <div class="measures" id="measuresContainer">
      <span class="measure-tag">REFERER_HYGIENE</span>
    </div>
    <div class="row">
      <span class="muted">Letztes SHA-256-Ereignis</span>
      <span id="shaValue" class="mono">—</span>
    </div>
  </div>

  <button id="forceHealBtn" class="btn btn-primary" type="button">Sperren jetzt prüfen &amp; lösen</button>
  <button id="toggleAutopilotBtn" class="btn" type="button">Autopilot: AN</button>
  <button id="toggleSafeDomainBtn" class="btn" type="button">Safe-Domain umschalten</button>
  <button id="panicBtn" class="btn btn-panic" type="button">Emergency Panic (Alt+Shift+R)</button>
  <div class="notice">Technisches Datenschutz-Werkzeug (keine Rechtsberatung). Keine Paywall- oder Pur-Abo-Umgehung; 0 externe Requests.</div>
  <script src="../shared/browser-compat.js"></script>
  <script src="sidepanel.js"></script>
</body>
</html>
`;

  const sidepanelJs = `document.addEventListener('DOMContentLoaded', () => {
  const compat = globalThis.AetherBrowser;
  const runtimeValue = document.getElementById('runtimeValue');
  const loopValue = document.getElementById('loopValue');
  const statusBadge = document.getElementById('statusBadge');
  const cmpValue = document.getElementById('cmpValue');
  const cfiValue = document.getElementById('cfiValue');
  const locksValue = document.getElementById('locksValue');
  const diagValue = document.getElementById('diagValue');
  const measuresContainer = document.getElementById('measuresContainer');
  const shaValue = document.getElementById('shaValue');
  const forceHealBtn = document.getElementById('forceHealBtn');
  const toggleAutopilotBtn = document.getElementById('toggleAutopilotBtn');
  const toggleSafeDomainBtn = document.getElementById('toggleSafeDomainBtn');
  const panicBtn = document.getElementById('panicBtn');
  let activeOrigin = '';

  const STALL_LABELS = {
    none: 'Nominal (0 Stall)',
    blocker_collision: 'Blocker-Kollision',
    missing_element_timeout: 'Element / Timeout',
    anti_breakage_fallback: 'Safe-Fallback (1x/10m)',
  };

  function renderMeasures(list) {
    if (!measuresContainer) return;
    measuresContainer.textContent = '';
    const items = Array.isArray(list) && list.length > 0 ? list : ['REFERER_HYGIENE'];
    for (const m of items) {
      const span = document.createElement('span');
      span.className = 'measure-tag';
      span.textContent = m;
      measuresContainer.appendChild(span);
    }
  }

  async function refresh() {
    try {
      const res = compat
        ? await compat.sendMessage({ type: 'AETHER_GET_AUTOPILOT_STATE' })
        : null;
      if (!res?.ok) return;
      activeOrigin = res.activeTabOrigin || '';
      if (runtimeValue) {
        runtimeValue.textContent = res.runtimeMode || (compat ? compat.detectRuntimeMode() : 'chromium-mv3');
      }
      if (loopValue) {
        const tickTs = res.activeDiag?.lastTickAt || res.lastTickAt;
        const tickStr = tickTs ? new Date(tickTs).toLocaleTimeString() : 'Bereit';
        loopValue.textContent = (res.activeDiag?.contentLoopActive !== false ? 'Aktiv' : 'Pausiert') + ' · ' + tickStr;
      }
      if (res.activeDiag) {
        statusBadge.textContent = res.activeDiag.safeFallbackActive
          ? 'SAFE-FALLBACK (1x/10m)'
          : (res.activeDiag.statusLabel || 'PASSIVE GPC');
        cmpValue.textContent = res.activeDiag.cmpVendor || 'NONE';
        cfiValue.textContent = String(res.activeDiag.cfiScore ?? 100) + ' / 100';
        if (locksValue) {
          locksValue.textContent = String(res.activeDiag.resolvedLocksCount ?? 0);
        }
        if (diagValue) {
          diagValue.textContent = res.activeDiag.safeFallbackActive
            ? 'Safe-Fallback (1x/10m Limit)'
            : (STALL_LABELS[res.activeDiag.stallDiagnosis] || 'Nominal (0 Stall)');
        }
        renderMeasures(res.activeDiag.activeMeasures);
      }
      if (res.lastEvent?.sha256Hash) {
        shaValue.textContent = res.lastEvent.action + ' (' + res.lastEvent.sha256Hash.slice(0, 10) + '…)';
      }
      if (toggleAutopilotBtn) {
        toggleAutopilotBtn.textContent = res.autopilotEnabled ? 'Autopilot: AN' : 'Autopilot: AUS';
      }
    } catch {}
  }

  forceHealBtn?.addEventListener('click', async () => {
    if (!compat) return;
    forceHealBtn.disabled = true;
    try {
      await compat.sendMessage({ type: 'AETHER_FORCE_HEAL_TAB' });
      await refresh();
    } finally {
      forceHealBtn.disabled = false;
    }
  });
  toggleAutopilotBtn?.addEventListener('click', async () => {
    if (compat) await compat.sendMessage({ type: 'AETHER_TOGGLE_AUTOPILOT' });
    void refresh();
  });
  toggleSafeDomainBtn?.addEventListener('click', async () => {
    if (compat) await compat.sendMessage({ type: 'AETHER_TOGGLE_SAFE_DOMAIN', origin: activeOrigin });
    void refresh();
  });
  panicBtn?.addEventListener('click', async () => {
    if (compat) await compat.sendMessage({ type: 'AETHER_PANIC' });
    void refresh();
  });
  void refresh();
});
`;

  const popupHtml = `<!doctype html>
<html lang="de">
<head>
  <meta charset="utf-8" />
  <title>AETHER Cross-Browser Extension</title>
  <style>
    body { width: 260px; font-family: system-ui, sans-serif; padding: 12px; background: #0b0e17; color: #f1f5f9; margin: 0; }
    h3 { margin: 0 0 6px; font-size: 14px; }
    p { margin: 0 0 12px; font-size: 12px; color: #94a3b8; }
    button { background: #1e293b; color: #fff; border: 1px solid #334155; padding: 8px 12px; border-radius: 6px; cursor: pointer; font-weight: 600; width: 100%; margin-bottom: 8px; }
    .primary { background: #0e7490; border-color: #0891b2; }
    .panic { background: #dc2626; border-color: #dc2626; margin-bottom: 0; }
  </style>
</head>
<body>
  <h3>AETHER Hygiene Engine</h3>
  <p>Cross-Browser GDPR Autopilot (Chromium &amp; Firefox)</p>
  <button id="popupHealBtn" class="primary" type="button">Sperren jetzt lösen</button>
  <button id="openSidebarBtn" type="button">Side Panel öffnen (Alt+Shift+S)</button>
  <button id="popupPanicBtn" class="panic" type="button">Emergency Panic (Alt+Shift+R)</button>
  <script src="../shared/browser-compat.js"></script>
  <script src="popup.js"></script>
</body>
</html>
`;

  const popupJs = `document.addEventListener('DOMContentLoaded', () => {
  const compat = globalThis.AetherBrowser;
  document.getElementById('popupHealBtn')?.addEventListener('click', async () => {
    if (compat) await compat.sendMessage({ type: 'AETHER_FORCE_HEAL_TAB' });
  });
  document.getElementById('openSidebarBtn')?.addEventListener('click', () => {
    if (compat) void compat.openSidebarOrPanel();
  });
  document.getElementById('popupPanicBtn')?.addEventListener('click', () => {
    if (compat) void compat.sendMessage({ type: 'AETHER_PANIC' });
  });
});
`;

  const baselineRules: ExportedDnrRule[] = [
    normalizeDnrRuleForExport(
      {
        id: 1,
        priority: 1,
        action: { type: 'block' },
        condition: {
          urlFilter: '||adtech-nexus.com^',
          resourceTypes: ['script', 'xmlhttprequest'],
        },
      },
      safeDomains
    ),
    normalizeDnrRuleForExport(
      {
        id: 2,
        priority: 2,
        action: {
          type: 'redirect',
          redirect: {
            transform: { queryTransform: { removeParams: ['utm_source', 'fbclid', 'gclid'] } },
          },
        },
        condition: {
          urlFilter: '|http',
          resourceTypes: ['main_frame', 'sub_frame', 'xmlhttprequest'],
        },
      },
      safeDomains
    ),
  ];

  const enabledDynamicRules: ExportedDnrRule[] = dynamicRules
    .filter((r) => r.enabled)
    .map((r) => normalizeDnrRuleForExport(r, safeDomains));

  const pausedDynamicRules: ExportedDnrRule[] = dynamicRules
    .filter((r) => !r.enabled)
    .map((r) => normalizeDnrRuleForExport(r, safeDomains));

  const activeRulesPayload = [...baselineRules, ...enabledDynamicRules];
  const privacySignalRules = buildPrivacySignalDnrRules(safeDomains, { adpcEnabled });

  return [
    {
      path: 'manifest.json',
      description:
        targetBrowser === 'firefox'
          ? isDe
            ? 'Firefox WebExtension Manifest (sidebar_action, gecko ID, background.scripts, DNR + webRequest Fallback)'
            : 'Firefox WebExtension manifest (sidebar_action, gecko ID, background.scripts, DNR + webRequest fallback)'
          : isDe
            ? 'Chromium Manifest V3 Konfigurationsdatei (CSP-konform, browsingData, cookies, world: MAIN, 2 DNR-Regelsets)'
            : 'Chromium Manifest V3 configuration file (strict CSP, browsingData, cookies, world: MAIN, 2 DNR rulesets)',
      content: JSON.stringify(manifestJson, null, 2),
    },
    {
      path: 'manifest.firefox.json',
      description: isDe
        ? 'Firefox-Referenzmanifest (für direktes Laden über about:debugging oder aether-firefox-extension.zip)'
        : 'Firefox reference manifest (for about:debugging or aether-firefox-extension.zip)',
      content: JSON.stringify(firefoxManifestJson, null, 2),
    },
    {
      path: 'shared/browser-compat.js',
      description: isDe
        ? 'Cross-Browser-Abstraktionsschicht (browser ?? chrome, Promise/Callback, Firefox browsingData/cookies & sidebarAction)'
        : 'Cross-Browser abstraction layer (browser ?? chrome, Promise/Callback, Firefox browsingData/cookies & sidebarAction)',
      content: browserCompatJs,
    },
    {
      path: '_locales/de/messages.json',
      description: isDe ? 'Deutsche i18n-Lokalisierung (Standard)' : 'German i18n localization (default)',
      content: JSON.stringify(deMessages, null, 2),
    },
    {
      path: '_locales/en/messages.json',
      description: isDe ? 'Englische i18n-Lokalisierung' : 'English i18n localization',
      content: JSON.stringify(enMessages, null, 2),
    },
    {
      path: 'background/service-worker.js',
      description: isDe
        ? 'Cross-Browser MAPE-K Hintergrunddienst (Auto-Heal, Ephemeral Same-Site Auto-Purge, webRequest-Fallback & SHA-256)'
        : 'Cross-Browser MAPE-K background service (Auto-Heal, Ephemeral Same-Site Auto-Purge, webRequest fallback & SHA-256)',
      content: serviceWorkerJs,
    },
    {
      path: 'content_scripts/privacy_signals_main.js',
      description: isDe
        ? 'document_start Signal: navigator.globalPrivacyControl = true (DSGVO Art. 21 Abs. 5)'
        : 'document_start signal: navigator.globalPrivacyControl = true (GDPR Art. 21(5))',
      content: privacySignalsMainJs,
    },
    {
      path: 'content_scripts/consent_autopilot.js',
      description: isDe
        ? 'Strict-CSP Consent Autopilot (CMP-Erkennung, CFI, Negative-Guard, Portal Anti-Stall & Scoped Scroll-Repair)'
        : 'Strict-CSP Consent Autopilot (CMP detection, CFI, Negative-Guard, portal anti-stall & scoped scroll repair)',
      content: consentAutopilotContentJs,
    },
    {
      path: 'content/telemetry-agent.js',
      description: isDe
        ? 'Cross-Browser Content-Script für W3C LoAF, JS-Errors und Dirty-Form-Schutz'
        : 'Cross-Browser content script capturing W3C LoAF, JS errors and dirty-form guard',
      content: contentAgentJs,
    },
    {
      path: 'ui/sidepanel.html',
      description: isDe
        ? 'CSP-konformes Side Panel / Firefox Sidebar Cockpit (Runtime-Modus, aktive Maßnahmen, Diagnose, 0 Inline-Skripte)'
        : 'Strict-CSP Side Panel / Firefox Sidebar cockpit (runtime mode, active measures, diagnosis, 0 inline scripts)',
      content: sidepanelHtml,
    },
    {
      path: 'ui/sidepanel.js',
      description: isDe
        ? 'Externes Cross-Browser Side-Panel-Skript (strict CSP)'
        : 'External cross-browser side panel script (strict CSP)',
      content: sidepanelJs,
    },
    {
      path: 'ui/popup.html',
      description: isDe
        ? 'CSP-konformes Schnellzugriff-Popup (Side Panel & Panic)'
        : 'Strict-CSP quick-access popup (Side Panel & Panic)',
      content: popupHtml,
    },
    {
      path: 'ui/popup.js',
      description: isDe
        ? 'Externes Cross-Browser Popup-Skript (strict CSP)'
        : 'External cross-browser popup script (strict CSP)',
      content: popupJs,
    },
    {
      path: 'rules/aether_privacy_signals.json',
      description: isDe
        ? 'DSGVO Art. 21(5) Privacy-Signale (Sec-GPC: 1, optional ADPC) & 3P-only Referer-Hygiene (Anti-Breakage)'
        : 'GDPR Art. 21(5) privacy signals (Sec-GPC: 1, optional ADPC) & 3P-only Referer hygiene (anti-breakage)',
      content: JSON.stringify(privacySignalRules, null, 2),
    },
    {
      path: 'rules/aether_dnr_rules.json',
      description: isDe
        ? 'Ausschließlich aktivierte DNR-Regeln mit Safe-Domain excludedInitiator/RequestDomains'
        : 'Active DNR rules only with Safe-Domain excludedInitiator/RequestDomains',
      content: JSON.stringify(activeRulesPayload, null, 2),
    },
    {
      path: 'rules/aether_dnr_paused_rules.json',
      description: isDe
        ? 'Pausierte/deaktivierte DNR-Regeln (sauber vom aktiven Regelsatz getrennt)'
        : 'Paused/disabled DNR rules cleanly separated from active ruleset',
      content: JSON.stringify(pausedDynamicRules, null, 2),
    },
    {
      path: 'README.md',
      description: isDe
        ? 'Installationshinweise für Firefox (about:debugging) & Chrome/Edge/Brave'
        : 'Installation instructions for Firefox (about:debugging) & Chrome/Edge/Brave',
      content: `# AETHER Cross-Browser Extension (Chromium MV3 & Firefox)\n\n## Installation — Chromium (Chrome / Edge / Brave)\n1. Unzip \`aether-mv3-extension.zip\`\n2. Open \`chrome://extensions\` (or \`edge://extensions\` / \`brave://extensions\`)\n3. Enable Developer Mode and click **"Load unpacked"** on the unzipped folder\n\n## Installation — Firefox (about:debugging)\n1. Unzip \`aether-firefox-extension.zip\` (or replace \`manifest.json\` with \`manifest.firefox.json\`)\n2. Open \`about:debugging#/runtime/this-firefox\`\n3. Click **"Load Temporary Add-on..."** (Temporäres Add-on laden) and select \`manifest.json\`\n\n## GDPR / TDDDG MAPE-K Autopilot & Portal Anti-Breakage\n- Normalized \`browser ?? chrome\` abstraction across storage, DNR / webRequest fallback, \`sidePanel\` / \`sidebarAction\`, and Firefox Container-aware \`browsingData\` / \`cookies\` purge.\n- Sends \`Sec-GPC: 1\` (optional \`ADPC\`) and strips \`Referer\` strictly on third-party requests while preserving First-Party & Same-Site navigation (e.g. subpages / dynamic news sections).\n- Scoped CMP & scroll unlock preserves \`<main>\`, rubric containers, and lazy-load triggers; anti-loop caps reloads to max 1 per 10 min per origin.\n\n## Protected Safe-Domains (Initiator & Request Exclusion)\n${safeDomains.map((d) => `- ${d}`).join('\n')}\n`,
    },
  ];
}

export function buildMv3ExtensionPackageEntries(options?: {
  whitelists?: string[];
  dynamicRules?: DnrRuleRecord[];
  locale?: 'de' | 'en';
  adpcEnabled?: boolean;
  targetBrowser?: ExtensionTargetBrowser;
}): Mv3FileEntry[] {
  const textFiles = generateMv3ExtensionFiles(options);
  const iconEntries: Mv3FileEntry[] = [16, 48, 128].map((size) => ({
    path: `icons/icon${size}.png`,
    description: `Extension PNG Icon (${size}x${size})`,
    content: generateAetherPngBytes(size),
  }));
  return [...textFiles, ...iconEntries];
}

export function buildUncompressedZip(entries: Mv3FileEntry[]): Uint8Array {
  const encoder = new TextEncoder();
  const localParts: Uint8Array[] = [];
  const centralParts: Uint8Array[] = [];
  let offset = 0;

  for (const entry of entries) {
    const nameBytes = encoder.encode(entry.path);
    const dataBytes =
      typeof entry.content === 'string' ? encoder.encode(entry.content) : entry.content;
    const crc = crc32(dataBytes);

    const localHeader = new Uint8Array(30 + nameBytes.length);
    const lv = new DataView(localHeader.buffer);
    lv.setUint32(0, 0x04034b50, true);
    lv.setUint16(4, 20, true);
    lv.setUint16(6, 0, true);
    lv.setUint16(8, 0, true);
    lv.setUint16(10, 0, true);
    lv.setUint16(12, 0, true);
    lv.setUint32(14, crc, true);
    lv.setUint32(18, dataBytes.length, true);
    lv.setUint32(22, dataBytes.length, true);
    lv.setUint16(26, nameBytes.length, true);
    lv.setUint16(28, 0, true);
    localHeader.set(nameBytes, 30);

    localParts.push(localHeader, dataBytes);

    const centralHeader = new Uint8Array(46 + nameBytes.length);
    const cv = new DataView(centralHeader.buffer);
    cv.setUint32(0, 0x02014b50, true);
    cv.setUint16(4, 20, true);
    cv.setUint16(6, 20, true);
    cv.setUint16(8, 0, true);
    cv.setUint16(10, 0, true);
    cv.setUint16(12, 0, true);
    cv.setUint16(14, 0, true);
    cv.setUint32(16, crc, true);
    cv.setUint32(20, dataBytes.length, true);
    cv.setUint32(24, dataBytes.length, true);
    cv.setUint16(28, nameBytes.length, true);
    cv.setUint16(30, 0, true);
    cv.setUint16(32, 0, true);
    cv.setUint16(34, 0, true);
    cv.setUint16(36, 0, true);
    cv.setUint32(38, 0, true);
    cv.setUint32(42, offset, true);
    centralHeader.set(nameBytes, 46);

    centralParts.push(centralHeader);
    offset += localHeader.length + dataBytes.length;
  }

  const centralSize = centralParts.reduce((s, p) => s + p.length, 0);
  const eocd = new Uint8Array(22);
  const ev = new DataView(eocd.buffer);
  ev.setUint32(0, 0x06054b50, true);
  ev.setUint16(4, 0, true);
  ev.setUint16(6, 0, true);
  ev.setUint16(8, entries.length, true);
  ev.setUint16(10, entries.length, true);
  ev.setUint32(12, centralSize, true);
  ev.setUint32(16, offset, true);
  ev.setUint16(20, 0, true);

  const totalSize = offset + centralSize + eocd.length;
  const out = new Uint8Array(totalSize);
  let cursor = 0;
  for (const p of localParts) {
    out.set(p, cursor);
    cursor += p.length;
  }
  for (const p of centralParts) {
    out.set(p, cursor);
    cursor += p.length;
  }
  out.set(eocd, cursor);
  return out;
}
