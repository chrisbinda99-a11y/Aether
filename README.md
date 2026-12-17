# AETHER — Scientific Browser Hygiene Engine

**AETHER** ist eine evidenzbasierte, vollständig offline-fähige Browser-Forensik-, Reparatur- & Self-Healing-Suite (Web-App, Manifest-V3-Erweiterung & portable Windows-Desktop-`.exe`).

- **100 % Lokal & Zero-Telemetry:** Alle Berechnungen, Benchmarks, Rollback-Prüfungen und Exporte laufen lokal ohne externe CDN-Abhängigkeiten.
- **Kryptografische Sicherheit:** Verwendet **FIPS 180-4 SHA-256** mit kanonischer JSON-Serialisierung (`stableStringify`) zur unveränderlichen Hash-Ketten-Verankerung aller Transaktionen.
- **Wissenschaftliche Evidenz:** Misst Main-Thread-Blockaden via W3C **Long Animation Frames (LoAF)**, Emissionsbilanzen via **SWDM v4** und statistische Verbesserungen per zweiseitigem **Welch's t-Test**.

---

## Inhaltsverzeichnis

1. [Alle 7 Module im Überblick](#alle-7-module-im-überblick)
2. [Tastenkürzel](#tastenkürzel)
3. [SWDM v4 Mathematik](#swdm-v4-mathematik)
4. [Windows-11 System-Tray & In-App-Autostart](#windows-11-system-tray--in-app-autostart)
5. [1-Klick Windows-EXE bauen (`BUILD_AETHER_EXE.bat`)](#1-klick-windows-exe-bauen-build_aether_exebat)
6. [Microsoft-Store- & MSIX-Paketierung](#microsoft-store---msix-paketierung)
7. [Manifest-V3-Erweiterung installieren](#manifest-v3-erweiterung-installieren)
8. [Entwicklung, Tests, Privacy-Audit & CI](#entwicklung-tests-privacy-audit--ci)
9. [Weitere Dokumente](#weitere-dokumente)

---

## Alle 7 Module im Überblick

| Modul | Funktion |
| :--- | :--- |
| **1. Mission Control** | Globaler Browser-Health-Index, Host-Browser-Telemetrie, SWDM-v4-4-Segment-Aufschlüsselung mit interaktivem **Wiederkehrer-Regler (0–100 %)**, Green-Hosting-Schalter, K3+K4 Safe-Clean und Live-Watchdog-Steuerung. |
| **2. Dependency Radar (WebGraph)** | Interaktiver DOM-/Skript-Abhängigkeitsgraph (AdGraph/WebGraph-Methodik) mit **Radar-Ringe** / **Cluster**-Layout, Node-Drag & Drop (`AbortController`-verwaltet ohne Listener-Lecks) und Direktinspektor. |
| **3. Audit & Deep-Clean** | 4-Klassen-Evidenz-Taxonomie (`Essentiell`, `Mixed`, `Konditional`, `Redundant / Defekt`) über LoAF, Fehler-Loops, Tracker, Cookies/Storage, Extensions, Lesezeichen und Berechtigungen inkl. CDP-Coverage-Ansicht. |
| **4. DSGVO & Consent-Autopilot (MAPE-K)** | Vollautomatischer, 100 % legaler Closed-Loop-Regelkreis nach **DSGVO Art. 21 Abs. 5 / Art. 7 Abs. 3 & TDDDG § 25** (GPC/ADPC, Same-Site-1P-Referer-Hygiene, Universal-CMP- & **CFI**-Diagnose, Negative-Guard Auto-Reject, **`SCROLL_UNLOCK`**, **`OVERLAY_UNBLOCK`**, **`STALL_RECOVERY`** mit max. **1× Reload / 10 Min. (`SAFE_FALLBACK`)**, **Ephemeral Tab-Close Auto-Purge** ohne Paywall-Umgehung sowie Zero-PII Art.-21-Dossier-Export). *Hinweis: Technisches Datenschutz-Werkzeug, keine Rechtsberatung.* |
| **5. Fixes, Regeln & A/B-Benchmark** | Wissenschaftliche Profile (`conservative`, `balanced`, `strict`), Scheduler, Safe-Domain-Whitelist, Custom-DNR-Editor sowie reproduzierbarer **Welch's t-Test** mit Freiheitsgraden ($\nu$), exaktem $p$-Wert, **Cohen's $d$**, **Hedges' $g$**, **95 %-Konfidenzintervall** und deterministischem **Mulberry32-Seed**. |
| **6. Time-Machine (Rollback Ledger)** | Kryptografisch verkettete Transaktionshistorie mit `preState`/`postState`-Diff, integritätsgeprüftem Rollback, Domain-Quarantäne, Manuell-Checkpoints sowie Tamper- & Reseal-Labor. |
| **7. Self-Test & Export** | Integrierte 10-Punkte-Selbsttest-Suite (inkl. NIST `"abc"` SHA-256-Testvektor, SWDM v4, Welch t-Test, MAPE-K Consent-Autopilot, Cross-Browser-Compat, Overlay-/Scroll-Unblock & `SAFE_FALLBACK`), **Desktop/Tray/Win11-Autostart-Konfiguration**, DE/EN- & Hell/Dunkel-Einstellungen, JSON/CSV/Markdown-Exporte, **Chromium-MV3- & Firefox-WebExtension-ZIP-Generator** sowie **1-Click Windows EXE Builder**. |

---

## Tastenkürzel

| Tastenkürzel | Aktion |
| :--- | :--- |
| **`Alt + Shift + S`** | Öffnet bzw. schließt das kompakte **Side Panel Cockpit** |
| **`Alt + Shift + R`** | Löst den **Emergency Panic Circuit Breaker** aus (`< 200 ms`, speichert `prePanicSnapshot`) — erneutes Auslösen führt **Panic-Resume** zur verlustfreien Wiederherstellung aus |
| **`Esc`** | Schließt geöffnete Modale (Dry-Run-Simulator) oder das Side Panel |

---

## SWDM v4 Mathematik

Das **Sustainable Web Design Model v4 (SWDM v4)** modelliert die Betriebs- und graue Energie pro Gigabyte übertragenem Datenvolumen ($I = 494\,\text{g}\,\text{CO}_2\text{e}/\text{kWh}$):

$$D_{\text{eff}} = D_{\text{Bytes}} \cdot \big((1 - r_{\text{return}}) + r_{\text{return}} \cdot r_{\text{cache}}\big), \qquad D_{\text{GB}} = \frac{D_{\text{eff}}}{1024^3}$$

$$E_{\text{op}} = D_{\text{GB}} \cdot \big(0.055 \cdot (1 - g) + 0.059 + 0.080\big)\,\text{kWh}$$

$$E_{\text{emb}} = D_{\text{GB}} \cdot (0.012 + 0.013 + 0.081)\,\text{kWh}$$

$$C_{\text{total}} = (E_{\text{op}} + E_{\text{emb}}) \cdot 494 \quad [\text{g}\,\text{CO}_2\text{e}]$$

- **$g \in [0, 1]$ (`greenHosting`):** Wirkt ausschließlich auf die Rechenzentrums-Betriebsenergie (*DC Ops*).
- **Analytische Prüf-Invariante ($D_{\text{GB}} = 1.0$, $0\%$ Wiederkehrer):**
  - $g = 0 \implies 148.200\,\text{g}\,\text{CO}_2\text{e}$
  - $g = 1 \implies 121.030\,\text{g}\,\text{CO}_2\text{e}$

---

## Windows-11 System-Tray & In-App-Autostart

Die Windows-Desktop- und Store-Version (`build_aether_exe.py`) bietet:

- **Natives Win32 System-Tray-Icon (`Shell_NotifyIconW`):** Minimiert beim Klick auf Schließen (`X`) standardmäßig in den Infobereich statt die Hintergrund-Überwachung zu beenden; Linksklick/Doppelklick holt das Fenster zurück; Rechtsklick bietet *AETHER öffnen*, *Quick K3+K4 Safe-Clean*, *Emergency Panic (Häkchen)*, *Autostart mit Windows 11 (Häkchen)* und *Vollständig beenden (Quit)*.
- **Windows Single-Instance-Mutex (`Local\AETHER_Scientific_Browser_Hygiene_SingleInstance`):** Erneutes Starten der Anwendung fokussiert automatisch das bestehende Fenster über einen Loopback-Restore-Token ohne doppelte Tray-Symbole.
- **Dual-Mode Windows-11 Autostart:** Schaltet im Tab *Self-Test & Export* wahlweise klassischen Benutzer-Autostart (`HKCU\...\Run\AETHERHygieneEngine`, inkl. `StartupApproved\Run`-Prüfung) oder im Microsoft Store die MSIX `StartupTask` (`AETHERStartupTask`) — optional mit `--minimized`. Persistenz erfolgt schreibsicher unter `%LOCALAPPDATA%\AETHER\settings.json`.

---

## 1-Klick Windows-EXE bauen (`BUILD_AETHER_EXE.bat`)

Kein Terminal- oder Entwicklerwissen erforderlich:

1. Lade in AETHER unter **Self-Test & Export** über **„1-Click Windows EXE Builder herunterladen (`aether-exe-builder.zip`)"** das Komplettpaket herunter (alternativ klone dieses Repository).
2. Entpacke das ZIP-Archiv in einen beliebigen Ordner.
3. Mache einen **Doppelklick auf `BUILD_AETHER_EXE.bat`**.

Was passiert automatisch:
- Erkennt Python 3.10+ (`py -3`, `python`, `python3`) oder installiert Python 3.12 bei Bedarf über `winget`.
- Legt eine saubere, lokale `.venv_build` an (ohne das System-Python zu verändern).
- Erstellt ein Multi-Size-Windows-`.ico` (`16`, `32`, `48`, `64`, `256` px) rein in Python.
- Baut `dist\AETHER-Hygiene-Engine.exe` im nativen **Edge WebView2**-Modus (mit automatischem `--mode app`-Fallback), System-Tray, Win11-Autostart und neutraler Windows-Versionsressource (`packaging/version_info.txt`).
- Gibt Dateigröße + **SHA-256-Prüfsumme** aus und öffnet automatisch den Windows Explorer mit markierter `.exe`.

---

## Microsoft-Store- & MSIX-Paketierung

```powershell
python packaging/generate_store_assets.py   # Erzeugt alle 6 Pflicht-PNGs in packaging/msix/Assets/
.\packaging\build_msix.ps1                   # Baut signierbares AETHER-Hygiene-Engine.msix + SHA256SUMS.txt
```

Alle Details zu Partner-Center-Identität, Altersfreigabe (`USK 0 / IARC 3+`) und Einreichung stehen im [`STORE_SUBMISSION_GUIDE.md`](./STORE_SUBMISSION_GUIDE.md).

---

## Cross-Browser-Erweiterung installieren (Chromium & Firefox)

### Option A: Mozilla Firefox (`aether-firefox-extension.zip`)
1. Im Tab **Self-Test & Export** auf **„Firefox-Extension (.zip)“** klicken und `aether-firefox-extension.zip` vollständig entpacken.
2. In Firefox die Adresse **`about:debugging#/runtime/this-firefox`** aufrufen.
3. Auf **„Temporäres Add-on laden…“** klicken und im entpackten Ordner die Datei **`manifest.json`** auswählen.
4. Über **`Alt + Shift + S`** öffnet sich die native **Firefox Sidebar** (`sidebar_action`), `all_frames: true` greift auch in eingebettete CMP-Iframes, `browser.webRequest` / DNR setzt `Sec-GPC: 1`, `Referer` wird ausschließlich auf Cross-Site-Drittanbieter-Requests entfernt (Same-Site-Navigation bleibt intakt), `SCROLL_UNLOCK` / `OVERLAY_UNBLOCK` / `STALL_RECOVERY` entsperren blockierte Rubriken (max. 1× Reload / 10 Min.), und beim Schließen des letzten Same-Site-Tabs bereinigt `browsingData.remove({ hostnames })` den Ephemeral-Container. Über **„Sperren jetzt prüfen & lösen“** in der Sidebar lässt sich die Entsperrung auch manuell auslösen.

### Option B: Chrome / Edge / Brave (`aether-mv3-extension.zip`)
1. Im Tab **Self-Test & Export** auf **„MV3-Extension (.zip)“** klicken und die Datei `aether-mv3-extension.zip` entpacken.
2. In Chrome, Edge oder Brave `chrome://extensions` öffnen.
3. **Entwicklermodus** aktivieren → **„Entpackte Erweiterung laden“** wählen → entpackten Ordner selektieren.
4. **`Alt + Shift + S`** öffnet das native Side Panel; `all_frames: true` + `match_origin_as_fallback` arbeiten in Frames & Shadow DOM. Die exportierten `rules/aether_dnr_rules.json` & `rules/aether_privacy_signals.json` enthalten ausschließlich aktive Regeln (pausierte Regeln liegen getrennt in `rules/aether_dnr_paused_rules.json`), senden `Sec-GPC: 1` (optional `ADPC`), bereinigen `Referer` ausschließlich bei `domainType: "thirdParty"`, schützen Safe-Domains und aktivieren den autonomen MAPE-K Consent-Autopiloten inkl. `OVERLAY_UNBLOCK`, `SCROLL_UNLOCK`, `STALL_RECOVERY` & Ephemeral Tab-Close Auto-Purge.

---

## Entwicklung, Tests, Privacy-Audit & CI

```bash
npm install
npx tsx --test src/core/engine.test.ts   # Alle Unit-Tests (SWDM v4, Welch t-Test, FIPS 180-4 SHA-256, MV3, Desktop-Bridge)
npm run lint                              # TypeScript Typprüfung
npm run build                             # Erzeugt dist/ + offline standalone aether_hygiene_engine.html
npm run verify:privacy                    # Zero-Trace OPSEC-Check (0 E-Mails, 0 User-Pfade, 0 Secrets, 0 CDNs)
```

- **Steriler Cloud-Release-Build:** Der Workflow [`.github/workflows/release-windows-store.yml`](./.github/workflows/release-windows-store.yml) läuft vollständig isoliert auf `windows-latest`, verifiziert Privacy-Regeln, baut EXE + Store-PNGs + MSIX + `SHA256SUMS.txt` und lädt ein sauberes Release-Artifact hoch.

---

## Weitere Dokumente

- [`USER_MANUAL.md`](./USER_MANUAL.md) — Vollständige zweisprachige Bedienungsanleitung (Installation, Tray, Autostart, alle 6 Module, Formeln, FAQ)
- [`PRIVACY.md`](./PRIVACY.md) — Datenschutzerklärung für Microsoft Store & Chrome Web Store
- [`STORE_SUBMISSION_GUIDE.md`](./STORE_SUBMISSION_GUIDE.md) — Einreichungs-Checkliste & Partner-Center-Texte
- [`THIRD_PARTY_LICENSES.md`](./THIRD_PARTY_LICENSES.md) — Open-Source-Lizenzverzeichnis
- [`LICENSE`](./LICENSE) — MIT-Lizenz (`AETHER Contributors`)

