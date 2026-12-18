import type { EvidenceClassification, FindingCategory, Locale } from './schemas';

export const TRANSLATIONS = {
  de: {
    brand: 'AETHER',
    subtitle: 'Scientific Browser Hygiene Engine',
    nav: {
      mission: 'Mission Control',
      radar: 'Dependency Radar',
      audit: 'Audit & Deep-Clean',
      consent: 'DSGVO-Autopilot',
      fixes: 'Fixes, Regeln & A/B',
      timemachine: 'Time-Machine',
      selftest: 'Self-Test & Export',
    },
    actions: {
      runAudit: 'Live-Audit starten',
      sidePanel: 'Side Panel',
      panic: 'Not-Aus (Panic)',
      panicResume: 'Panic-Resume (Wiederherstellen)',
      dryRunFix: 'Dry-Run & Fix',
      confirmApply: 'Canary-Phase starten',
      commitNow: 'Jetzt verankern',
      simulateBreakage: 'Breakage simulieren',
      rollback: 'Rollback',
      verifyChain: 'Hash-Kette prüfen',
      runSelfTests: 'Alle Selbsttests starten',
      runBenchmark: 'A/B-Experiment starten',
      exportJson: 'JSON Export',
      exportCsv: 'CSV Export',
      exportMd: 'Markdown Bericht',
    },
    classifications: {
      essential: 'Essentiell',
      mixed: 'Mixed (Duumviri)',
      conditional: 'Konditional',
      redundant_or_broken: 'Redundant / Defekt',
    } as Record<EvidenceClassification, string>,
    categories: {
      loaf: 'LoAF / Main-Thread',
      error: 'Fehler & Retries',
      tracker_fp: 'Tracker & Fingerprinting',
      storage_cookie: 'Cookies & Storage',
      tab_bloat: 'Tab-Hygiene',
      extension: 'Erweiterungen',
      bookmark: 'Lesezeichen',
      bfcache: 'bfcache-Blocker',
    } as Record<FindingCategory, string>,
    status: {
      nominal: 'Nominal',
      canary: 'Canary-Überwachung',
      quarantined: 'Quarantäne',
      protected: 'Safe-Domain geschützt',
      panic: 'Panic-Modus aktiv',
    },
    desktop: {
      sectionTitle: 'Desktop, System-Tray & Windows-11-Autostart',
      sectionSubtitle:
        'Steuert Infobereich-Symbol, Minimieren beim Schließen (X) und Windows-11-Systemstart (HKCU Run / MSIX StartupTask).',
      modeDesktop: 'Windows Desktop-Modus aktiv',
      modeMsix: 'Microsoft Store (MSIX) aktiv',
      modeWeb: 'Web-Vorschau (im Windows-Desktop / Store-Paket live aktiv)',
      trayReady: 'Tray-Icon im Infobereich aktiv',
      trayPreview: 'Tray-Icon im Desktop-Build verfügbar',
      autostartLabel: 'Mit Windows 11 automatisch starten (Autostart)',
      autostartDesc:
        'Startet AETHER automatisch bei der Windows-Anmeldung (ohne Adminrechte via HKCU Run bzw. Store StartupTask).',
      startMinimizedLabel: 'Direkt minimiert im System-Tray starten (--minimized)',
      startMinimizedDesc:
        'Hält das Hauptfenster beim Autostart verborgen und zeigt nur das Tray-Symbol in der Taskleiste.',
      minimizeOnCloseLabel: 'Beim Klick auf Schließen (X) in den System-Tray minimieren',
      minimizeOnCloseDesc:
        'Versteckt das Fenster beim Schließen (X), statt die Hintergrund-Überwachung zu beenden.',
      blockedByWindows:
        'Hinweis: Der Autostart wurde im Windows-11-Task-Manager (Autostart-Apps) manuell deaktiviert und muss dort wieder zugelassen werden.',
      quitButton: 'Vollständig beenden (inkl. Tray-Symbol)',
      quitWebHint: 'Beendet in der Windows-Desktop-App auch den Hintergrunddienst & das Tray-Icon.',
      prefsSavedLocal: 'Einstellung gespeichert',
    },
  },
  en: {
    brand: 'AETHER',
    subtitle: 'Scientific Browser Hygiene Engine',
    nav: {
      mission: 'Mission Control',
      radar: 'Dependency Radar',
      audit: 'Audit & Deep-Clean',
      consent: 'GDPR Autopilot',
      fixes: 'Fixes, Rules & A/B',
      timemachine: 'Time-Machine',
      selftest: 'Self-Test & Export',
    },
    actions: {
      runAudit: 'Run Live Audit',
      sidePanel: 'Side Panel',
      panic: 'Emergency Panic',
      panicResume: 'Panic-Resume (Restore State)',
      dryRunFix: 'Dry-Run & Fix',
      confirmApply: 'Start Canary Trial',
      commitNow: 'Commit Rule',
      simulateBreakage: 'Simulate Breakage',
      rollback: 'Rollback',
      verifyChain: 'Verify Hash Chain',
      runSelfTests: 'Run All Self-Tests',
      runBenchmark: 'Run A/B Experiment',
      exportJson: 'JSON Export',
      exportCsv: 'CSV Export',
      exportMd: 'Markdown Report',
    },
    classifications: {
      essential: 'Essential',
      mixed: 'Mixed (Duumviri)',
      conditional: 'Conditional',
      redundant_or_broken: 'Redundant / Broken',
    } as Record<EvidenceClassification, string>,
    categories: {
      loaf: 'LoAF / Main-Thread',
      error: 'Errors & Retries',
      tracker_fp: 'Trackers & Fingerprinting',
      storage_cookie: 'Cookies & Storage',
      tab_bloat: 'Tab Hygiene',
      extension: 'Extensions',
      bookmark: 'Bookmarks',
      bfcache: 'bfcache Blockers',
    } as Record<FindingCategory, string>,
    status: {
      nominal: 'Nominal',
      canary: 'Canary Monitoring',
      quarantined: 'Quarantined',
      protected: 'Safe-Domain Protected',
      panic: 'Panic Mode Active',
    },
    desktop: {
      sectionTitle: 'Desktop, System Tray & Windows 11 Autostart',
      sectionSubtitle:
        'Configures taskbar notification tray icon, minimize-to-tray on close (X), and Windows 11 autostart (HKCU Run / MSIX StartupTask).',
      modeDesktop: 'Windows Desktop Mode Active',
      modeMsix: 'Microsoft Store (MSIX) Active',
      modeWeb: 'Web Preview (live inside Windows Desktop / Store app)',
      trayReady: 'System Tray Icon Active',
      trayPreview: 'Tray Icon Available in Desktop Build',
      autostartLabel: 'Start automatically with Windows 11 (Autostart)',
      autostartDesc:
        'Launches AETHER automatically at Windows sign-in (standard user HKCU Run or MSIX StartupTask).',
      startMinimizedLabel: 'Start minimized in System Tray (--minimized)',
      startMinimizedDesc:
        'Keeps the main window hidden on autostart and displays only the taskbar tray icon.',
      minimizeOnCloseLabel: 'Minimize to System Tray when clicking Close (X)',
      minimizeOnCloseDesc:
        'Hides the window to the notification area on Close (X) instead of terminating background monitoring.',
      blockedByWindows:
        'Notice: Autostart is currently disabled by Windows 11 Task Manager (Startup Apps) and must be re-enabled there.',
      quitButton: 'Quit Completely (incl. Tray Icon)',
      quitWebHint: 'In the Windows Desktop app, terminates the background server and removes the tray icon.',
      prefsSavedLocal: 'Preference saved',
    },
  },
} as const;

export function getT(locale: Locale) {
  return TRANSLATIONS[locale];
}
