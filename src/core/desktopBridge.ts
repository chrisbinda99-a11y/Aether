export interface DesktopStatusPayload {
  isDesktop: boolean;
  isMsixPackaged: boolean;
  autostartEnabled: boolean;
  autostartBlockedByWindows: boolean;
  startMinimized: boolean;
  minimizeToTrayOnClose: boolean;
  panicActive: boolean;
  trayAvailable: boolean;
  appVersion: string;
  pendingCommands?: string[];
}

export interface DesktopSettingsPatch {
  autostartEnabled?: boolean;
  startMinimized?: boolean;
  minimizeToTrayOnClose?: boolean;
  panicActive?: boolean;
}

export const DESKTOP_PREFS_STORAGE_KEY = 'aether_desktop_prefs_v1';

export const DEFAULT_DESKTOP_STATUS: DesktopStatusPayload = {
  isDesktop: false,
  isMsixPackaged: false,
  autostartEnabled: false,
  autostartBlockedByWindows: false,
  startMinimized: false,
  minimizeToTrayOnClose: true,
  panicActive: false,
  trayAvailable: false,
  appVersion: '1.1.0',
  pendingCommands: [],
};

/**
 * Validates that a bridge token consists solely of 64 lowercase/uppercase hex chars
 * emitted by Python `secrets.token_hex(32)` in the `<meta name="aether-desktop-token">` tag.
 */
export function isValidDesktopBridgeToken(token: string | null | undefined): token is string {
  if (typeof token !== 'string') return false;
  return /^[a-f0-9]{64}$/i.test(token.trim());
}

export function readDesktopBridgeTokenFromDocument(doc?: Document): string | null {
  const targetDoc = doc ?? (typeof document !== 'undefined' ? document : undefined);
  if (!targetDoc) return null;
  const meta = targetDoc.querySelector('meta[name="aether-desktop-token"]');
  const content = meta?.getAttribute('content')?.trim() ?? null;
  return isValidDesktopBridgeToken(content) ? content : null;
}

export function isLoopbackDesktopOrigin(locationLike?: {
  protocol?: string;
  hostname?: string;
}): boolean {
  const loc =
    locationLike ??
    (typeof window !== 'undefined' ? window.location : undefined);
  if (!loc) return false;
  const proto = loc.protocol ?? '';
  const host = (loc.hostname ?? '').toLowerCase();
  return (
    (proto === 'http:' || proto === 'https:') &&
    (host === '127.0.0.1' || host === 'localhost')
  );
}

export function mergeDesktopSettings(
  current: DesktopStatusPayload,
  patch: DesktopSettingsPatch
): DesktopStatusPayload {
  return {
    ...current,
    autostartEnabled:
      typeof patch.autostartEnabled === 'boolean'
        ? patch.autostartEnabled
        : current.autostartEnabled,
    startMinimized:
      typeof patch.startMinimized === 'boolean'
        ? patch.startMinimized
        : current.startMinimized,
    minimizeToTrayOnClose:
      typeof patch.minimizeToTrayOnClose === 'boolean'
        ? patch.minimizeToTrayOnClose
        : current.minimizeToTrayOnClose,
    panicActive:
      typeof patch.panicActive === 'boolean' ? patch.panicActive : current.panicActive,
  };
}

export function loadLocalDesktopPreferences(): DesktopSettingsPatch {
  if (typeof window === 'undefined') return {};
  try {
    const raw = window.localStorage.getItem(DESKTOP_PREFS_STORAGE_KEY);
    if (!raw) return {};
    const parsed = JSON.parse(raw) as DesktopSettingsPatch;
    return {
      autostartEnabled:
        typeof parsed.autostartEnabled === 'boolean' ? parsed.autostartEnabled : undefined,
      startMinimized:
        typeof parsed.startMinimized === 'boolean' ? parsed.startMinimized : undefined,
      minimizeToTrayOnClose:
        typeof parsed.minimizeToTrayOnClose === 'boolean'
          ? parsed.minimizeToTrayOnClose
          : undefined,
      panicActive: typeof parsed.panicActive === 'boolean' ? parsed.panicActive : undefined,
    };
  } catch {
    return {};
  }
}

export function saveLocalDesktopPreferences(patch: DesktopSettingsPatch): void {
  if (typeof window === 'undefined') return;
  try {
    const merged = { ...loadLocalDesktopPreferences(), ...patch };
    window.localStorage.setItem(DESKTOP_PREFS_STORAGE_KEY, JSON.stringify(merged));
  } catch {
    // Ignore storage quota errors
  }
}

export async function fetchDesktopStatus(): Promise<DesktopStatusPayload> {
  const token = readDesktopBridgeTokenFromDocument();
  const saved = loadLocalDesktopPreferences();
  if (!token || !isLoopbackDesktopOrigin()) {
    return mergeDesktopSettings(DEFAULT_DESKTOP_STATUS, saved);
  }

  try {
    const res = await fetch('/api/desktop/status', {
      method: 'GET',
      headers: {
        'X-AETHER-Token': token,
      },
      cache: 'no-store',
    });
    if (!res.ok) {
      return mergeDesktopSettings(DEFAULT_DESKTOP_STATUS, saved);
    }
    const data = (await res.json()) as Partial<DesktopStatusPayload>;
    return {
      ...DEFAULT_DESKTOP_STATUS,
      ...data,
      isDesktop: Boolean(data.isDesktop),
      pendingCommands: Array.isArray(data.pendingCommands) ? data.pendingCommands : [],
    };
  } catch {
    return mergeDesktopSettings(DEFAULT_DESKTOP_STATUS, saved);
  }
}

export async function updateDesktopSettings(
  current: DesktopStatusPayload,
  patch: DesktopSettingsPatch
): Promise<DesktopStatusPayload> {
  saveLocalDesktopPreferences(patch);
  const token = readDesktopBridgeTokenFromDocument();
  if (!token || !current.isDesktop || !isLoopbackDesktopOrigin()) {
    return mergeDesktopSettings(current, patch);
  }

  const res = await fetch('/api/desktop/settings', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      'X-AETHER-Token': token,
    },
    body: JSON.stringify(patch),
  });
  if (!res.ok) {
    throw new Error(`Desktop bridge rejected settings update (${res.status})`);
  }
  const updated = (await res.json()) as Partial<DesktopStatusPayload>;
  return {
    ...current,
    ...updated,
    pendingCommands: Array.isArray(updated.pendingCommands) ? updated.pendingCommands : [],
  };
}

export async function requestDesktopQuit(): Promise<boolean> {
  const token = readDesktopBridgeTokenFromDocument();
  if (!token || !isLoopbackDesktopOrigin()) return false;
  try {
    const res = await fetch('/api/desktop/quit', {
      method: 'POST',
      headers: {
        'X-AETHER-Token': token,
      },
    });
    return res.ok;
  } catch {
    return false;
  }
}
