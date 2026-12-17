# Microsoft Store Partner Center Submission Guide — AETHER

Dieses Dokument beschreibt alle Schritte, Pflichtfelder und Zertifizierungsprüfungen für die Einreichung von **AETHER — Scientific Browser Hygiene Engine** im **Microsoft Partner Center**.

---

## 1. Steriler Release-Build (Empfohlen: GitHub Actions `windows-latest`)

Um sicherzustellen, dass das Store-Paket keinerlei lokale Umgebungsspuren enthält:

1. Lokal prüfen:
   ```bash
   npm ci
   npx tsx --test src/core/engine.test.ts
   npm run lint
   npm run build
   npm run verify:privacy
   ```
2. Git-Tag pushen oder den Workflow `.github/workflows/release-windows-store.yml` manuell über GitHub Actions auslösen.
3. Das fertige Artifact `AETHER-Store-Release-Windows-x64` enthält:
   - `AETHER-Hygiene-Engine.exe` (mit eingebetteter neutraler `packaging/version_info.txt` + Multi-Size `.ico` 16–256 px)
   - `AETHER-Hygiene-Engine.msix` (gepackt mit `AppxManifest.xml` & allen 6 Store-PNGs, sofern Windows SDK `MakeAppx.exe` auf dem Runner verfügbar ist)
   - `aether_hygiene_engine.html` (100 % Offline Single-File Web-Paket)
   - `SHA256SUMS.txt`

---

## 2. MSIX-Einreichung vs. Win32-EXE-Einreichung im Partner Center

### Option A: MSIX-Paket (Empfohlen — native Windows-11-StartupTask-Zertifizierung)
1. Im **Microsoft Partner Center** unter *Product management → Product Identity* die zugewiesenen Werte ablesen:
   - **Package/Identity/Name** (z. B. `12345Publisher.AETHERBrowserHygiene`)
   - **Package/Identity/Publisher** (z. B. `CN=XXXXXXXX-XXXX-XXXX-XXXX-XXXXXXXXXXXX`)
   - **Package/Properties/PublisherDisplayName**
2. Diese drei Werte in `packaging/msix/AppxManifest.xml` eintragen.
3. Auf einem Windows-11-Rechner (oder im Fork via CI) `.\packaging\build_msix.ps1` ausführen → erzeugt `dist_exe\AETHER-Hygiene-Engine.msix`.
4. Hinweis zur Signatur: Store-uploads über Partner Center werden durch Microsoft Store re-signiert; für lokales Sideloading vorher mit eigenem Code-Signing-Zertifikat (`signtool.exe sign`) testen.

### Option B: Klassische Win32-EXE-Einreichung (ohne MSIX-Verpackung)
1. Im Partner Center als App-Typ **Win32 (EXE)** wählen.
2. Die über `.github/workflows/release-windows-store.yml` erzeugte `AETHER-Hygiene-Engine.exe` (bzw. Installer-URL) hinterlegen.
3. Der Autostart nutzt in diesem Modus automatisch `HKCU\Software\Microsoft\Windows\CurrentVersion\Run\AETHERHygieneEngine` (keine Admin-Rechte nötig).

---

## 3. Partner Center Listing-Daten (Copy-Paste-Vorlage DE & EN)

### Allgemeine Metadaten
- **Kategorie / Category:** `Utilities & Tools` (Hilfsprogramme & Tools)
- **Unterkategorie:** `Developer tools` oder `System utilities`
- **Altersfreigabe / Age Rating (IARC):** **USK 0 / PEGI 3 / Everyone (IARC 3+)** (keine Gewalt, keine Nutzer-zu-Nutzer-Kommunikation, keine In-App-Käufe, keine Datenerhebung)
- **Mindest-Hardware / Systemanforderungen:** Windows 10 (19041+) oder Windows 11 (x64), Microsoft Edge WebView2 (vorinstalliert auf Windows 11), ca. 40 MB freier Speicherplatz
- **Offline-Fähigkeit:** Ja — 100 % offline nutzbar ohne Internetverbindung
- **Datenschutz-Erklärung:** Inhalte aus [`PRIVACY.md`](./PRIVACY.md) angeben (Deklaration im Store-Fragebogen: *„This app does not collect or transmit any user data“*)

### Deutsch (`de-DE`)
- **Titel:** `AETHER — Scientific Browser Hygiene Engine`
- **Kurzbeschreibung:**
  `Wissenschaftliche Browser-Forensik, CO2-Bilanzierung (SWDM v4), LoAF-Analyse & kryptografischer Rollback — 100 % lokal und offline.`
- **Langbeschreibung:**
  `AETHER analysiert Browser-Bloat, blockierende Skripte (W3C Long Animation Frames), Tracking-Ketten und Energieverbrauch nach dem Sustainable Web Design Model v4 (SWDM v4) vollständig lokal auf Ihrem Gerät — ohne Cloud-Upload, ohne Telemetrie und ohne externe Tracker.

  Highlights:
  • 6 wissenschaftliche Module: Mission Control, WebGraph Dependency Radar, 4-Klassen-Audit & Safe-Domain-Schutz, Fixes/DNR-Regel-Editor & Welch-t-Test A/B-Benchmark, FIPS 180-4 SHA-256 Time-Machine (Rollback-Ledger) und integrierte Self-Test- & Export-Suite.
  • Windows-11 System-Tray & Autostart: Läuft unauffällig im Infobereich weiter, lässt sich beim Schließen (X) in den Tray minimieren und optional direkt mit Windows 11 minimiert starten.
  • Manifest-V3-Export & Single-File-HTML: Erstellt mit einem Klick CSP-konforme MV3-Erweiterungspakete sowie JSON-/CSV-/Markdown-Auditberichte.`
- **Suchbegriffe (max. 7):**
  `Browser Hygiene`, `Performance Audit`, `Datenschutz`, `LoAF`, `SWDM v4`, `System Tray`, `Developer Tools`

### English (`en-US`)
- **Title:** `AETHER — Scientific Browser Hygiene Engine`
- **Short Description:**
  `Offline-first scientific browser forensics, SWDM v4 carbon accounting, W3C LoAF analysis, and SHA-256 rollback ledger.`
- **Long Description:**
  `AETHER audits browser bloat, main-thread blocking scripts (W3C Long Animation Frames), tracking dependency graphs, and energy/carbon footprint under the Sustainable Web Design Model v4 (SWDM v4) entirely locally on your Windows PC — zero cloud uploads, zero telemetry, zero external CDNs.

  Key Features:
  • Six integrated engineering modules: Mission Control, WebGraph Dependency Radar, 4-Class Evidence Audit & Safe-Domain Guard, DNR Rule Engine & Welch's t-test A/B Benchmark, FIPS 180-4 SHA-256 Time-Machine Rollback Ledger, and Built-in Self-Test & Export Suite.
  • Native Windows 11 System Tray & Autostart: Minimize to the notification area on Close (X), trigger Quick K3+K4 Safe-Clean or Emergency Panic directly from the tray menu, and enable optional Windows 11 autostart.
  • Portable & Extensible: Export strict CSP-compliant Manifest V3 browser extensions (.zip) and scientific JSON, CSV, or Markdown audit reports.`
- **Keywords (up to 7):**
  `browser hygiene`, `performance audit`, `privacy`, `carbon footprint`, `SWDM`, `system tray`, `devtools`

---

## 4. Visual Store Assets (`packaging/msix/Assets/`)

Alle 6 Pflicht-PNGs werden ohne Fremdrechte durch `python packaging/generate_store_assets.py` erzeugt:

| Datei | Pixelmaße | Zweck im Microsoft Store / MSIX |
| :--- | :--- | :--- |
| `Square44x44Logo.png` | `44 × 44` | Taskleiste, Startmenü-Liste & Tray-Zuordnung |
| `StoreLogo.png` | `50 × 50` | Microsoft Store Katalog-Symbol |
| `Square150x150Logo.png` | `150 × 150` | Mittlere Startmenü-Kachel |
| `Wide310x150Logo.png` | `310 × 150` | Breite Startmenü-Kachel |
| `Square310x310Logo.png` | `310 × 310` | Große Kachel & Store-Hero-Kachel |
| `SplashScreen.png` | `620 × 300` | Startbildschirm beim App-Start |
