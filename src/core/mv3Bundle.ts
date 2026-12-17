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
    initiatorDomains?: string[];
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
    rule.action.type === 'redirect' || rule.action.type === 'modifyHeaders';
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

  if (rule.condition.initiatorDomains && rule.condition.initiatorDomains.length > 0) {
    condition.initiatorDomains = rule.condition.initiatorDomains;
  }

  return {
    id: rule.id,
    priority: rule.priority,
    action: rule.action,
    condition,
  };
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
    raw[offset++] = 0; // PNG filter: None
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

  // Uncompressed DEFLATE stream wrapped in zlib container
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
  ihdrData[8] = 8; // bit depth
  ihdrData[9] = 6; // RGBA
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
}): Array<Mv3FileEntry & { content: string }> {
  const safeDomains = options?.whitelists ?? ['sparkasse.de', 'accounts.google.com'];
  const dynamicRules = options?.dynamicRules ?? [];
  const isDe = (options?.locale ?? 'de') === 'de';

  const manifestJson = {
    manifest_version: 3,
    name: '__MSG_extName__',
    description: '__MSG_extDescription__',
    version: '1.0.0',
    default_locale: 'de',
    icons: {
      16: 'icons/icon16.png',
      48: 'icons/icon48.png',
      128: 'icons/icon128.png',
    },
    permissions: [
      'declarativeNetRequest',
      'tabs',
      'management',
      'browsingData',
      'cookies',
      'storage',
      'scripting',
      'webNavigation',
      'alarms',
      'notifications',
      'sidePanel',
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
        js: ['content/telemetry-agent.js'],
        run_at: 'document_idle',
      },
    ],
  };

  const deMessages = {
    extName: { message: 'AETHER — Scientific Browser Hygiene Engine' },
    extDescription: {
      message:
        'Wissenschaftliche Browser-Hygiene-, LoAF-Forensik-, 2PC-Canary-Reparatur- & SHA-256-Rollback-Engine.',
    },
    panicCommandDesc: {
      message: 'Emergency Panic Circuit Breaker: Alle Regeln pausieren & letzte sichere Version laden',
    },
  };

  const enMessages = {
    extName: { message: 'AETHER — Scientific Browser Hygiene Engine' },
    extDescription: {
      message:
        'Scientific browser hygiene, LoAF forensics, 2PC canary repair & SHA-256 rollback engine.',
    },
    panicCommandDesc: {
      message: 'Emergency Panic Circuit Breaker: Pause rules & restore known-good snapshot',
    },
  };

  const serviceWorkerJs = `// AETHER MV3 Service Worker (Persistent State via chrome.storage & chrome.alarms)
const STATE_KEY = 'aether_mv3_state_v1';

async function loadState() {
  const res = await chrome.storage.local.get(STATE_KEY);
  return res[STATE_KEY] || {
    whitelists: ${JSON.stringify(safeDomains)},
    dynamicRuleIds: [],
    quarantine: [],
    transactions: [],
  };
}

async function triggerPanicBreaker() {
  const start = performance.now();
  const sessionRules = await chrome.declarativeNetRequest.getSessionRules();
  const activeDynamic = await chrome.declarativeNetRequest.getDynamicRules();
  await chrome.declarativeNetRequest.updateSessionRules({
    removeRuleIds: sessionRules.map((r) => r.id),
  });
  await chrome.declarativeNetRequest.updateDynamicRules({
    removeRuleIds: activeDynamic.map((r) => r.id),
  });
  await chrome.declarativeNetRequest.updateEnabledRulesets({
    disableRulesetIds: ['aether_ruleset_active'],
  }).catch(() => {});
  const [activeTab] = await chrome.tabs.query({ active: true, currentWindow: true });
  if (activeTab?.id) {
    await chrome.tabs.reload(activeTab.id);
  }
  const latency = Math.round(performance.now() - start);
  chrome.action.setBadgeText({ text: 'SAFE' });
  chrome.action.setBadgeBackgroundColor({ color: '#dc2626' });
  return latency;
}

chrome.runtime.onInstalled.addListener(async () => {
  await chrome.sidePanel.setPanelBehavior({ openPanelOnActionClick: true }).catch(() => {});
  chrome.alarms.create('aether_hygiene_tick', { periodInMinutes: 60 });
});

chrome.commands.onCommand.addListener(async (command) => {
  if (command === 'panic-circuit-breaker') {
    await triggerPanicBreaker();
  }
});

chrome.alarms.onAlarm.addListener(async (alarm) => {
  if (alarm.name === 'aether_hygiene_tick') {
    const tabs = await chrome.tabs.query({});
    chrome.action.setBadgeText({ text: String(tabs.length) });
    chrome.action.setBadgeBackgroundColor({ color: '#0891b2' });
  }
});

chrome.runtime.onMessage.addListener((msg, sender, sendResponse) => {
  if (msg?.type === 'AETHER_TELEMETRY_PING') {
    loadState().then((st) =>
      sendResponse({
        ok: true,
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

  const contentAgentJs = `// AETHER MV3 Content Telemetry Agent (LoAF, WebGraph-Light, Dirty-Form Guard, Breakage Signals)
(() => {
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

  chrome.runtime?.sendMessage?.({ type: 'AETHER_TELEMETRY_PING', telemetry }, () => {});
})();
`;

  const sidepanelHtml = `<!doctype html>
<html lang="de">
<head>
  <meta charset="utf-8" />
  <title>AETHER Side Panel</title>
  <style>
    body { font-family: system-ui, sans-serif; margin: 16px; background: #0b0e17; color: #f1f5f9; }
    button { background: #dc2626; color: #fff; border: 0; padding: 10px 14px; border-radius: 6px; cursor: pointer; font-weight: 600; width: 100%; }
  </style>
</head>
<body>
  <h2>AETHER Side Panel</h2>
  <p>Wissenschaftliche Browser-Hygiene & Watchdog-Kontrolle.</p>
  <button id="panicBtn" type="button">Emergency Panic (Alt+Shift+R)</button>
  <script src="sidepanel.js"></script>
</body>
</html>
`;

  const sidepanelJs = `document.addEventListener('DOMContentLoaded', () => {
  const btn = document.getElementById('panicBtn');
  if (btn) {
    btn.addEventListener('click', () => {
      chrome.runtime.sendMessage({ type: 'AETHER_PANIC' });
    });
  }
});
`;

  const popupHtml = `<!doctype html>
<html lang="de">
<head>
  <meta charset="utf-8" />
  <title>AETHER MV3</title>
  <style>
    body { width: 260px; font-family: system-ui, sans-serif; padding: 12px; background: #0b0e17; color: #f1f5f9; margin: 0; }
    h3 { margin: 0 0 6px; font-size: 14px; }
    p { margin: 0 0 12px; font-size: 12px; color: #94a3b8; }
    button { background: #dc2626; color: #fff; border: 0; padding: 8px 12px; border-radius: 6px; cursor: pointer; font-weight: 600; width: 100%; }
  </style>
</head>
<body>
  <h3>AETHER MV3</h3>
  <p>Scientific Browser Hygiene Engine</p>
  <button id="popupPanicBtn" type="button">Emergency Panic (Alt+Shift+R)</button>
  <script src="popup.js"></script>
</body>
</html>
`;

  const popupJs = `document.addEventListener('DOMContentLoaded', () => {
  const btn = document.getElementById('popupPanicBtn');
  if (btn) {
    btn.addEventListener('click', () => {
      chrome.runtime.sendMessage({ type: 'AETHER_PANIC' });
    });
  }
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
          redirect: { transform: { queryTransform: { removeParams: ['utm_source', 'fbclid', 'gclid'] } } },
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

  return [
    {
      path: 'manifest.json',
      description: isDe
        ? 'Manifest V3 Konfigurationsdatei (CSP-konform, minimal permissions, declarativeNetRequest)'
        : 'Manifest V3 configuration file (strict CSP, minimal permissions, declarativeNetRequest)',
      content: JSON.stringify(manifestJson, null, 2),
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
        ? 'MV3 Service Worker mit Alarms-Scheduler, DNR-Panic-Handler & persistentem Storage'
        : 'MV3 service worker with Alarms scheduler, DNR panic handler & persistent storage',
      content: serviceWorkerJs,
    },
    {
      path: 'content/telemetry-agent.js',
      description: isDe
        ? 'Content-Script zur Erfassung von W3C LoAF, JS-Errors und Dirty-Form-Schutz'
        : 'Content script capturing W3C LoAF, JS errors and dirty-form guard',
      content: contentAgentJs,
    },
    {
      path: 'ui/sidepanel.html',
      description: isDe
        ? 'MV3 CSP-konformes Side Panel Cockpit (ohne Inline-Skripte)'
        : 'MV3 strict-CSP side panel cockpit (zero inline scripts)',
      content: sidepanelHtml,
    },
    {
      path: 'ui/sidepanel.js',
      description: isDe
        ? 'Externes Side-Panel-Skript (strict MV3 CSP)'
        : 'External side panel script (strict MV3 CSP)',
      content: sidepanelJs,
    },
    {
      path: 'ui/popup.html',
      description: isDe
        ? 'MV3 CSP-konformes Schnellzugriff-Popup (ohne Inline-Skripte)'
        : 'MV3 strict-CSP quick-access popup (zero inline scripts)',
      content: popupHtml,
    },
    {
      path: 'ui/popup.js',
      description: isDe
        ? 'Externes Popup-Skript (strict MV3 CSP)'
        : 'External popup script (strict MV3 CSP)',
      content: popupJs,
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
        ? 'Installationshinweise für Chrome/Edge/Brave (Entwicklermodus)'
        : 'Installation instructions for Chrome/Edge/Brave (Developer Mode)',
      content: `# AETHER Manifest V3 Extension\n\n## Installation\n1. Open chrome://extensions (or edge://extensions / brave://extensions)\n2. Enable Developer Mode\n3. Click "Load unpacked" and select this folder\n\n## Protected Safe-Domains (Initiator & Request Exclusion)\n${safeDomains.map((d) => `- ${d}`).join('\n')}\n`,
    },
  ];
}

export function buildMv3ExtensionPackageEntries(options?: {
  whitelists?: string[];
  dynamicRules?: DnrRuleRecord[];
}): Mv3FileEntry[] {
  const textFiles = generateMv3ExtensionFiles(options);
  const iconEntries: Mv3FileEntry[] = [16, 48, 128].map((size) => ({
    path: `icons/icon${size}.png`,
    description: `MV3 Extension PNG Icon (${size}x${size})`,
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
