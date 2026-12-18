# AETHER — Scientific Browser Hygiene Engine

**AETHER** ist eine evidenzbasierte, vollständig offline-fähige Browser-Forensik-, Datenschutz- & Self-Healing-Suite.

- **100 % Lokal & Zero-Telemetry:** Alle Berechnungen, Audits, Rollback-Prüfungen und Exporte laufen lokal im Browser ohne externe CDN- oder Tracking-Abhängigkeiten.
- **Zero-PII & Kryptografische Integrität:** Verwendet **FIPS 180-4 SHA-256** mit kanonischer JSON-Serialisierung (`stableStringify`) zur manipulationssicheren Hash-Ketten-Verankerung aller Transaktionen.
- **Wissenschaftliche Evidenz:** Misst Main-Thread-Blockaden via W3C **Long Animation Frames (LoAF)**, Emissionsbilanzen via **SWDM v4** und statistische Effekte per zweiseitigem **Welch's t-Test**.

---

## Inhaltsverzeichnis

1. [Alle 7 Module im Überblick](#alle-7-module-im-überblick)
2. [Tastenkürzel](#tastenkürzel)
3. [SWDM v4 Mathematik](#swdm-v4-mathematik)
4. [Datenschutz- & Sicherheitsgarantien](#datenschutz---sicherheitsgarantien)
5. [Lokale Entwicklung, Tests & Verifikation](#lokale-entwicklung-tests--verifikation)
6. [Weitere Dokumente](#weitere-dokumente)

---

## Alle 7 Module im Überblick

| Modul | Funktion |
| :--- | :--- |
| **1. Mission Control** | Globaler Browser-Health-Index, Host-Browser-Telemetrie, SWDM-v4-4-Segment-Aufschlüsselung mit interaktivem **Wiederkehrer-Regler (0–100 %)**, Green-Hosting-Schalter, K3+K4 Safe-Clean und Live-Watchdog-Steuerung. |
| **2. Dependency Radar (WebGraph)** | Interaktiver DOM-/Skript-Abhängigkeitsgraph (AdGraph/WebGraph-Methodik) mit **Radar-Ringe**- & **Cluster**-Layout, Node-Drag & Drop (`AbortController`-verwaltet ohne Listener-Lecks) und Direktinspektor. |
| **3. Audit & Deep-Clean** | 4-Klassen-Evidenz-Taxonomie (`Essentiell`, `Mixed`, `Konditional`, `Redundant / Defekt`) über LoAF, Fehler-Loops, Tracker, Cookies/Storage, Berechtigungen und Coverage-Analysen. |
| **4. DSGVO & Consent-Autopilot (MAPE-K)** | Automatisierter Closed-Loop-Regelkreis nach **DSGVO Art. 21 Abs. 5 / Art. 7 Abs. 3 & TDDDG § 25** (GPC/ADPC-Signale, Same-Site-1P-Referer-Hygiene, Universal-CMP- & **CFI**-Fairness-Diagnose, Negative-Guard Auto-Reject, **`SCROLL_UNLOCK`**, **`OVERLAY_UNBLOCK`**, **`STALL_RECOVERY`** mit max. **1× Reload / 10 Min. (`SAFE_FALLBACK`)**, **Ephemeral Tab-Close Auto-Purge** ohne Paywall-Umgehung sowie Zero-PII Art.-21-Dossier-Export). *Hinweis: Technisches Datenschutz-Werkzeug, keine Rechtsberatung.* |
| **5. Fixes, Regeln & A/B-Benchmark** | Wissenschaftliche Profile (`conservative`, `balanced`, `strict`), Scheduler, Safe-Domain-Whitelist, Custom-DNR-Editor sowie reproduzierbarer **Welch's t-Test** mit Freiheitsgraden ($\nu$), exaktem $p$-Wert, **Cohen's $d$**, **Hedges' $g$**, **95 %-Konfidenzintervall** und deterministischem **Mulberry32-Seed**. |
| **6. Time-Machine (Rollback Ledger)** | Kryptografisch verkettete Transaktionshistorie mit `preState`/`postState`-Diff, integritätsgeprüftem Rollback, Domain-Quarantäne, Manuell-Checkpoints sowie Tamper- & Reseal-Labor. |
| **7. Self-Test & Audit-Export** | Integrierte 10-Punkte-Selbsttest-Suite (inkl. NIST `"abc"` SHA-256-Testvektor, 2PC-Canary, Breakage Oracle, SWDM v4, Welch t-Test, MAPE-K Consent-Autopilot, Cross-Browser-Compat & Overlay-/Scroll-Unblock), DE/EN- & Hell/Dunkel-Einstellungen sowie wissenschaftliche JSON-, CSV- und Markdown-Berichtsexporte. |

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

## Datenschutz- & Sicherheitsgarantien

- **Zero-Telemetry & Offline-Architektur:** Keine externen Schriftarten, keine Analyse-Skripte, keine CDNs und keine automatische Datenübertragung an Dritte.
- **Safe-Domain-Invariante (K1):** Authentifizierungs-, Banking- und ausdrücklich geschützte Domains werden per `NO_OP` strikt geschützt und niemals verändert.
- **Anti-Breakage & Anti-Loop:** Jede Regeländerung durchläuft Dry-Run, 2PC-Canary und Breakage-Oracle-Prüfung; automatische Reloads bei blockierten dynamischen Portalen sind strikt auf **maximal 1× pro 10 Minuten** pro Origin begrenzt (`SAFE_FALLBACK`).
- **Keine Paywall-Umgehung:** Bei „Pay-or-Okay“- bzw. Pur-Abo-Wänden erfolgt ausdrücklich keine Umgehung, sondern lediglich transparente Analyse und optionale Ephemeral-Tab-Hygiene.
- **Rechtlicher Hinweis:** AETHER ist ein technisches Analyse- und Datenschutz-Werkzeug und stellt **keine Rechtsberatung** dar.

---

## Lokale Entwicklung, Tests & Verifikation

Voraussetzung: **Node.js 20+** (empfohlen: Node.js 22 LTS).

```bash
npm install
npm run dev                               # Lokaler Entwicklungsserver auf http://localhost:3000
npx tsx --test src/core/engine.test.ts    # Alle Unit-Tests (SWDM v4, Welch t-Test, FIPS 180-4 SHA-256, MAPE-K, Compat)
npm run lint                              # TypeScript Typprüfung (tsc --noEmit)
npm run build                             # Produktions-Build (dist/ + offlinefähige Single-File-HTML)
npm run verify:privacy                    # Zero-Trace OPSEC-Check (0 E-Mails, 0 User-Pfade, 0 Secrets, 0 CDNs)
```

---

## Weitere Dokumente

- [`PRIVACY.md`](./PRIVACY.md) — Datenschutzerklärung & Zero-Telemetry-Verpflichtung
- [`THIRD_PARTY_LICENSES.md`](./THIRD_PARTY_LICENSES.md) — Open-Source-Lizenzverzeichnis
- [`LICENSE`](./LICENSE) — MIT-Lizenz (`AETHER Contributors`)
