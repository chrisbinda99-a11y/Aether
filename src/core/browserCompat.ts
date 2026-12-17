import type { BrowserRuntimeMode } from './schemas';
import { normalizeOriginHost } from './safeDomains';

export type ExtensionTargetBrowser = 'chromium' | 'firefox';

export const FIREFOX_GECKO_EXTENSION_ID = '{a7e4f8c0-9b2d-4c3e-8f1a-0d5e6b7c8a91}';

export interface MinimalExtensionEnv {
  browser?: Record<string, any>;
  chrome?: Record<string, any>;
  navigator?: { userAgent?: string };
  InstallTrigger?: unknown;
}

/**
 * Detects whether code executes in Firefox WebExtension, Chromium MV3, or Web Lab preview.
 */
export function detectBrowserRuntimeMode(env?: MinimalExtensionEnv): BrowserRuntimeMode {
  const root: MinimalExtensionEnv = env ?? (typeof globalThis !== 'undefined' ? (globalThis as any) : {});
  const ua = (root.navigator?.userAgent ?? '').toLowerCase();
  const hasFirefoxApi = Boolean(
    root.browser?.sidebarAction ||
      root.browser?.runtime?.getBrowserInfo ||
      typeof root.InstallTrigger !== 'undefined' ||
      ua.includes('firefox')
  );
  if (hasFirefoxApi) {
    return 'firefox';
  }
  const hasChromiumExtensionApi = Boolean(
    root.chrome?.runtime?.id || root.chrome?.sidePanel || root.browser?.runtime?.id
  );
  if (hasChromiumExtensionApi) {
    return 'chromium-mv3';
  }
  return 'web-lab';
}

export function resolveExtensionNamespace(env?: MinimalExtensionEnv): Record<string, any> | null {
  const root: MinimalExtensionEnv = env ?? (typeof globalThis !== 'undefined' ? (globalThis as any) : {});
  return root.browser ?? root.chrome ?? null;
}

/**
 * Normalizes both Promise-returning (Firefox `browser.*`, modern Chrome) and callback-based (`chrome.*`) APIs.
 */
export function invokeExtensionApi<T = unknown>(
  namespaceObj: Record<string, any> | null | undefined,
  methodName: string,
  rootEnv?: MinimalExtensionEnv,
  ...args: unknown[]
): Promise<T> {
  return new Promise<T>((resolve, reject) => {
    if (!namespaceObj || typeof namespaceObj[methodName] !== 'function') {
      reject(new Error(`Extension API unavailable: ${methodName}`));
      return;
    }

    let settled = false;
    const nsRoot = resolveExtensionNamespace(rootEnv);

    const callback = (result: T) => {
      if (settled) return;
      settled = true;
      const lastError = nsRoot?.runtime?.lastError;
      if (lastError) {
        reject(new Error(lastError.message || String(lastError)));
        return;
      }
      resolve(result);
    };

    try {
      const maybePromise = namespaceObj[methodName](...args, callback);
      if (maybePromise && typeof maybePromise.then === 'function') {
        maybePromise.then(
          (val: T) => {
            if (!settled) {
              settled = true;
              resolve(val);
            }
          },
          (err: unknown) => {
            if (!settled) {
              settled = true;
              reject(err instanceof Error ? err : new Error(String(err)));
            }
          }
        );
      }
    } catch (err) {
      // Some strict Promise implementations throw when passed an extra trailing callback argument.
      try {
        const retryPromise = namespaceObj[methodName](...args);
        if (retryPromise && typeof retryPromise.then === 'function') {
          retryPromise.then(
            (val: T) => {
              if (!settled) {
                settled = true;
                resolve(val);
              }
            },
            (err2: unknown) => {
              if (!settled) {
                settled = true;
                reject(err2 instanceof Error ? err2 : new Error(String(err2)));
              }
            }
          );
          return;
        }
        if (!settled) {
          settled = true;
          resolve(retryPromise as T);
        }
      } catch (errFinal) {
        if (!settled) {
          settled = true;
          reject(errFinal instanceof Error ? errFinal : err instanceof Error ? err : new Error(String(errFinal)));
        }
      }
    }
  });
}

/**
 * Extracts registrable site root so `pnp.de`, `www.pnp.de`, and `id.pnp.de` are treated as same-site.
 */
export function getRegistrableSite(hostInput: string): string {
  const host = normalizeOriginHost(hostInput);
  if (!host) return '';
  if (host === 'localhost' || /^\d+\.\d+\.\d+\.\d+$/.test(host)) return host;
  const parts = host.split('.').filter(Boolean);
  if (parts.length <= 2) return host;
  const secondLast = parts[parts.length - 2];
  const multiPartSlds = new Set(['co', 'org', 'gov', 'ac', 'net', 'edu', 'example']);
  if (multiPartSlds.has(secondLast) && parts.length >= 3) {
    return parts.slice(-3).join('.');
  }
  return parts.slice(-2).join('.');
}

export function isSameSiteHost(hostA: string, hostB: string): boolean {
  const siteA = getRegistrableSite(hostA);
  const siteB = getRegistrableSite(hostB);
  return Boolean(siteA && siteB && siteA === siteB);
}

export async function purgeOriginCrossBrowser(params: {
  originHost: string;
  originUrl?: string;
  cookieStoreId?: string;
  env?: MinimalExtensionEnv;
}): Promise<{
  runtimeMode: BrowserRuntimeMode;
  browsingDataRemoved: boolean;
  cookiesRemovedCount: number;
  method: 'chromium-origins' | 'firefox-hostnames' | 'cookies-fallback' | 'none';
}> {
  const runtimeMode = detectBrowserRuntimeMode(params.env);
  const api = resolveExtensionNamespace(params.env);
  const host = normalizeOriginHost(params.originHost);
  const originUrl = params.originUrl || `https://${host}`;

  let browsingDataRemoved = false;
  let method: 'chromium-origins' | 'firefox-hostnames' | 'cookies-fallback' | 'none' = 'none';

  if (api?.browsingData && typeof api.browsingData.remove === 'function') {
    if (runtimeMode === 'firefox') {
      try {
        await invokeExtensionApi(
          api.browsingData,
          'remove',
          params.env,
          { hostnames: [host] },
          {
            cookies: true,
            localStorage: true,
            indexedDB: true,
            cache: true,
            serviceWorkers: true,
          }
        );
        browsingDataRemoved = true;
        method = 'firefox-hostnames';
      } catch {
        // Fallback without optional keys if Firefox version restricts specific flags
        try {
          await invokeExtensionApi(
            api.browsingData,
            'remove',
            params.env,
            { hostnames: [host] },
            { cookies: true, localStorage: true, cache: true }
          );
          browsingDataRemoved = true;
          method = 'firefox-hostnames';
        } catch {
          browsingDataRemoved = false;
        }
      }
    } else {
      try {
        await invokeExtensionApi(
          api.browsingData,
          'remove',
          params.env,
          { origins: [originUrl] },
          {
            cookies: true,
            localStorage: true,
            indexedDB: true,
            cacheStorage: true,
            serviceWorkers: true,
          }
        );
        browsingDataRemoved = true;
        method = 'chromium-origins';
      } catch {
        // Fallback to hostnames form if browser rejects `origins` or `cacheStorage`
        try {
          await invokeExtensionApi(
            api.browsingData,
            'remove',
            params.env,
            { hostnames: [host] },
            { cookies: true, localStorage: true, cache: true }
          );
          browsingDataRemoved = true;
          method = 'firefox-hostnames';
        } catch {
          browsingDataRemoved = false;
        }
      }
    }
  }

  let cookiesRemovedCount = 0;
  if (api?.cookies && typeof api.cookies.getAll === 'function' && typeof api.cookies.remove === 'function') {
    try {
      const query: Record<string, unknown> = { domain: host };
      if (params.cookieStoreId) {
        query.storeId = params.cookieStoreId;
      }
      const list = (await invokeExtensionApi<Array<{ name: string; domain: string; path?: string; secure?: boolean; storeId?: string }>>(
        api.cookies,
        'getAll',
        params.env,
        query
      )) ?? [];

      for (const c of list) {
        const cleanDomain = (c.domain || host).replace(/^\./, '');
        const cookieUrl = `${c.secure ? 'https' : 'http'}://${cleanDomain}${c.path || '/'}`;
        const removeDetails: Record<string, unknown> = {
          url: cookieUrl,
          name: c.name,
        };
        if (c.storeId || params.cookieStoreId) {
          removeDetails.storeId = c.storeId ?? params.cookieStoreId;
        }
        try {
          await invokeExtensionApi(api.cookies, 'remove', params.env, removeDetails);
          cookiesRemovedCount += 1;
        } catch {
          // Ignore individual non-removable cookies
        }
      }
      if (!browsingDataRemoved && cookiesRemovedCount > 0) {
        method = 'cookies-fallback';
      }
    } catch {
      // Non-fatal cookie sweep failure
    }
  }

  return {
    runtimeMode,
    browsingDataRemoved,
    cookiesRemovedCount,
    method,
  };
}

export async function safeDnrRuleUpdate(params: {
  env?: MinimalExtensionEnv;
  addRules?: unknown[];
  removeRuleIds?: number[];
}): Promise<{ applied: boolean; fallbackRequired: boolean }> {
  const api = resolveExtensionNamespace(params.env);
  const dnr = api?.declarativeNetRequest;
  if (!dnr || typeof dnr.updateDynamicRules !== 'function') {
    return { applied: false, fallbackRequired: true };
  }
  try {
    await invokeExtensionApi(dnr, 'updateDynamicRules', params.env, {
      ...(params.removeRuleIds && params.removeRuleIds.length > 0
        ? { removeRuleIds: params.removeRuleIds }
        : {}),
      ...(params.addRules && params.addRules.length > 0 ? { addRules: params.addRules } : {}),
    });
    return { applied: true, fallbackRequired: false };
  } catch {
    return { applied: false, fallbackRequired: true };
  }
}

export async function openCrossBrowserSidePanel(params: {
  env?: MinimalExtensionEnv;
  windowId?: number;
}): Promise<'chromium-sidePanel' | 'firefox-sidebarAction' | 'tab-fallback' | 'unavailable'> {
  const api = resolveExtensionNamespace(params.env);
  if (!api) return 'unavailable';

  let targetWindowId = params.windowId;
  if (targetWindowId == null && api.tabs && typeof api.tabs.query === 'function') {
    try {
      const tabs = (await invokeExtensionApi<Array<{ windowId?: number }>>(
        api.tabs,
        'query',
        params.env,
        { active: true, currentWindow: true }
      )) ?? [];
      if (tabs[0]?.windowId != null) {
        targetWindowId = tabs[0].windowId;
      }
    } catch {
      // Ignore query failure
    }
  }

  if (api.sidePanel && typeof api.sidePanel.open === 'function') {
    try {
      await invokeExtensionApi(
        api.sidePanel,
        'open',
        params.env,
        targetWindowId != null ? { windowId: targetWindowId } : {}
      );
      return 'chromium-sidePanel';
    } catch {
      // Fall through to sidebarAction / tab fallback
    }
  }

  if (api.sidebarAction) {
    if (typeof api.sidebarAction.open === 'function') {
      try {
        await invokeExtensionApi(api.sidebarAction, 'open', params.env);
        return 'firefox-sidebarAction';
      } catch {
        // Fall through
      }
    }
    if (typeof api.sidebarAction.toggle === 'function') {
      try {
        await invokeExtensionApi(api.sidebarAction, 'toggle', params.env);
        return 'firefox-sidebarAction';
      } catch {
        // Fall through
      }
    }
  }

  if (api.tabs && typeof api.tabs.create === 'function' && api.runtime?.getURL) {
    try {
      await invokeExtensionApi(api.tabs, 'create', params.env, {
        url: api.runtime.getURL('ui/sidepanel.html'),
      });
      return 'tab-fallback';
    } catch {
      return 'unavailable';
    }
  }

  return 'unavailable';
}

/**
 * Generates strict-CSP, dual-mode (ES module side-effect & classic script) `shared/browser-compat.js`
 * bundled directly inside `aether-mv3-extension.zip` and `aether-firefox-extension.zip`.
 */
export function generateBrowserCompatRuntimeJs(): string {
  return `// AETHER Cross-Browser WebExtension Abstraction Layer (Chromium MV3 + Firefox)
// Zero-PII, Zero-eval, Fail-Safe Promise/Callback-Normalized API Wrapper
(() => {
  const root = typeof globalThis !== 'undefined' ? globalThis : window;
  const api = root.browser || root.chrome || null;
  const recentErrors = [];

  function logCompatError(scope, err) {
    try {
      const msg = err && err.message ? err.message : String(err || 'unknown');
      recentErrors.push({ scope: String(scope || 'compat'), message: msg.slice(0, 120), ts: Date.now() });
      if (recentErrors.length > 10) recentErrors.shift();
    } catch {}
  }

  function getRecentErrors() {
    return recentErrors.slice();
  }

  function detectRuntimeMode() {
    try {
      const ua = (root.navigator && root.navigator.userAgent ? root.navigator.userAgent : '').toLowerCase();
      if (
        (root.browser && (root.browser.sidebarAction || root.browser.runtime?.getBrowserInfo)) ||
        typeof root.InstallTrigger !== 'undefined' ||
        ua.includes('firefox')
      ) {
        return 'firefox';
      }
      if (root.chrome?.runtime?.id || root.chrome?.sidePanel || root.browser?.runtime?.id) {
        return 'chromium-mv3';
      }
    } catch (err) {
      logCompatError('detectRuntimeMode', err);
    }
    return 'web-lab';
  }

  function callApi(ns, method, ...args) {
    return new Promise((resolve, reject) => {
      if (!ns || typeof ns[method] !== 'function') {
        reject(new Error('API unavailable: ' + method));
        return;
      }
      let settled = false;
      const cb = (res) => {
        if (settled) return;
        settled = true;
        const err = api?.runtime?.lastError;
        if (err) {
          reject(new Error(err.message || String(err)));
        } else {
          resolve(res);
        }
      };
      try {
        const ret = ns[method](...args, cb);
        if (ret && typeof ret.then === 'function') {
          ret.then(
            (val) => { if (!settled) { settled = true; resolve(val); } },
            (e) => { if (!settled) { settled = true; reject(e); } }
          );
        }
      } catch (err) {
        try {
          const ret2 = ns[method](...args);
          if (ret2 && typeof ret2.then === 'function') {
            ret2.then(
              (val) => { if (!settled) { settled = true; resolve(val); } },
              (e) => { if (!settled) { settled = true; reject(e); } }
            );
          } else if (!settled) {
            settled = true;
            resolve(ret2);
          }
        } catch (err2) {
          if (!settled) {
            settled = true;
            reject(err2 || err);
          }
        }
      }
    });
  }

  function getRegistrableSite(hostInput) {
    const h = String(hostInput || '').toLowerCase().trim().replace(/^www\\./, '');
    if (!h) return '';
    if (h === 'localhost' || /^\\d+\\.\\d+\\.\\d+\\.\\d+$/.test(h)) return h;
    const parts = h.split('.').filter(Boolean);
    if (parts.length <= 2) return h;
    const secondLast = parts[parts.length - 2];
    if (['co', 'org', 'gov', 'ac', 'net', 'edu', 'example'].includes(secondLast) && parts.length >= 3) {
      return parts.slice(-3).join('.');
    }
    return parts.slice(-2).join('.');
  }

  function isSameSiteHost(a, b) {
    const sa = getRegistrableSite(a);
    const sb = getRegistrableSite(b);
    return Boolean(sa && sb && sa === sb);
  }

  async function purgeOrigin(originHost, originUrl, cookieStoreId) {
    const mode = detectRuntimeMode();
    const host = String(originHost || '').toLowerCase().trim();
    const url = originUrl || ('https://' + host);
    let browsingDataOk = false;

    if (api?.browsingData && typeof api.browsingData.remove === 'function') {
      const attempts = mode === 'firefox'
        ? [
            [{ hostnames: [host] }, { cookies: true, localStorage: true, indexedDB: true, cache: true, serviceWorkers: true }],
            [{ hostnames: [host] }, { cookies: true, localStorage: true, cache: true }],
          ]
        : [
            [{ origins: [url] }, { cookies: true, localStorage: true, indexedDB: true, cacheStorage: true, serviceWorkers: true }],
            [{ hostnames: [host] }, { cookies: true, localStorage: true, cache: true }],
          ];
      for (const [opts, types] of attempts) {
        try {
          await callApi(api.browsingData, 'remove', opts, types);
          browsingDataOk = true;
          break;
        } catch (err) {
          logCompatError('browsingData.remove', err);
        }
      }
    }

    let cookiesRemoved = 0;
    if (api?.cookies && typeof api.cookies.getAll === 'function' && typeof api.cookies.remove === 'function') {
      try {
        const query = { domain: host };
        if (cookieStoreId) query.storeId = cookieStoreId;
        const list = (await callApi(api.cookies, 'getAll', query)) || [];
        for (const c of list) {
          const dom = String(c.domain || host).replace(/^\\./, '');
          const cUrl = (c.secure ? 'https://' : 'http://') + dom + (c.path || '/');
          const details = { url: cUrl, name: c.name };
          if (c.storeId || cookieStoreId) details.storeId = c.storeId || cookieStoreId;
          try {
            await callApi(api.cookies, 'remove', details);
            cookiesRemoved += 1;
          } catch (err) {
            logCompatError('cookies.remove', err);
          }
        }
      } catch (err) {
        logCompatError('cookies.getAll', err);
      }
    }

    return { runtimeMode: mode, browsingDataOk, cookiesRemoved };
  }

  async function openSidebarOrPanel(windowId) {
    let resolvedWindowId = windowId;
    if (resolvedWindowId == null && api?.tabs?.query) {
      try {
        const tabs = (await callApi(api.tabs, 'query', { active: true, currentWindow: true })) || [];
        if (tabs[0]?.windowId != null) resolvedWindowId = tabs[0].windowId;
      } catch (err) {
        logCompatError('tabs.query', err);
      }
    }
    if (api?.sidePanel && typeof api.sidePanel.open === 'function') {
      try {
        await callApi(api.sidePanel, 'open', resolvedWindowId != null ? { windowId: resolvedWindowId } : {});
        return 'chromium-sidePanel';
      } catch (err) {
        logCompatError('sidePanel.open', err);
      }
    }
    if (api?.sidebarAction) {
      if (typeof api.sidebarAction.open === 'function') {
        try {
          await callApi(api.sidebarAction, 'open');
          return 'firefox-sidebarAction';
        } catch (err) {
          logCompatError('sidebarAction.open', err);
        }
      }
      if (typeof api.sidebarAction.toggle === 'function') {
        try {
          await callApi(api.sidebarAction, 'toggle');
          return 'firefox-sidebarAction';
        } catch (err) {
          logCompatError('sidebarAction.toggle', err);
        }
      }
    }
    if (api?.tabs && api?.runtime?.getURL) {
      try {
        await callApi(api.tabs, 'create', { url: api.runtime.getURL('ui/sidepanel.html') });
        return 'tab-fallback';
      } catch (err) {
        logCompatError('tabs.create', err);
      }
    }
    return 'unavailable';
  }

  function sendMessage(message) {
    if (!api?.runtime || typeof api.runtime.sendMessage !== 'function') {
      return Promise.resolve(null);
    }
    return callApi(api.runtime, 'sendMessage', message).catch((err) => {
      logCompatError('runtime.sendMessage', err);
      return null;
    });
  }

  function sendTabMessage(tabId, message) {
    if (tabId == null || !api?.tabs || typeof api.tabs.sendMessage !== 'function') {
      return Promise.resolve(null);
    }
    return callApi(api.tabs, 'sendMessage', tabId, message).catch((err) => {
      logCompatError('tabs.sendMessage', err);
      return null;
    });
  }

  root.AetherBrowser = {
    api,
    detectRuntimeMode,
    callApi,
    getRegistrableSite,
    isSameSiteHost,
    purgeOrigin,
    openSidebarOrPanel,
    sendMessage,
    sendTabMessage,
    logCompatError,
    getRecentErrors,
  };
})();
`;
}
