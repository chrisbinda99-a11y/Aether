# AETHER — Scientific Browser Hygiene Engine

![Version](https://img.shields.io/badge/Version-4.2.0--MV3-06b6d4?style=flat-square)
![Manifest](https://img.shields.io/badge/Chrome%20%7C%20Edge%20%7C%20Brave-Manifest%20V3-10b981?style=flat-square)
![Model](https://img.shields.io/badge/Carbon%20Model-SWDM%20v4-6366f1?style=flat-square)
![Architecture](https://img.shields.io/badge/Build-Zero--Dependency%20Single--File-f59e0b?style=flat-square)
![License](https://img.shields.io/badge/License-MIT-slate?style=flat-square)

**AETHER** ist eine eigenständige, wissenschaftlich fundierte **Browser-Hygiene-, Telemetrie- und Manifest-V3-Steuerungsumgebung**. Die Anwendung läuft ohne Build-Schritt direkt im Browser (oder auf GitHub Pages) und exportiert ein vollständig entpackbares **Manifest-V3-Erweiterungspaket** (`aether-mv3-extension.zip`) für Chrome, Edge und Brave.

---

## Inhaltsverzeichnis

1. [Funktionsumfang im Überblick](#1-funktionsumfang-im-überblick)
2. [Schnellstart & GitHub-Deployment](#2-schnellstart--github-deployment)
3. [Installation der Manifest-V3-Browser-Erweiterung](#3-installation-der-manifest-v3-browser-erweiterung)
4. [Bedienungsanleitung der 6 Module](#4-bedienungsanleitung-der-6-module)
5. [Globale Tastenkürzel & Notfallmechanismen](#5-globale-tastenkürzel--notfallmechanismen)
6. [Wissenschaftliches Modell (SWDM v4) & Kryptografie](#6-wissenschaftliches-modell-swdm-v4--kryptografie)
7. [Export-Formate & Self-Test-Verifikation](#7-export-formate--self-test-verifikation)
8. [Repository-Struktur & Lizenz](#8-repository-struktur--lizenz)

---

## 1. Funktionsumfang im Überblick

- **Mission Control:** Echtzeit-Hygiene-Index ($0$–$100$) mit Verlaufs-Sparkline, RAM- & Transfer-Telemetrie, 4-Segment-SWDM-v4-Bilanzierung (inkl. Green-Hosting-Schalter) und System-Ereignisprotokoll.
- **Interaktiver WebGraph-Abhängigkeitsradar:** HTML5-Canvas-Visualisierung mit Radar-Ringen (`K1`–`K4`) und Cluster-Physik, animierten Datenfluss-Paketen, Drag-and-Drop sowie Knoten-Inspektor.
- **4-Klassen-Audit & Deep-Clean:** Inventar in den Klassen `K1` bis `K4` mit **Safe-Domain-Schutzschicht**, zuschaltbarem **CDP-Coverage-Modus** (Used/Unused JS & CSS) sowie selektiver Bereinigung und Wiederherstellung.
- **Fix- / Regel- / A/B-Benchmark-Center:** Editierbare MV3-DNR-Regeln, nicht-destruktiver **Dry-Run-Simulator**, atomarer **2PC-Canary-Übergang** (Two-Phase Commit) und statistischer **A/B-Benchmark** (Welch's t-Test).
- **SHA-256-verkettete Time-Machine & Breakage-Oracle:** Kryptografisch verkettetes Zustands-Ledger (Web Crypto SHA-256 mit reinem JS-Fallback), Manipulations- und Reseal-Test, Time-Travel-Restore sowie **Breakage-Oracle-Auto-Rollback**.
- **Side Panel Cockpit (`Alt+Shift+S`) & Emergency Panic Circuit Breaker (`Alt+Shift+R`):** Sofortsteuerung für den aktiven Tab sowie Not-Aus in den Pass-Through-Modus.
- **Self-Test & Export-Center:** Integrierte 4-teilige Verifikations-Suite, DE/EN- und Hell/Dunkel-Umschaltung, JSON-/CSV-/Markdown-Audit-Exports sowie direkter ZIP-Export der MV3-Erweiterung (inkl. generierter PNG-Icons und valider CRC-32-Prüfsummen).

---

## 2. Schnellstart & GitHub-Deployment

### Lokal ausführen
Es sind weder Node.js noch ein Build-Tool erforderlich:
1. Repository klonen oder herunterladen.
2. `aether_hygiene_engine.html` (bzw. `index.html`) direkt per Doppelklick im Browser öffnen.

### Auf GitHub veröffentlichen (inkl. GitHub Pages)
1. Neues GitHub-Repository anlegen (z. B. `aether-browser-hygiene`).
2. `aether_hygiene_engine.html` als `index.html` (oder zusätzlich als `index.html`) zusammen mit dieser `README.md` ins Stammverzeichnis committen:
   ```bash
   git init
   cp aether_hygiene_engine.html index.html
   git add index.html aether_hygiene_engine.html README.md
   git commit -m "feat: initial release of AETHER Scientific Browser Hygiene Engine"
   git branch -M main
   git remote add origin https://github.com/<DEIN-USER>/<DEIN-REPO>.git
   git push -u origin main
   ```
3. In GitHub unter **Settings > Pages** als Source **Deploy from a branch** (`main` / `/root`) wählen. Danach ist die Web-Anwendung direkt online nutzbar.

---

## 3. Installation der Manifest-V3-Browser-Erweiterung

Die Anwendung erzeugt auf Knopfdruck eine vollständige Chrome-/Edge-/Brave-Erweiterung inklusive Ihrer aktuell konfigurierten DNR-Regeln und Safe-Domains:

1. Öffnen Sie in AETHER den Tab **Self-Test & Export**.
2. Klicken Sie auf **aether-mv3-extension.zip herunterladen**.
3. Entpacken Sie das ZIP-Archiv in einen lokalen Ordner.
4. Öffnen Sie im Browser die Erweiterungsverwaltung:
   - Chrome: `chrome://extensions`
   - Edge: `edge://extensions`
   - Brave: `brave://extensions`
5. Aktivieren Sie oben rechts den **Entwicklermodus (Developer Mode)**.
6. Klicken Sie auf **Entpackte Erweiterung laden (Load unpacked)** und wählen Sie den entpackten Ordner aus.

**Enthaltene Dateien im MV3-Paket:**
- `manifest.json` (Manifest V3 mit `sidePanel`, `declarativeNetRequest`, `storage`, `tabs`, `alarms` und Shortcuts)
- `background.js` (Service Worker mit SHA-256-Ledger und Panic-Breaker)
- `sidepanel.html` & `sidepanel.js` (Side Panel Cockpit)
- `popup.html` & `popup.js` (Toolbar-Popup)
- `rules/aether_dnr_rules.json` (Aktive Deklarative Netzregeln inkl. `excludedInitiatorDomains` für Safe-Domains)
- `icons/icon16.png`, `icons/icon48.png`, `icons/icon128.png`
- `README.md`

---

## 4. Bedienungsanleitung der 6 Module

### 4.1 Mission Control
Die zentrale Kommandozentrale zeigt alle Kernkennzahlen auf einen Blick:
- **KPI-Karten:** Hygiene-Index ($0$–$100$), aktiver RAM-Fußabdruck inkl. Einsparung, SWDM-v4-Emission pro Aufruf sowie Anzahl aktiver `K3`/`K4`-Artefakte und SHA-256-Integrität.
- **Quick-Action-Deck:**
  - *Deep-Scan starten* aktualisiert die Telemetrie.
  - *K3+K4 Safe-Clean* bereinigt alle ungeschützten Ballast- und Tracker-Objekte und legt automatisch einen SHA-256-Checkpoint an.
- **SWDM v4 Energiebilanz:** Über den Schalter **Green Hosting** lässt sich simulieren, wie sich klimaneutrales Rechenzentrums-Hosting auf das Segment *DC Ops* auswirkt.

### 4.2 WebGraph Radar
Visualisiert die Abhängigkeits- und Initiator-Ketten rund um den Origin (`app.workspace.local`):
- **Interaktion:** Knoten per Klick auswählen oder per Drag-and-Drop frei verschieben.
- **Ansichten:** Umschaltbar zwischen **Radar-Ringen** (`K1` innen bis `K4` außen) und **Cluster-Physik** sowie Klassenfilter und Pause/Resume.
- **Knoten-Inspektor (rechts):** Zeigt Initiator-Kette, Transfer/RAM, SWDM-v4-Last, CPU-Zeit und CDP-Unused-Anteil. Von hier lassen sich einzelne Knoten direkt isolieren, wiederherstellen oder deren Domain unter Safe-Domain-Schutz stellen.

### 4.3 4-Klassen-Audit & Deep-Clean
Strukturiert alle Browser-Artefakte in vier Schutz- und Risiko-Klassen:
- **K1 (System/Auth):** Kritische Session-, WebAuthn- und HSTS-Anker — immer gegen Bereinigung gesperrt.
- **K2 (First-Party):** Produktive App-Shell-Caches, IndexedDB-Stores und Kern-Stylesheets.
- **K3 (Ballast):** Ungenutzte Polyfills, verwaiste Cache-Buckets, Marketing-CSS und doppelte Bibliotheken.
- **K4 (Tracker/Beacons):** RTB-Bidding, Canvas/Audio-Fingerprinter, Session-Replay und Tracking-Pixel.

**Bedienung:**
- Fügen Sie unter **Safe-Domain-Schutzschicht** beliebige Origins hinzu (Standard: `auth.workspace.local`, `bank.example.de`, `docs.internal.local`). Artefakte auf geschützten Domains sind selbst bei `K4`-Einstufung immun gegen Deep-Clean.
- Aktivieren Sie **CDP-Coverage-Modus (JS/CSS)**, um genutzte vs. ungenutzte Byte-Anteile je Ressource einzublenden.
- Nutzen Sie **Sichere K3/K4 markieren** und anschließend **Deep-Clean ausführen** für eine sichere Massenbereinigung.

### 4.4 Fix / Regeln / A/B-Benchmark
- **DNR-Regeln:** Aktivieren/deaktivieren Sie Regeln per Schalter oder erstellen Sie über **+ Eigene DNR-Regel hinzufügen** eigene `block`-, `redirect`- oder `modifyHeaders`-Regeln.
- **Dry-Run-Simulator:** Berechnet nicht-destruktiv die erwarteten Einsparungen ($\Delta\text{RAM}$, $\Delta\text{Transfer}$, $\Delta\text{CO}_2\text{e}$, $\Delta\text{Latenz}$) sowie das Breakage-Risiko.
- **2PC-Canary-Übergang:**
  1. **Phase 1: Prepare (Canary):** Validiert das Regelset isoliert im Shadow-Kontext gegen Safe-Domain-Invarianten und synthetische Probes.
  2. **Phase 2: Commit (Atomar):** Übernimmt die Regeln atomar, neutralisiert ungeschützte `K4`-Tracker und versiegelt einen SHA-256-Checkpoint.
  3. **Abort / Rollback:** Verwirft vorbereitete Änderungen rückstandslos.
- **A/B-Benchmark-Center:** Führt eine Simulation mit $n = 30$ Durchläufen (Control A vs. AETHER B) durch und prüft die LCP-Verbesserung mittels Welch's t-Test auf statistische Signifikanz ($\alpha = 0.05$).

### 4.5 SHA-256 Time-Machine & Breakage-Oracle
- **Hash-verkettetes Ledger:** Jede Zustandsänderung erzeugt einen neuen Block, der über `prevHash` kryptografisch an den Vorgänger gebunden ist.
- **Manipulation & Verifikation:** Über **Manipulation testen** lässt sich ein Bit-Flip im letzten Block provozieren; **Hash-Kette kryptografisch prüfen** erkennt die Divergenz sofort und erlaubt ein sauberes **Reseal Chain**.
- **Time-Travel-Restore:** Jeder historische Block kann per **Restore** wiederhergestellt werden.
- **Breakage-Oracle:** Überwacht das Fehlerbudget (Schwellenwert $5.0\%$). Bei aktivem **Auto-Rollback** führt ein simulierter Fehler (**Breakage-Anomalie simulieren**) automatisch ein Rollback auf den letzten stabilen SHA-256-Checkpoint aus.

### 4.6 Self-Test & Export
- **4-teilige Verifikations-Suite:** Prüft auf Knopfdruck:
  1. SHA-256-Hash-Kette & Manipulations-Integrität
  2. SWDM-v4-Rechenmodell & Safe-Domain-/K1-Schutz-Invarianten
  3. 2PC-Canary- & Breakage-Oracle-Rollback-Symmetrie
  4. MV3-Manifest, DNR-Regelschema & ZIP-CRC-32-Integrität
- **Sprache & Theme:** Umschaltung zwischen **Deutsch (DE)** / **English (EN)** sowie **Dunkel** / **Hell** (auch jederzeit über die Kopfzeile erreichbar).
- **Downloads:** Strukturierter Audit-Export als `.json`, `.csv`, `.md` sowie Download von `aether-mv3-extension.zip`.

---

## 5. Globale Tastenkürzel & Notfallmechanismen

| Tastenkürzel | Funktion | Beschreibung |
|---|---|---|
| `Alt + Shift + S` | **Side Panel Cockpit** | Öffnet/schließt das ausfahrbare Cockpit mit Schnellschaltern für den aktiven Origin (`Safe-Domain`, `CDP`, `Oracle`, `Quick-Clean`, `Panic`). |
| `Alt + Shift + R` | **Emergency Panic Circuit Breaker** | Schaltet sofort in den **Pass-Through-Modus**: Alle Hygiene-Regeln werden pausiert, der Zustand auf den sicheren Ausgangspunkt zurückgesetzt und der Vorfall per SHA-256 protokolliert. Erneutes Drücken aktiviert die Engine wieder. |
| `Esc` | **Schließen** | Schließt geöffnete Modale oder das Side Panel Cockpit. |

---

## 6. Wissenschaftliches Modell (SWDM v4) & Kryptografie

### Sustainable Web Design Model (SWDM v4)
Die Emissionsberechnung berücksichtigt sowohl Betriebsenergie (*Operational*) als auch graue Energie (*Embodied*) über die Segmente Rechenzentrum (DC), Netzwerk (Net) und Endgerät (Dev). Für eine effektive Datenmenge $D_{\text{GB}}$ gilt mit der globalen Netzintensität $I = 494\,\text{g}\,\text{CO}_2\text{e}/\text{kWh}$ und dem Green-Hosting-Faktor $g \in \{0, 1\}$:

$$E_{\text{op}} = D_{\text{GB}} \cdot \big(0.055 \cdot (1 - g) + 0.059 + 0.080\big)\,\text{kWh}$$

$$E_{\text{emb}} = D_{\text{GB}} \cdot (0.012 + 0.013 + 0.081)\,\text{kWh}$$

$$C_{\text{total}} = (E_{\text{op}} + E_{\text{emb}}) \cdot I\quad [\text{g}\,\text{CO}_2\text{e}]$$

Standardmäßig wird ein Wiederkehrer-Anteil von $25\%$ (mit $2\%$ verbleibendem Datentransfer aus dem Cache) berücksichtigt.

### Kryptografische Integrität
Alle Checkpoints der Time-Machine werden über `crypto.subtle.digest('SHA-256', ...)` (bzw. einen integrierten Pure-JS-SHA-256-Fallback in restriktiven Sandbox-Umgebungen) verkettet:

$$H_i = \text{SHA256}\big(\text{index}_i \parallel \text{timestamp}_i \parallel \text{action}_i \parallel \text{detail}_i \parallel H_{i-1} \parallel \text{snapshot}_i\big)$$

---

## 7. Export-Formate & Self-Test-Verifikation

| Datei | Inhalt |
|---|---|
| `aether-audit-report.json` | Vollständiger Maschinen-Report (KPIs, SWDM v4, Safe-Domains, Inventar, DNR-Regeln, SHA-256-Ledger) |
| `aether-inventory-audit.csv` | Tabellen-Export aller Artefakte inkl. Klasse, Größe, RAM, CPU, CDP-Unused-Anteil und CO$_2$e |
| `aether-audit-report.md` | Management-Zusammenfassung als Markdown-Dokument |
| `aether-mv3-extension.zip` | Direkt entpackbares Chrome/Edge/Brave Manifest-V3-Paket mit PNG-Icons und CRC-32-Header |

---

## 8. Repository-Struktur & Lizenz

Empfohlene minimale Struktur für Ihr GitHub-Repository:

```text
aether-browser-hygiene/
├── index.html                   # Kopie oder Umbenennung von aether_hygiene_engine.html (für GitHub Pages)
├── aether_hygiene_engine.html   # Eigenständige Single-File-Anwendung
└── README.md                    # Vollständige Projektdokumentation & Bedienungsanleitung
```

### Lizenz (MIT)
Dieses Projekt steht unter der **MIT-Lizenz**. Nutzung, Anpassung und Weiterverteilung sind unter Beibehaltung des Lizenzhinweises frei möglich.