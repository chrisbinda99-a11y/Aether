# Bedienungsanleitung / User Manual — AETHER Scientific Browser Hygiene Engine

Willkommen bei **AETHER — Scientific Browser Hygiene Engine (v1.1.0)**.  
Diese Anleitung richtet sich sowohl an Endanwender (Windows Desktop / Microsoft Store) als auch an Entwickler, Auditoren und Administratoren (Deutsch & English).

---

## Inhaltsverzeichnis
1. [Installation & Startoptionen](#1-installation--startoptionen)
2. [System-Tray, Minimieren & Windows-11-Autostart](#2-system-tray-minimieren--windows-11-autostart)
3. [Die 7 Module im Detail](#3-die-7-module-im-detail)
4. [Tastenkürzel & Notfall-Schutz (Panic Circuit Breaker)](#4-tastenkürzel--notfall-schutz-panic-circuit-breaker)
5. [Wissenschaftliche Methodik & Formeln](#5-wissenschaftliche-methodik--formeln)
6. [Fehlerbehebung (FAQ)](#6-fehlerbehebung-faq)
7. [English Quick Reference](#7-english-quick-reference)

---

## 1. Installation & Startoptionen

Sie können AETHER auf vier Wegen nutzen — alle Varianten arbeiten **100 % lokal und offline**:

1. **Microsoft Store / MSIX-Paket (Windows 11 empfohlen):**
   - Über den Microsoft Store oder lokal via `.\packaging\build_msix.ps1` installieren.
   - Startet als native Desktop-App mit Edge WebView2, System-Tray-Symbol und integrierter Windows-11-StartupTask-Unterstützung.
2. **Portable Windows-`.exe` (`AETHER-Hygiene-Engine.exe`):**
   - Herunterladen aus den GitHub Releases (kompiliert in der sterilen `windows-latest` CI-Umgebung). Keine Installation nötig — einfach per Doppelklick starten.
3. **1-Click Windows EXE Builder (`aether-exe-builder.zip`):**
   - In der Web-App unter **Self-Test & Export** auf **„1-Click Windows EXE Builder herunterladen“** klicken.
   - ZIP vollständig entpacken und per Doppelklick auf **`BUILD_AETHER_EXE.bat`** starten.
   - Das Skript erkennt oder installiert Python 3.10+, richtet eine isolierte `.venv_build` ein und erzeugt `dist\AETHER-Hygiene-Engine.exe` inkl. SHA-256-Prüfsumme.
4. **Offline Browser-HTML & Cross-Browser-Erweiterung (Chromium MV3 & Firefox WebExtension):**
   - Öffnen Sie `aether_hygiene_engine.html` direkt in Chrome, Edge, Brave oder Firefox.
   - **Chrome / Edge / Brave:** Im Tab **Self-Test & Export** `aether-mv3-extension.zip` laden, entpacken und unter `chrome://extensions` (*Entwicklermodus → Entpackte Erweiterung laden*) selektieren.
   - **Mozilla Firefox:** Im Tab **Self-Test & Export** `aether-firefox-extension.zip` laden, entpacken, **`about:debugging#/runtime/this-firefox`** öffnen → **„Temporäres Add-on laden…“** → `manifest.json` wählen. Die Firefox-Sidebar startet direkt per **`Alt + Shift + S`**.

---

## 2. System-Tray, Minimieren & Windows-11-Autostart

In der Windows-Desktop- und Store-Version integriert sich AETHER nativ in den Windows-11-Infobereich (Taskleiste unten rechts):

### Verhalten beim Klicken auf Schließen (`X`)
- Standardmäßig wird AETHER beim Klick auf **`X`** **nicht beendet**, sondern sauber in den **System-Tray minimiert**. Beim ersten Minimieren erscheint ein kurzer Windows-Hinweis.
- Das Hintergrund-Monitoring sowie der lokale `127.0.0.1`-Host bleiben aktiv.
- Ein erneuter Doppelklick auf die `AETHER-Hygiene-Engine.exe` öffnet automatisch das bestehende Fenster statt einer zweiten Instanz (Single-Instance-Mutex).

### Tray-Kontextmenü (Rechtsklick auf das AETHER-Symbol)
- **Linksklick / Doppelklick:** Stellt das AETHER-Fenster sofort wieder her und holt es in den Vordergrund.
- **Rechtsklick-Menü:**
  1. **AETHER öffnen / anzeigen** (Standardaktion)
  2. **Quick K3+K4 Safe-Clean ausführen** — startet die sichere Bereinigung konditionaler und redundanter Befunde (Safe-Domains bleiben unberührt) und synchronisiert den Status mit der UI.
  3. **Emergency Panic Circuit Breaker (Pass-Through)** — schaltet alle dynamischen Regeln mit einem Klick pausiert/aktiv (Häkchen zeigt den Live-Status).
  4. **Autostart mit Windows 11** — schaltet den Windows-11-Autostart direkt über das Tray-Menü um.
  5. **Vollständig beenden (Quit)** — beendet Hintergrunddienst und GUI sauber und entfernt das Tray-Symbol rückstandslos.

### Windows-11-Autostart direkt im Programm einrichten
Öffnen Sie den Tab **Self-Test & Export → Desktop, System-Tray & Windows-11-Autostart**:
1. **Mit Windows 11 automatisch starten (Autostart):**
   - Im klassischen `.exe`-Modus wird der Eintrag unter `HKCU\Software\Microsoft\Windows\CurrentVersion\Run\AETHERHygieneEngine` gesetzt (keine Administratorrechte erforderlich).
   - Im Microsoft-Store-/MSIX-Modus wird die offizielle Windows-`StartupTask` (`AETHERStartupTask`) aktiviert.
2. **Direkt minimiert im System-Tray starten (`--minimized`):**
   - Ideal für den Hintergrundbetrieb beim Systemstart: Beim Hochfahren erscheint nur das Symbol im Infobereich.
3. **Beim Klick auf Schließen (`X`) in den System-Tray minimieren:**
   - Steuert, ob `X` das Fenster versteckt oder die App komplett schließt.
4. **Hinweis zum Windows-11-Task-Manager:**
   - Falls Sie den Autostart im **Windows-Task-Manager → Tab „Autostart-Apps“** manuell deaktiviert haben, erkennt AETHER dies über `StartupApproved\Run` bzw. `StartupTask.State` und zeigt eine gelbe Warnmeldung an, damit Sie den Eintrag im Task-Manager wieder zulassen können.

---

## 3. Die 7 Module im Detail

1. **Mission Control:**
   - Zeigt den **Global Browser Health Index**, Live-Telemetrie des laufenden Browsers (DOM-Knoten, DOM-Tiefe, Transfergröße, LoAF-Blockadezeit, bfcache-Status) und die **SWDM-v4-Emissionsbilanz** über 4 Segmente (DC Ops, Netzwerk Ops, Endgeräte Ops, Graue Energie).
   - Über den **Green-Hosting-Schalter** und den **Wiederkehrer-Anteil-Regler (0–100 %)** sehen Sie sofort den realen Effekt auf die CO₂e-Einsparung.
   - Mit **Quick K3+K4 Safe-Clean** bereinigen Sie nicht-essentielle Bloat-Funde risikolos per 2-Phasen-Canary.
2. **Dependency Radar (WebGraph):**
   - Visualisiert Skript-, Tracking- und Third-Party-Abhängigkeiten als interaktiven Graph (wahlweise als konzentrischer **Radar** oder **Cluster-Layout**).
   - Ziehen Sie Knoten per Maus/Touch, klicken Sie auf eine Kante/Node für Detailmetriken und setzen Sie Domains direkt auf die Whitelist oder in einen Dry-Run.
3. **Audit & Deep-Clean:**
   - Klassifiziert jeden Fund wissenschaftlich in 4 Evidenzklassen:
     - **K1 Essentiell** (Auth, Banking, Core-App — automatisch durch Safe-Domain-Guard geschützt)
     - **K2 Mixed / Duumviri** (Nutz- und Trackinglogik im selben Skript — bevorzugt chirurgische Entschärfung statt Totalblockade)
     - **K3 Konditional** (Komfort-/Analytics-Ressourcen)
     - **K4 Redundant / Defekt** (Endlos-Error-Loops, Dead Beacons, hoher Main-Thread-Bloat)
   - Enthält Filter nach Herkunft/Kategorie, CDP-Coverage-Ansicht sowie Hygiene für **Erweiterungen**, **Cookies/Storage** und **Lesezeichen**.
4. **DSGVO & Consent-Autopilot (MAPE-K):**
   - Arbeitet vollautomatisch im geschlossenen **MAPE-K-Regelkreis** (*Monitor → Analyze → Plan → Execute → Knowledge/SHA-256*) und setzt ausschließlich legale Datenschutzrechte durch (**DSGVO Art. 21 Abs. 5**, **Art. 7 Abs. 3**, **TDDDG § 25**, **EDPB 03/2022 & 08/2024**):
     - **Standardisierte Signale & Anti-Breakage:** Sendet `Sec-GPC: 1` (`navigator.globalPrivacyControl = true` in der `MAIN`-World, optional `ADPC: withdraw=*, object=*`) und bereinigt den `Referer`-Header **ausschließlich** bei `domainType: "thirdParty"` (Erstanbieter-Prüfungen wie Sourcepoint/Contentpass bleiben intakt).
     - **Universal-CMP- & Dark-Pattern-Analyse:** Erkennt IAB TCF v2.2, Usercentrics (inkl. Shadow-DOM), OneTrust, Cookiebot, Didomi, Borlabs, Complianz, Real Cookie Banner, Quantcast, TrustArc, Klaro! und Sourcepoint/Contentpass und berechnet den **Consent-Fairness-Index (CFI, 0–100)**.
     - **Auto-Reject, `SCROLL_UNLOCK` & `OVERLAY_UNBLOCK`:** Lehnt legitime Banner (1-stufig oder 2-stufig über *Einstellungen → Speichern ohne Auswahl*, inkl. Iframes via `all_frames: true` und tiefes offenes Shadow DOM) ab. Neutralisiert verwaiste Vollbild-Backdrops (`.sp_veil`, `.onetrust-pc-dark-filter`, `.didomi-popup-backdrop`, `#uc-overlay`, `pointer-events: none` + `!important`-Scroll-Freigabe auf `html`/`body`/`#__next`/`<main>`) ohne Paywalls/Pur-Abo-Tore zu umgehen oder Artikelinhalte zu löschen. Der harte **Negative-Guard** klickt niemals auf *Akzeptieren / Zustimmen / Abo / Kaufen*.
     - **Selbstheilendes `STALL_RECOVERY` & `SAFE_FALLBACK` (Anti-Loop 1×/10m):** Bei hängenden CMP-Frames (`> 2500 ms`), leer bleibenden dynamischen Rubriken (z. B. `pnp.de`-Polizeiberichte nach `> 1800 ms`, SPA-Navigation via `history.pushState`/`popstate`) oder Blocker-Kollisionen entsperrt AETHER das DOM, weckt Lazy-Loader per `resize`/`scroll`/`aether:rubric-unblock` und lädt maximal **1× innerhalb von 10 Minuten** sauber neu; bei erneutem Stall greift automatisch `SAFE_FALLBACK` (`ORACLE_ROLLBACK`, keine Reload-Schleife). Über **„Sperren jetzt prüfen & lösen“** im Side Panel / Popup lässt sich dies zusätzlich manuell anstoßen.
     - **Ephemeral Tab-Isolation (Auto-Purge bei Pay-or-Okay):** Keine Paywall-/Pur-Abo-Umgehung! Stattdessen schaltet AETHER bei *Pay-or-Okay*-Seiten automatisch **Auto-Purge beim Tab-Schließen** scharf und löscht nach dem Schließen des **letzten Same-Site-Tabs** der Domain (Subpage-Navigation wie `pnp.de` ↔ `www.pnp.de` bleibt geschützt) alle gesetzten Cookies (`cookieStoreId`-aware unter Firefox), `localStorage`, `indexedDB` und `cache` / `cacheStorage` rückstandslos (Safe-Domains/K1 bleiben streng ausgenommen).
     - **Zero-PII Art.-21-Dossier:** Exportiert einen technischen Messbefund samt Muster-Widerspruch nach Art. 21 Abs. 1 & 2 DSGVO mit neutralen Platzhaltern (`[Ihr Name]`). *Hinweis: AETHER ist ein technisches Datenschutz-Werkzeug und keine Rechtsberatung.*
5. **Fixes, Regeln & A/B-Benchmark:**
   - Konfigurieren Sie das Automationsprofil (`conservative`, `balanced`, `strict`), verwalten die **Safe-Domain-Whitelist** (z. B. `sparkasse.de`, `accounts.google.com`) und erstellen eigene **DNR-Regeln** (`block`, `redirect` inkl. `queryTransform`, `modifyHeaders`).
   - Im **Wissenschaftlichen A/B-Benchmark** messen Sie mit reproduzierbarem **Mulberry32-Seed** den Vorher/Nachher-Unterschied per **Welch's t-Test** (Freiheitsgrade $\nu$, exakter $p$-Wert, Cohen's $d$, Hedges' $g$, 95 %-Konfidenzintervall).
6. **Time-Machine (Rollback Ledger):**
   - Jede Änderung — einschließlich autonomer Autopilot-Aktionen (`AUTO_REJECT`, `AUTO_HEAL_SCOPED_UNBLOCK`, `AUTO_ARM_EPHEMERAL`, `AUTO_PURGE_EXECUTED`, `ORACLE_ROLLBACK`) — erzeugt eine unveränderliche Transaktion mit `preState`/`postState`, parent-Verlinkung und **FIPS 180-4 SHA-256** Hash-Kette.
   - Sie können jederzeit zu einem früheren Zustand zurückrollen, Domains aus der automatischen Quarantäne entlassen oder im **Tamper- & Reseal-Labor** Manipulationen simulieren und die Integritätsprüfung testen.
7. **Self-Test & Export:**
   - Startet die **10-Punkte-Selbsttest-Suite** (FIPS-180-4 NIST `"abc"`-Vektor, 2PC-Canary, SWDM-v4-Testvektoren, Welch-t-Test, Panic-Symmetrie, MAPE-K Consent-Autopilot, MV3 Privacy Signals, Cross-Browser Compat Firefox/Chromium, Dynamic Portal Anti-Stall & Overlay-/Scroll-Unblock + `SAFE_FALLBACK`).
   - Ermöglicht den Wechsel zwischen **Deutsch / Englisch**, **Hell / Dunkel**, die Desktop-/Tray-/Autostart-Konfiguration, den Export von **JSON / CSV / Markdown**-Berichten, der **Chromium-MV3- & Firefox-Extension (`.zip`)** sowie des **1-Click Windows EXE Builders (`aether-exe-builder.zip`)**.

---

## 4. Tastenkürzel & Notfall-Schutz (Panic Circuit Breaker)

| Tastenkürzel | Funktion |
| :--- | :--- |
| **`Alt + Shift + S`** | Öffnet/schließt das kompakte **Side Panel Cockpit** (inkl. Quick-Whitelist, Top-3-Verursacher & Desktop-Status) |
| **`Alt + Shift + R`** | Löst den **Emergency Panic Circuit Breaker** in `< 200 ms` aus (sichert `prePanicSnapshot`, pausiert alle Regeln). Erneutes Drücken führt **Panic-Resume** zur verlustfreien Wiederherstellung aus. |
| **`Esc`** | Schließt geöffnete Dialoge (Dry-Run-Simulator) oder das Side Panel |

---

## 5. Wissenschaftliche Methodik & Formeln

- **SWDM v4 (Sustainable Web Design Model v4):**
  - Intensität: $I = 494\,\text{g}\,\text{CO}_2\text{e}/\text{kWh}$
  - Effektives Datenvolumen: $D_{\text{eff}} = D_{\text{Bytes}} \cdot ((1 - r_{\text{return}}) + r_{\text{return}} \cdot r_{\text{cache}})$
  - Betriebsenergie pro GB: $0.055 \cdot (1 - g) + 0.059 + 0.080\,\text{kWh}$
  - Graue Energie pro GB: $0.012 + 0.013 + 0.081\,\text{kWh}$
  - Referenzwerte bei $1.0\,\text{GB}$ ($0\%$ Wiederkehrer): **$148.200\,\text{g}\,\text{CO}_2\text{e}$** ($g=0$) bzw. **$121.030\,\text{g}\,\text{CO}_2\text{e}$** ($g=1$).
- **Consent-Fairness-Index (CFI, $0$–$100$):**
  $$\text{CFI} = \operatorname{clamp}_{[0, 100]}\!\Big(100 - 15 \cdot \max(0, \Delta k) - 25 \cdot \mathbb{1}_{\text{noFirstLayerReject}} - 20 \cdot \min(2, N_{\text{pre}}) - 10 \cdot \mathbb{1}_{\text{visualNudging}} - 15 \cdot \mathbb{1}_{\text{payOrOkay}}\Big)$$
- **Statistik:** Zweiseitiger Welch-t-Test über regularisierte unvollständige Betafunktion $I_x(\nu/2, 1/2)$ mit Null-Varianz-Schutz.
- **Kryptografie:** FIPS 180-4 SHA-256 (`crypto.subtle` + deterministischer UTF-8-Pure-TS-Fallback) über kanonisches JSON (`stableStringify`).

---

## 6. Fehlerbehebung (FAQ)

- **„Das Fenster schließt beim Klick auf X nicht komplett, sondern geht in den Tray“:**  
  Das ist das gewünschte Standardverhalten für Hintergrund-Hygiene. Um AETHER ganz zu schließen, klicken Sie rechts auf das Tray-Symbol → **Vollständig beenden (Quit)** oder nutzen Sie den Button **Vollständig beenden** in *Self-Test & Export* — oder deaktivieren Sie dort *„Beim Klick auf Schließen (X) in den System-Tray minimieren“*.
- **„Autostart greift nicht, obwohl der Schalter an ist“:**  
  Prüfen Sie in *Self-Test & Export*, ob eine gelbe Warnmeldung angezeigt wird. Falls ja, wurde AETHER im Windows-Task-Manager unter *Autostart-Apps* blockiert und kann dort mit einem Klick wieder aktiviert werden.
- **„Windows SmartScreen meldet bei selbstgebauter EXE einen Hinweis“:**  
  Lokal per `BUILD_AETHER_EXE.bat` gebaute `.exe`-Dateien tragen kein kommerzielles Code-Signing-Zertifikat. Über den Microsoft Store (MSIX) signiert Microsoft das Paket automatisch.

---

## 7. English Quick Reference

1. **Launch & Tray:** Close (`X`) minimizes AETHER to the Windows 11 notification area (`Shell_NotifyIconW`). Left-click or double-click restores the window; right-click opens Quick K3+K4 Safe-Clean, Panic Pass-Through, Windows 11 Autostart toggle, and Quit (`NIM_DELETE`).
2. **Windows 11 Autostart:** Configure under **Self-Test & Export → Desktop, System Tray & Windows 11 Autostart**. Standard `.exe` builds register under `HKCU\Software\Microsoft\Windows\CurrentVersion\Run\AETHERHygieneEngine`; Microsoft Store MSIX packages use `Windows.ApplicationModel.StartupTask` (`AETHERStartupTask`). Preferences persist in `%LOCALAPPDATA%\AETHER\settings.json`.
3. **Shortcuts:** `Alt+Shift+S` (Side Panel), `Alt+Shift+R` (Panic / Panic-Resume), `Esc` (Close overlays).
4. **Zero Telemetry:** All computation, storage, and exports happen offline on your device. See `PRIVACY.md` for full compliance details.
