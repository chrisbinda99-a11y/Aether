# Bedienungsanleitung / User Manual — AETHER Scientific Browser Hygiene Engine

Willkommen bei **AETHER — Scientific Browser Hygiene Engine (v1.1.0)**.  
Diese Anleitung richtet sich sowohl an Endanwender (Windows Desktop / Microsoft Store) als auch an Entwickler, Auditoren und Administratoren (Deutsch & English).

---

## Inhaltsverzeichnis
1. [Installation & Startoptionen](#1-installation--startoptionen)
2. [System-Tray, Minimieren & Windows-11-Autostart](#2-system-tray-minimieren--windows-11-autostart)
3. [Die 6 Module im Detail](#3-die-6-module-im-detail)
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
4. **Offline Browser-HTML & Manifest-V3-Erweiterung:**
   - Öffnen Sie `aether_hygiene_engine.html` direkt in Chrome, Edge, Brave oder Firefox.
   - Laden Sie im Tab **Self-Test & Export** das Paket `aether-mv3-extension.zip`, entpacken es und laden es unter `chrome://extensions` (*Entwicklermodus → Entpackte Erweiterung laden*).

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

## 3. Die 6 Module im Detail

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
4. **Fixes, Regeln & A/B-Benchmark:**
   - Konfigurieren Sie das Automationsprofil (`conservative`, `balanced`, `strict`), verwalten die **Safe-Domain-Whitelist** (z. B. `sparkasse.de`, `accounts.google.com`) und erstellen eigene **DNR-Regeln** (`block`, `redirect` inkl. `queryTransform`, `modifyHeaders`).
   - Im **Wissenschaftlichen A/B-Benchmark** messen Sie mit reproduzierbarem **Mulberry32-Seed** den Vorher/Nachher-Unterschied per **Welch's t-Test** (Freiheitsgrade $\nu$, exakter $p$-Wert, Cohen's $d$, Hedges' $g$, 95 %-Konfidenzintervall).
5. **Time-Machine (Rollback Ledger):**
   - Jede Änderung erzeugt eine unveränderliche Transaktion mit `preState`/`postState`, parent-Verlinkung und **FIPS 180-4 SHA-256** Hash-Kette.
   - Sie können jederzeit zu einem früheren Zustand zurückrollen, Domains aus der automatischen Quarantäne entlassen oder im **Tamper- & Reseal-Labor** Manipulationen simulieren und die Integritätsprüfung testen.
6. **Self-Test & Export:**
   - Startet die **5-Punkte-Selbsttest-Suite** (FIPS-180-4 NIST `"abc"`-Vektor, 2PC-Canary, SWDM-v4-Testvektoren, Welch-t-Test, Panic-Symmetrie).
   - Ermöglicht den Wechsel zwischen **Deutsch / Englisch**, **Hell / Dunkel**, die Desktop-/Tray-/Autostart-Konfiguration, den Export von **JSON / CSV / Markdown**-Berichten, der **MV3-Extension (`.zip`)** sowie des **1-Click Windows EXE Builders (`aether-exe-builder.zip`)**.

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
