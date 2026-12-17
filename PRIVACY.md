# Datenschutzerklärung / Privacy Policy — AETHER

**Stand:** 2026 · **Version:** 1.1.0  
**Verantwortlich / Herausgeber:** AETHER Open Source Project (MIT License)

---

## 1. Deutsch (Datenschutzerklärung für Microsoft Store & Chrome Web Store)

**AETHER — Scientific Browser Hygiene Engine** arbeitet nach dem **Zero-Telemetry- & Offline-First-Prinzip**:

- **Keine Datenerfassung (Zero Data Collection):** AETHER erhebt, speichert, überträgt oder verkauft keinerlei personenbezogene Daten, Nutzernamen, E-Mail-Adressen, Browserverläufe, IP-Adressen oder Nutzungsstatistiken.
- **100 % lokale Ausführung:** Sämtliche W3C-LoAF-Analysen, WebGraph-Berechnungen, SWDM-v4-Bilanzen, Welch-t-Tests, SHA-256-Transaktionsketten und Exporte erfolgen vollständig lokal auf Ihrem Gerät.
- **Kein externer Netzwerkverkehr:** AETHER lädt weder externe CDNs, Schriften, Analyse-Skripte noch Werbe- oder Tracking-Bibliotheken. In der Windows-Desktop-/Store-Version kommuniziert die Benutzeroberfläche ausschließlich über die lokale Loopback-Schnittstelle (`127.0.0.1`) mit einem pro Sitzung zufällig generierten Session-Token (`X-AETHER-Token`).
- **Lokale Konfigurationsspeicherung:**
  - In der Browser-Version werden Lab-Zustand und Desktop-Präferenzen lokal im `localStorage` Ihres Browsers gespeichert.
  - In der Windows-Desktop-/MSIX-Version werden Ihre Einstellungen (Autostart, minimierter Start, Minimieren-in-den-Tray) ausschließlich lokal unter `%LOCALAPPDATA%\AETHER\settings.json` gesichert.
- **Windows-11-Autostart & System-Tray:** Autostart-Einträge werden nur auf ausdrücklichen Wunsch des Nutzers im jeweiligen Windows-Benutzerkonto (`HKCU\...\Run` bzw. MSIX `StartupTask`) angelegt und können jederzeit in den Einstellungen, im Tray-Kontextmenü oder im Windows-11-Task-Manager wieder deaktiviert werden.
- **Weitergabe an Dritte:** Es erfolgt **keinerlei Weitergabe von Daten an Dritte**.

---

## 2. English (Privacy Policy for Microsoft Store & Chrome Web Store)

**AETHER — Scientific Browser Hygiene Engine** operates strictly on a **Zero-Telemetry & Offline-First** architecture:

- **Zero Personal Data Collection:** AETHER does not collect, process, store, transmit, or sell personal data, usernames, email addresses, browsing histories, IP addresses, or usage analytics.
- **100% Local Execution:** All W3C LoAF telemetry, WebGraph computations, SWDM v4 carbon calculations, Welch's t-tests, FIPS 180-4 SHA-256 rollback chains, and exports run entirely locally on your device.
- **No External Network Requests:** AETHER embeds zero external CDNs, remote fonts, analytics scripts, or third-party tracking SDKs. The Windows Desktop / MSIX package communicates solely over local loopback (`127.0.0.1`) authenticated with a per-session cryptographic `X-AETHER-Token`.
- **Local Configuration Storage:**
  - In browser mode, workspace state is stored locally in `localStorage`.
  - In Windows Desktop / MSIX mode, desktop settings (autostart, start minimized, minimize-to-tray on close) are persisted strictly locally in `%LOCALAPPDATA%\AETHER\settings.json`.
- **Windows 11 Autostart & System Tray:** Autostart registration (`HKCU\...\Run` or MSIX `StartupTask`) is disabled by default and created only upon explicit user action; it can be revoked anytime in AETHER settings, the tray context menu, or Windows 11 Task Manager.
- **Third-Party Sharing:** **None.** Zero data leaves your machine.
