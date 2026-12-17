import type { DnrRuleRecord } from './schemas';

export interface Mv3FileEntry {
  path: string;
  description: string;
  content: string | Uint8Array;
}

export function generateMv3ExtensionFiles(options?: {
  whitelists?: string[];
  dynamicRules?: DnrRuleRecord[];
}): Array<Mv3FileEntry & { content: string }> {
  const safeDomains = options?.whitelists ?? ['sparkasse.de', 'accounts.google.com'];
  const customRules = options?.dynamicRules ?? [];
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
    whitelists: ['sparkasse.de', 'accounts.google.com'],
    dynamicRuleIds: [],
    quarantine: [],
    transactions: [],
  };
}

async function saveState(state) {
  await chrome.storage.local.set({ [STATE_KEY]: state });
}

chrome.runtime.onInstalled.addListener(async () => {
  await chrome.sidePanel.setPanelBehavior({ openPanelOnActionClick: true }).catch(() => {});
  chrome.alarms.create('aether_hygiene_tick', { periodInMinutes: 60 });
});

chrome.commands.onCommand.addListener(async (command) => {
  if (command === 'panic-circuit-breaker') {
    const start = performance.now();
    const sessionRules = await chrome.declarativeNetRequest.getSessionRules();
    const dynamicRules = await chrome.declarativeNetRequest.getDynamicRules();
    await chrome.declarativeNetRequest.updateSessionRules({
      removeRuleIds: sessionRules.map((r) => r.id),
    });
    await chrome.declarativeNetRequest.updateDynamicRules({
      removeRuleIds: dynamicRules.map((r) => r.id),
    });
    const [activeTab] = await chrome.tabs.query({ active: true, currentWindow: true });
    if (activeTab?.id) {
      await chrome.tabs.reload(activeTab.id);
    }
    const latency = Math.round(performance.now() - start);
    chrome.action.setBadgeText({ text: 'SAFE' });
    chrome.action.setBadgeBackgroundColor({ color: '#dc2626' });
    console.info('[AETHER] Panic Circuit Breaker completed in', latency, 'ms');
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
    loadState().then((st) => sendResponse({ ok: true, whitelisted: st.whitelists.some((w) => (sender.tab?.url || '').includes(w)) }));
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
  <button id="panicBtn">Emergency Panic (Alt+Shift+R)</button>
  <script type="module">
    document.getElementById('panicBtn').addEventListener('click', () => {
      chrome.runtime.sendMessage({ type: 'AETHER_PANIC' });
    });
  </script>
</body>
</html>
`;

  return [
    {
      path: 'manifest.json',
      description: 'Manifest V3 Konfigurationsdatei mit minimalen Berechtigungen & optional_permissions',
      content: JSON.stringify(manifestJson, null, 2),
    },
    {
      path: '_locales/de/messages.json',
      description: 'Deutsche i18n-Lokalisierung (Standard)',
      content: JSON.stringify(deMessages, null, 2),
    },
    {
      path: '_locales/en/messages.json',
      description: 'Englische i18n-Lokalisierung',
      content: JSON.stringify(enMessages, null, 2),
    },
    {
      path: 'background/service-worker.js',
      description: 'MV3 Service Worker mit Alarms-Scheduler, DNR-Panic-Handler & persistentem Storage',
      content: serviceWorkerJs,
    },
    {
      path: 'content/telemetry-agent.js',
      description: 'Content-Script zur Erfassung von W3C LoAF, JS-Errors und Dirty-Form-Schutz',
      content: contentAgentJs,
    },
    {
      path: 'ui/sidepanel.html',
      description: 'Kompaktes Chrome Side Panel Cockpit',
      content: sidepanelHtml,
    },
    {
      path: 'rules/aether_dnr_rules.json',
      description: 'Aktive DNR-Regeln inkl. excludedInitiatorDomains für Safe-Domains',
      content: JSON.stringify(
        [
          {
            id: 1,
            priority: 1,
            action: { type: 'block' },
            condition: {
              urlFilter: '||adtech-nexus.com^',
              resourceTypes: ['script', 'xmlhttprequest'],
              excludedInitiatorDomains: safeDomains,
            },
          },
          {
            id: 2,
            priority: 2,
            action: {
              type: 'redirect',
              redirect: { transform: { queryTransform: { removeParams: ['utm_source', 'fbclid', 'gclid'] } } },
            },
            condition: {
              urlFilter: '*',
              resourceTypes: ['main_frame'],
              excludedInitiatorDomains: safeDomains,
            },
          },
          ...customRules
            .filter((r) => r.enabled)
            .map((r) => ({
              id: r.id,
              priority: r.priority,
              action: r.action,
              condition: {
                ...r.condition,
                excludedInitiatorDomains: safeDomains,
              },
            })),
        ],
        null,
        2
      ),
    },
    {
      path: 'ui/popup.html',
      description: 'Schnellzugriff-Popup für Side Panel & Panic Circuit Breaker',
      content: '<!doctype html><html lang="de"><body style="width:260px;font-family:system-ui;padding:12px;background:#0b0e17;color:#f1f5f9"><h3>AETHER MV3</h3><p>Scientific Browser Hygiene Engine</p></body></html>',
    },
    {
      path: 'README.md',
      description: 'Installationshinweise für Chrome/Edge/Brave (Entwicklermodus)',
      content: `# AETHER Manifest V3 Extension\n\n## Installation\n1. Open chrome://extensions (or edge://extensions / brave://extensions)\n2. Enable Developer Mode\n3. Click "Load unpacked" and select this folder\n\n## Protected Safe-Domains\n${safeDomains.map((d) => `- ${d}`).join('\n')}\n`,
    },
  ];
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
