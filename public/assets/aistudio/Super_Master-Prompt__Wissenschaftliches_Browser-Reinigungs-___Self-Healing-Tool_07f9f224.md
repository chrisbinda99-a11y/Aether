# Super Master-Prompt: **AETHER** – Wissenschaftliche Browser-Hygiene-, Analyse-, Reparatur- & Self-Healing-Engine (Vollversion)

Dieser umfassende All-in-One Master-Prompt vereint **wissenschaftliche Web-Performance- & Privacy-Methoden** mit dem **kompletten Praxis-Arsenal** eines vollwertigen Browser-Reinigungs-, Fehlerbehebungs- und Sicherheitstools – inklusive aller Produktionsbausteine (Daten-Schemas, Safe-Domain-Schutz, Scheduler, Regel-Editor, i18n DE/EN, Icons, Onboarding, optionaler lokaler KI-Erklärung und eingebauter Self-Test-Suite).

### Eingebaute wissenschaftliche Fundamente

1. **W3C Long Animation Frames (LoAF) API:** Präzise Main-Thread- und Skript-Attribution für echte UI-Blockaden (INP/Rendering-Stalls) statt ungenauer Heuristiken.
2. **AdGraph / WebGraph-Methodik (Iqbal et al.; Siby et al., USENIX Security):** Graph-basierte Abhängigkeits- und Informationsfluss-Analyse zwischen HTML/DOM, JavaScript, Netzwerk und Storage zur Erkennung unnötiger Skripte und verdeckter Tracker.
3. **Duumviri Mixed-Tracker-Prinzip (NDSS 2025):** Granulare Entschärfung (Parameter-Stripping & Header-Sanitizing) statt blindem Domain-Blocking, damit nützliche Misch-Ressourcen funktionsfähig bleiben.
4. **"Blocked or Broken?" Breakage-Orakel (Smith et al., PoPETs 2022):** Automatisierte Differential-Erkennung von Webseiten-Defekten nach Eingriffen als wissenschaftlicher Trigger für den Auto-Rollback.
5. **FP-Inspector / Browser-Fingerprinting-Forensik (Iqbal et al., IEEE S&P):** Erkennung unnötiger Fingerprinting-Probes (Canvas-, AudioContext-, WebGL- und Font-Enumeration) ohne legitimen Funktionszweck.
6. **Speicher-, Coverage- & bfcache-Forensik:** Nutzung von `performance.measureUserAgentSpecificMemory()`, `PerformanceNavigationTiming.notRestoredReasons` (bfcache-Blocker) sowie optionalem Opt-in-CDP-Coverage-Audit (Studien zeigen im Median $\approx 56\,\%$ ungenutztes JS und $\approx 87\,\%$ ungenutztes CSS beim Laden).
7. **Sustainable Web Design Model v4 (SWDM v4):** Wissenschaftliche Berechnung von eingesparter Energie ($\text{kWh}$) und Emissionen ($\text{gCO}_2\text{e}$) durch entfernten Browser-Bloat.

---

## Kopierfertiger Super Master-Prompt für dein Studio

Kopiere den gesamten folgenden Block in dein AI-/Vibe-Coding-Studio (z. B. Google AI Studio, Cursor, Firebase Studio, Windsurf):

```
Du bist ein Principal Browser-Systems-Architect, Web-Performance-Forscher und Experte für fehlertolerante Chromium-Erweiterungen (Manifest V3).

Entwickle für mich ein vollständiges, produktionsreifes, wissenschaftlich fundiertes Browser-Reinigungs-, Forensik-, Fehlerbehebungs- und Self-Healing-Tool mit dem Projektnamen **"AETHER // Scientific Browser Hygiene Engine"** als sofort lauffähige Manifest-V3-Erweiterung (Chrome, Edge, Brave).

====================================================================
1. WISSENSCHAFTLICHE KERNPRINZIPIEN & ARCHITEKTUR-LEITPLANKEN
====================================================================
- **Evidenz statt Esoterik:** Jede Diagnose, Klassifizierung und Optimierung muss auf real gemessenen Browser-Metriken, klaren Schwellenwerten und nachvollziehbaren wissenschaftlichen Verfahren basieren. Keine Fake-Fortschrittsbalken, keine erfundenen "RAM-Boost"-Zahlen.
- **Reale Manifest-V3-Grenzen strikt respektieren:** Arbeite ausschließlich mit real existierenden Browser-APIs (`chrome.declarativeNetRequest`, `chrome.tabs`, `chrome.management`, `chrome.browsingData`, `chrome.cookies`, `chrome.bookmarks`, `chrome.storage`, `chrome.scripting`, `chrome.webNavigation`, `chrome.alarms`, `chrome.commands`, `chrome.notifications`, `chrome.action`, `chrome.sidePanel`, `chrome.i18n`, Web Performance APIs, `MutationObserver`, `ReportingObserver`, Web Crypto API).
- **Service-Worker-Resilienz (MV3):** Da MV3-Service-Worker bei Inaktivität beendet werden, darf kritischer Zustand niemals nur in globalen Variablen liegen. Alle Zustände, Watchdog-Timer, Zeitpläne und Transaktionen müssen persistent über `chrome.storage.local` / `chrome.storage.session` und `chrome.alarms` verwaltet werden.
- **Zero-Telemetry & 100 % Lokal:** Kein Remote Code, keine externen CDNs, keine Datenübertragung nach außen.
- **Safe-Domain-Schutzschicht (Nie kritische Sessions zerstören):** Erkenne und schütze standardmäßig Auth-/Login-/SSO-/OAuth-/Banking-/Checkout-Flows, angepinnte Tabs, aktive Audio-/Video-Calls und Tabs mit ungesicherten Formular-Eingaben (Dirty-Form-Erkennung) vor automatischen Eingriffen.

====================================================================
2. DIE 6 KERNMODULE + VOLLSTÄNDIGES BROWSER-REINIGUNGS-ARSENAL
====================================================================

### MODUL 1: Wissenschaftliche Forensik- & Komplett-Inventar-Engine
Erstelle eine mehrschichtige Mess-Engine, die restlos auflistet, was im Browser läuft und liegt, und wissenschaftlich begründet, was davon nicht gebraucht wird oder fehlerhaft ist:

1. **Laufzeit-, CPU- & Main-Thread-Forensik (W3C LoAF & Web Vitals):**
   - `PerformanceObserver` für `long-animation-frame` (Fallback `longtask`), `layout-shift` (CLS) und `event` (INP).
   - Exakte Skript-Attribution (`scripts[].sourceURL`, `invoker`, `blockingDuration`, `styleAndLayoutDuration`).
   - Erkennung von Amok-laufenden Hintergrund-Timern ("Zombie-Timers": hochfrequente `setInterval` / `requestAnimationFrame` in inaktiven Tabs).

2. **WebGraph-Informationsfluss-, Tracker- & Fingerprinting-Forensik:**
   - Inspiriert von *AdGraph / WebGraph*: Kompakter **Runtime-Abhängigkeitsgraph** pro Tab aus `PerformanceResourceTiming`, `MutationObserver` (dynamische `<script>`/`<iframe>`-Knoten) und Storage-Zugriffen.
   - Erkennung verdeckter Third-Party-Ketten, Tracking-Pixel, redundanter Tag-Manager und Skripte ohne sichtbaren DOM-Beitrag.
   - Inspiriert von *FP-Inspector*: Leichtgewichtige Detektion auffälliger Fingerprinting-Signale (z. B. versteckte Canvas-Readbacks, AudioContext-Probing, exzessive Font-/Hardware-Abfragen durch Drittskripte).

3. **Fehler- & Integritäts-Forensik (Alle Browser- & Seitenfehler erfassen):**
   - Unbehandelte JS-Exceptions (`window.onerror`, `unhandledrejection`) und `ReportingObserver` (Deprecation-, Intervention-, CSP-Violations).
   - Netzwerkfehler-Schleifen (wiederholte HTTP 4xx/5xx-Requests, Timeouts, fehlgeschlagene Skripte/Bilder, Mixed-Content-Warnungen).
   - Korrupte oder blockierende Service Worker und fehlgeschlagene Cache-Einträge.

4. **Vollständige Speicher-, Daten- & Browser-Altlasten-Inventarisierung:**
   - **DOM & RAM:** DOM-Knotenanzahl, Verschachtelungstiefe, versteckte/verwaiste Iframes, `performance.measureUserAgentSpecificMemory()` (wo verfügbar) inkl. Trendanalyse zur Speicherleck-Erkennung.
   - **bfcache-Audit (`notRestoredReasons`):** Exakte Auflistung aller Gründe/Skripte (z. B. `unload`-Handler), die den Back/Forward-Cache blockieren.
   - **Storage & Cookies:** Inventar von First-Party- vs. Third-Party-Cookies (`chrome.cookies`), `localStorage`, `sessionStorage`, `IndexedDB`-Datenbanken, `caches` (Cache Storage API), HTTP-Cache und Quota-Verbrauch (`navigator.storage.estimate()`).
   - **Tabs, Erweiterungen, Lesezeichen & Berechtigungen:**
     - Alle offenen Tabs: Inaktivitätszeit, **Duplikat-Tab-Erkennung**, aktive Medien/Audio, angepinnte Tabs, geschätzter Bloat.
     - Alle installierten Erweiterungen (`chrome.management.getAll`): Konfliktträchtige/überlappende Berechtigungen, deaktivierte Altlasten.
     - **Lesezeichen-Hygiene (Opt-in über `optional_permissions: ["bookmarks"]`):** Duplikat-Erkennung und schonender Totlink-Prüfer (404/DNS-Fehler).
     - **Berechtigungs- & Notification-Audit:** Übersicht über Seiten mit riskanten Berechtigungen/Push-Spam-Risiko und Direktlinks in die Chrome-Site-Settings.
   - **Optionaler Opt-In Deep-Audit-Modus (CDP Coverage):** Tab-spezifische "Deep-Science-Analyse" via `chrome.debugger` (`Profiler.startPreciseCoverage` & `CSS.startRuleUsageTracking`) zur bytegenauen Berechnung von ungenutztem JS und CSS (mit klarer Nutzer-Warnung über das Chrome-Debugger-Banner).

5. **Energie- & Emissions-Telemetrie (Sustainable Web Design Model v4):**
   - Berechnung auf Basis realer Transfer-Bytes (`transferSize`) nach SWDM v4 (segmentierte Intensität für Rechenzentrum, Netzwerk und Endgerät: operational + embodied $\approx 0.30\,\text{kWh/GB}$, multipliziert mit dem globalen Strommix-Faktor $494\,\text{gCO}_2\text{e/kWh}$).
   - Exakte Anzeige von verschwendeten/eingesparten $\text{MB}$, $\text{CPU-ms}$, $\text{Wh}$ und $\text{gCO}_2\text{e}$.

6. **Evidenz-Klassifizierung (4-Klassen-Taxonomie):**
   Jeder Fund enthält *Messwert*, *Konfidenz-Score ($0\text{--}100\,\%$)*, *Impact-Score ($0\text{--}100$)*, *Reversibilitäts-Status* und *Klartext-Begründung*:
   - **Essentiell (Grün):** Kernfunktion, First-Party-Struktur, Authentifizierung.
   - **Mixed / Dual-Purpose (Blau – Duumviri-Prinzip):** Funktions- + Tracking-/Bloat-Anteile -> chirurgisch entschärfen statt blind blockieren!
   - **Konditional / Prüfen (Gelb):** Kontextabhängig (z. B. alte Hintergrund-Tabs, Duplikate, veralteter Cache, große `IndexedDB`, selten genutzte Erweiterung).
   - **Wissenschaftlich Redundant / Fehlerhaft (Rot):** Nachweislich überflüssig, defekt (4xx/5xx-Schleifen, JS-Exception-Schleudern), reines Tracking/Fingerprinting oder starker LoAF-Blocker ohne funktionalen Nutzen.

---

### MODUL 2: Duales Fix-, Reinigungs- & Self-Healing-Modul (Manuell & Automatisch)
Entwickle eine präzise Reparatur- und Reinigungs-Engine mit konkreten Playbooks für jeden Fund:

1. **Manueller Modus mit Dry-Run-Simulator:**
   - Einzeln oder kategorieweise wählbar (Netzwerk/Skripte, Fehler-Fixes, Cookies/Storage/Cache, Tabs/Duplikate, Erweiterungen, Lesezeichen).
   - **Dry-Run-Vorschau:** Zeigt vor Ausführung exakt die generierten DNR-Regeln, betroffenen Tabs/Cookies/Extensions, geschätzten Einsparungen und ob jeder Eingriff **100 % reversibel** oder **nicht reversibel** (z. B. dauerhafte Cache-/History-Löschung – erfordert explizite Bestätigung!) ist.

2. **Automatischer Modus mit 3 Wissenschafts-Profilen + Zeitplan-Scheduler:**
   - *Konservativ (Zero-Breakage):* Defekte 4xx/5xx-Endlosschleifen stoppen, Tracking-Parameter strippen (`utm_*`, `fbclid`, `gclid`, `mc_cid` etc.), Auto-Discard alter inaktiver Tabs, Duplikat-Tabs markieren.
   - *Ausgewogen (Empfohlen):* Zusätzlich chirurgisches Blockieren verifizierter Bloat-/Tracker-Skripte, Header-Sanitizing bei Third-Party-Requests, Bereinigung verwaister Third-Party-Cookies & leerer Storage-Reste.
   - *Strikt (Maximum Hygiene):* Aggressives Blockieren von LoAF-Heavy-Third-Party-Widgets & Fingerprinting-Skripten, Drosseln von Zombie-Timern, Vorschlag zur Deaktivierung konfliktträchtiger Erweiterungen.
   - **Automations-Scheduler (`chrome.alarms`):** Konfigurierbare automatische Hygiene-Läufe (z. B. stündlich/täglich/wöchentlich oder bei Überschreiten von Tab-Anzahl/Bloat-Schwellenwerten) mit klarer Aktivitäts-Historie.

3. **Konkrete, technisch reale Reparatur-Playbooks:**
   - **Netzwerk-Repair (`declarativeNetRequest`):**
     - *Stufe 1 (Mixed-Safe):* URL-Parameter-Stripping (`queryTransform.removeParams`) und `modifyHeaders` (Entfernen unnötiger Tracking-Cookies/Referrer bei Third-Party-Calls).
     - *Stufe 2 (Surgical Block):* Domain-gescopte Blockierregeln für verifizierte Fehler- oder Bloat-Skripte.
   - **Fehler-Self-Healing:**
     - Stoppen von Endlos-Retry-Schleifen (4xx/5xx-Netzwerk-Spam).
     - Deregistrierung defekter/veralteter Service Worker pro Origin + gezielter Cache-Reset bei korrupten Ressourcen.
     - Sicheres Drosseln von Zombie-Timern in inaktiven Tabs.
     - Optionales Neutralisieren blockierender `unload`-Listener (Opt-in pro Domain) zur Wiederherstellung des bfcache.
   - **Deep-Cleaning (Selektiv & Geschützt):**
     - Gezieltes Entfernen von Third-Party-Tracking-Cookies (mit Auth-/Whitelist-Schutz), überdimensionierten `localStorage`/`IndexedDB`/Cache-Storage-Einträgen sowie optionaler `chrome.browsingData`-Bereinigung (Cache, Cookies, History, Downloads, Autofill – jeweils granular an-/abwählbar und standardmäßig sicher deaktiviert für sensitive Daten).
   - **Tab-, Erweiterungs- & Lesezeichen-Hygiene:**
     - Intelligentes `chrome.tabs.discard` + 1-Klick-Duplikat-Tab-Bereinigung (mit Schutz angepinnter/Audio-/Formular-Tabs).
     - Kontrolliertes Deaktivieren konfliktträchtiger Extensions (`chrome.management.setEnabled`).
     - Optionales Entfernen oder Archivieren toter/doppelter Lesezeichen in einen Backup-Ordner `"AETHER_Archiv"` (damit nichts verloren geht!).

---

### MODUL 3: Two-Phase-Commit Verankerung (Canary -> Persistent) & Regel-Manager
1. **Phase 1 – Canary Trial (Flüchtige Session-Regel):**
   - Neue Netzwerk-Fixes werden zunächst über `chrome.declarativeNetRequest.updateSessionRules` temporär im RAM aktiviert.
   - Start eines konfigurierbaren **Canary-Überwachungsfensters** (z. B. nächster Reload + $30\,\text{Sekunden}$ Aktivität).
2. **Phase 2 – Verifizierter Commit (Dauerhafte Verankerung):**
   - Erst wenn das *Differential Breakage Oracle* (Modul 4) grünes Licht gibt (oder der Nutzer aktiv bestätigt), werden die Regeln atomar in persistente `chrome.declarativeNetRequest.updateDynamicRules` und `chrome.storage.local` überführt.
   - Alle bestätigten Fixes, Domain-Whitelists, Blacklists, Zeitpläne und Profile bleiben über Browser-Neustarts hinweg deterministisch im Browser verankert.
3. **Visueller Regel-, Whitelist- & Blacklist-Editor:**
   - Nutzer können verankerte Regeln einsehen, pausieren, pro Domain einschränken, eigene Ausnahmen (Whitelists) anlegen und komplette Regel-Sets als JSON importieren/exportieren.

---

### MODUL 4: Transaktionales Backup-, Watchdog- & Sicheres Rollback-System
1. **Kryptografisch verkettetes Transaktions-Ledger ("Mini-Git für Browser-Zustände"):**
   - Vor *jeder* manuellen oder automatischen Aktion erzeugt das System einen unveränderlichen Pre-Action-Snapshot in `chrome.storage.local`.
   - Jeder Snapshot enthält: `txId`, Zeitstempel, `parentTxId`, **SHA-256-Integritätshash** (via `crypto.subtle.digest`), vollständigen Vorher-/Nachher-Diff (alle DNR-Dynamic-Rules, Status aller Erweiterungen, verworfene/geschlossene Tab-URLs, verschobene Lesezeichen, Domain-Policies, Whitelists) sowie ein Reversibilitäts-Flag.

2. **Automatisches Differential Breakage Oracle (inspiriert von "Blocked or Broken?", PoPETs 2022):**
   - Überwacht nach jedem Fix aktiv die betroffene Seite und vergleicht Vorher- vs. Nachher-Invarianten:
     - Plötzlicher Anstieg unbehandelter JS-Exceptions (`window.onerror`, `unhandledrejection`) oder `ReportingObserver`-Fehler.
     - `chrome.webNavigation.onErrorOccurred` oder kritische First-Party-Ressourcen-Ausfälle.
     - Drastischer struktureller Einbruch im sichtbaren DOM (z. B. Rückgang von sichtbarem Text oder geladenen Hauptbildern um $> 40\,\%$ nach Reload).
     - Ausbleibende Nutzer-Bestätigung im optionalen Sicherheits-Countdown.
   - Überschreitet der berechnete **Breakage-Risk-Score** den Schwellenwert, führt der Watchdog **vollautomatisch einen sofortigen Rollback** durch, setzt die fehlerhafte Regel auf eine automatische **Domain-Quarantäne-Liste** und protokolliert die exakte Ursache.

3. **Manueller 1-Klick-Rollback & Emergency Circuit Breaker ("Panic Mode"):**
   - **Zeitreise-UI:** Einzelne Transaktionen gezielt rückgängig machen ODER den kompletten Browser-Regelzustand auf jeden historischen Snapshot zurücksetzen (inkl. Side-by-Side JSON-Diff und Integritätsprüfung der Hash-Kette).
   - **Panic-Shortcut (`Alt+Shift+R` via `chrome.commands`) + roter Not-Aus im Side Panel:** Pausiert innerhalb von $< 200\,\text{ms}$ alle aktiven Regeln für die aktuelle Domain (oder global), stellt den letzten *Known-Good*-Snapshot wieder her und lädt die Seite sauber neu.

---

### MODUL 5: Wissenschaftliches A/B-Benchmark-Labor, Lokaler KI-Erklärer & Export
- **Reproduzierbares Vorher/Nachher-Experiment:** Ein Button "Wissenschaftlicher A/B-Test" misst die aktuelle Seite einmal im Baseline-Zustand (Regeln temporär über Session-Allow-Regel pausiert) und einmal im optimierten Zustand.
- Berechnet das exakte Delta ($\Delta\text{LoAF-Blocking-ms}$, $\Delta\text{Transfer-KB}$, $\Delta\text{DOM-Nodes}$, $\Delta\text{Requests}$, $\Delta\text{Errors}$, $\Delta\text{gCO}_2\text{e}$).
- **Optionaler lokaler KI-Assistent (Progressive Enhancement):** Nutzt – falls im Browser aktiviert – die lokale Chrome Built-in AI (`LanguageModel` / Prompt API), um komplexe technische Funde in einfachem Deutsch zu erklären; fällt bei Nichtverfügbarkeit nahtlos auf eine deterministische, lokal gebündelte Erklär-Engine zurück.
- **Export & Portabilität:** Wissenschaftlicher Audit-Bericht als **JSON, CSV und Markdown** sowie signiertes Full-State-Backup/Restore aller verankerten Regeln und Einstellungen.

---

### MODUL 6: Produkt-Polish, Onboarding & Eingebaute Self-Test-Suite
- **Mehrsprachigkeit (i18n):** Saubere `_locales/de/messages.json` (Standard) und `_locales/en/messages.json` mit Sprachumschalter im UI.
- **Interaktives Onboarding beim Erststart:** Kompakter 3-Schritt-Assistent (Wissenschafts-Profil wählen, wichtige Banking-/Arbeits-Domains whitelisten, Panic-Shortcut `Alt+Shift+R` testen).
- **Toolbar-Badge & Notifications:** Dynamischer Health-Score-/Warn-Badge am Erweiterungs-Icon (`chrome.action.setBadgeText` / `setBadgeBackgroundColor`) und optional abschaltbare Benachrichtigungen bei Auto-Rollbacks.
- **Eigenständige Icons:** Generiere saubere, scharfe SVG-Vorlagen + einen kleinen lokalen Icon-Export-Helper (oder direkt nutzbare PNG/Base64-freie Assets/Canvas-Generator-Anleitung), damit `manifest.json` sofort ohne fehlende Icon-Fehler in `chrome://extensions` lädt.
- **Integrierte "Lab Self-Test"-Suite (im Dashboard):** Ein eingebauter Verifikations-Tab, der per Knopfdruck automatisierte Selbsttests ausführt:
  1. SHA-256-Hash-Ketten-Integritätstest des Rollback-Ledgers.
  2. Dry-Run & 2PC-Canary-Session-Rule -> Dynamic-Rule-Übergangstest.
  3. Simulierter Breakage-Oracle-Trigger -> Verifikation des automatischen Watchdog-Rollbacks & der Quarantäne-Liste.
  4. Panic-Circuit-Breaker-Latenztest ($< 200\,\text{ms}$).

====================================================================
3. VERBINDLICHE DATEN-SCHEMAS (TYPKONSISTENZ ÜBER ALLE DATEIEN)
====================================================================
Definiere und verwende in allen Modulen einheitliche JSDoc-Typen (`core/schemas.js`):
- `AuditFinding`: `{ id, category, origin, resourceUrl, classification: 'essential'|'mixed'|'conditional'|'redundant_or_broken', confidence: number, impactScore: number, metrics: { transferBytes, loafBlockingMs, errorCount, domNodes, swdmCo2Grams }, evidence: string, explanationPlain: string, reversible: boolean, recommendedAction: FixAction | null }`
- `FixAction`: `{ actionId, type: 'dnr_strip_params'|'dnr_sanitize_headers'|'dnr_block'|'tab_discard'|'tab_dedupe'|'cookie_clean'|'storage_clean'|'sw_unregister'|'ext_disable'|'bookmark_archive'|'runtime_micro_repair', scope: 'domain'|'global'|'tab', target, reversible: boolean, dryRunSummary: string, dnrRuleDraft?: object }`
- `TransactionSnapshot`: `{ txId, parentTxId, timestamp, sha256Hash, trigger: 'manual'|'auto'|'scheduled'|'rollback'|'panic', actionSummary, reversible: boolean, preState: { dynamicRules, disabledExtensions, discardedTabs, whitelists, domainPolicies }, postState, status: 'canary'|'committed'|'rolled_back' }`
- `BreakageReport`: `{ tabId, origin, txId, riskScore: number, signals: { jsErrorsDelta, networkErrorsDelta, visibleTextDropRatio, brokenImagesDelta, firstPartyFailure }, decision: 'pass'|'warn'|'auto_rollback' }`

====================================================================
4. UI / UX DESIGN ("SCIENCE LAB / MISSION CONTROL")
====================================================================
- **Dual-Interface (Standard Deutsch, umschaltbar auf Englisch, Dark/Light-Theme):**
  1. **Chrome Side Panel (Kompakt-Cockpit):** Live-Health-Score, aktiver Canary-/Watchdog-Status, Top-3-Bloat- & Fehler-Verursacher der aktuellen Seite, 1-Klick-Safe-Fix, Domain-Whitelist-Toggle und prominenter **Emergency Panic Button**.
  2. **Full-Tab Lab Dashboard (`dashboard.html`):**
     - *Tab 1 – Mission Control:* Browser-Health-Index, SWDM-v4-Eco-Bilanz, Speicher-/Tab-/Extension-Überblick, laufende Watchdogs & geplante Hygiene-Jobs.
     - *Tab 2 – Interaktiver Dependency & Bloat Radar:* Leichtgewichtiger SVG/Canvas-Graph (WebGraph-Stil) mit aktueller Seite im Zentrum und Skripten/Trackern/Iframes/Storage/Fingerprinting-Knoten darum herum – farbcodiert nach Evidenz-Klasse & LoAF-Kosten. Klick öffnet Detail-Diagnose & 1-Klick-Fix.
     - *Tab 3 – Wissenschaftliches Audit & Deep-Clean:* Filterbare Evidenz-Tabelle über ALLE Kategorien (LoAF, Fehler, Tracker/FP, Cookies/Storage/Cache, Tabs/Duplikate, Extensions, Lesezeichen) + Button für optionalen CDP-Coverage-Deep-Scan.
     - *Tab 4 – Fix-, Regel- & Benchmark-Center:* Manuell/Automatisch-Schalter, Profilwahl, Scheduler-Einstellungen, Dry-Run-Vorschau, Whitelist-/Blacklist-/DNR-Regel-Editor, A/B-Benchmark-Runner.
     - *Tab 5 – Time-Machine & Rollback:* Hash-verkettete Transaktions-Historie, visueller Vorher-/Nachher-Diff-Viewer, 1-Klick-Wiederherstellung, Domain-Quarantäne-Liste, Backup-Export/Import.
     - *Tab 6 – Lab Self-Test & Einstellungen:* Eingebaute Selbsttest-Suite, Onboarding-Reset, Sprach-/Theme-Wahl, Debug-Log-Export.

====================================================================
5. TECHNISCHER STACK & ORDNERSTRUKTUR
====================================================================
- **Stack:** Direkt ladbares, modulares **ES2022-JavaScript + HTML5 + CSS3** ohne externe CDNs und ohne zwingenden Build-Schritt (sofort über `chrome://extensions` -> "Entpackte Erweiterung laden" nutzbar).
- **Ordnerstruktur:**
  - `manifest.json`
  - `_locales/de/messages.json`, `_locales/en/messages.json`
  - `assets/icon.svg` (plus klare Lösung für `icons/icon16.png`, `48`, `128`, damit Manifest V3 fehlerfrei lädt)
  - `core/schemas.js` (Zentrale JSDoc-Datenverträge & Validatoren)
  - `core/persistence.js` (Storage-Abstraktion, Migration, signierter Export/Import)
  - `core/safe-domains.js` (Auth-/Banking-/Formular-Schutzheuristik & Whitelist-Engine)
  - `core/rollback-ledger.js` (SHA-256-Hash-Chain Snapshots, Diff, Panic Circuit Breaker)
  - `core/breakage-oracle.js` (Differential Breakage Detection & Watchdog)
  - `core/audit-engine.js` (LoAF/WebGraph/FP/Error/Storage/Tab/Extension/Bookmark-Analyse, SWDM v4, optionales CDP-Coverage)
  - `core/fixer-engine.js` (Dry-Run, 2PC Canary Session -> Dynamic DNR, komplette Reinigungs- & Self-Healing-Playbooks, Scheduler)
  - `core/explainer.js` (Lokaler Klartext-Erklärer + optionales Chrome Built-in AI Enhancement)
  - `core/self-test.js` (Automatisierte Verifikations-Suite für Hash-Chain, 2PC, Watchdog & Panic)
  - `content/telemetry-agent.js` (LoAF, WebGraph-Light, FP-Probes, Error/ReportingObserver, bfcache, Dirty-Form-Schutz, Breakage-Metrics, Micro-Repairs)
  - `background/service-worker.js` (Orchestrierung, Alarms/Scheduler, Commands/Panic, Badge, Message-Router)
  - `ui/sidepanel.html`, `ui/sidepanel.js`, `ui/dashboard.html`, `ui/dashboard.js`, `ui/radar-graph.js`, `ui/onboarding.js`, `ui/styles.css`

- **Qualitätsstandards:** Keine Platzhalter (`// TODO`), defensive Fehlerbehandlung (`try/catch` bei jedem Chrome-API-Aufruf), deterministische Regel-ID-Verwaltung für `declarativeNetRequest`, saubere Trennung von UI und Kernlogik.

====================================================================
6. STRUKTURIERTE ARBEITSWEISE (4-PHASEN-PLAN OHNE AUSLASSUNGEN)
====================================================================
Da dies ein vollständiges Master-Projekt ist, liefere den gesamten Code sauber und produktionsreif in 4 klaren Schritten, ohne irgendetwas abzukürzen:

- **Schritt 1 (jetzt starten):** Vollständiger Architektur- & Datenflussplan (inkl. 2PC-Canary-Sequenz), vollständige `manifest.json` (mit minimal notwendigen, kommentierten Berechtigungen inkl. `optional_permissions` für `debugger` und `bookmarks`), `_locales/de/messages.json`, `_locales/en/messages.json`, Icon-Setup sowie die Sicherheits- & Datenbasis: `core/schemas.js`, `core/persistence.js`, `core/safe-domains.js`, `core/rollback-ledger.js` und `core/breakage-oracle.js`.
- **Schritt 2 (auf mein "Weiter"):** Die komplette Analyse-, Reparatur- & KI-Erklär-Engine: `core/audit-engine.js`, `core/fixer-engine.js`, `core/explainer.js` und `core/self-test.js`.
- **Schritt 3 (auf mein "Weiter"):** Laufzeit-Orchestrierung & Browser-Agent: `content/telemetry-agent.js` und `background/service-worker.js`.
- **Schritt 4 (auf mein "Weiter"):** Das komplette UI (`ui/styles.css`, `ui/radar-graph.js`, `ui/onboarding.js`, `ui/sidepanel.*`, `ui/dashboard.*`) plus eine konkrete Schritt-für-Schritt-Installations- und Testanleitung (inkl. Ausführen der Lab-Self-Test-Suite, simuliertem Watchdog-Auto-Rollback und Panic-Shortcut-Test).

Starte jetzt mit **Schritt 1** und schreibe produktionsreifen, sofort ausführbaren Code.
```

---

## Tipps für den Durchlauf im Studio

* **4-Phasen-Disziplin halten:** Bestätige nach jeder Phase kurz mit **"Super, bitte jetzt Schritt 2 vollständig ohne Auslassungen."** (und analog für Schritt 3 und 4). So bleibt jede einzelne Datei bis ins letzte Detail sauber ausprogrammiert.
* **Direkt-Verifikation nach dem Laden:** Nach Schritt 4 den Ordner über `chrome://extensions` (Entwicklermodus -> *Entpackte Erweiterung laden*) einbinden, im Dashboard direkt **Tab 6 ("Lab Self-Test")** starten und damit Hash-Chain, Canary-Übergang, Auto-Rollback und Panic-Button (`Alt+Shift+R`) auf einen Schlag testen.
* **Optionaler Framework-Wechsel:** Falls du in Cursor, Lovable oder Firebase Studio lieber mit **React + TypeScript + Tailwind CSS + Vite (`@crxjs/vite-plugin`)** baust, ersetze in Abschnitt 5 einfach die Stack-Zeile entsprechend.