# Third-Party Open Source Licenses — AETHER

AETHER itself is licensed under the **MIT License** (see `LICENSE`).  
Below is the inventory of runtime, build, and optional Windows desktop packaging dependencies used by AETHER.

---

## Runtime & Build Dependencies (JavaScript / TypeScript)

| Package | Version | License | Purpose |
| :--- | :--- | :--- | :--- |
| `react` | `^19.0.1` | MIT | UI Component Framework |
| `react-dom` | `^19.0.1` | MIT | DOM Rendering |
| `lucide-react` | `^0.546.0` | ISC | Local SVG Icon Set |
| `vite` | `^8.3.0` | MIT | Frontend Bundler |
| `@vitejs/plugin-react` | `^6.1.1` | MIT | Vite React Transform |
| `tailwindcss` | `^4.3.3` | MIT | Utility CSS Framework |
| `@tailwindcss/vite` | `^4.3.3` | MIT | Vite Tailwind Plugin |
| `autoprefixer` | `^10.4.21` | MIT | CSS Vendor Prefixing |
| `esbuild` | `^0.28.0` | MIT | JS/TS Transpiler & Minifier |
| `typescript` | `^7.0.2` | Apache-2.0 | Static Type Checking |
| `tsx` | `^4.21.0` | MIT | TypeScript Test & Script Runner |
| `express` | `^4.21.2` | MIT | Workspace Dev Dependency (not bundled into standalone/EXE/MSIX artifacts) |
| `dotenv` | `^17.2.3` | BSD-2-Clause | Workspace Env Loader (not bundled into standalone/EXE/MSIX artifacts) |
| `@google/genai` | `^2.4.0` | Apache-2.0 | Workspace Template Dependency (not invoked or bundled into offline AETHER runtime) |

---

## Optional Windows Desktop Packaging Dependencies (Python / Windows SDK)

Used only during Windows `.exe` / `.msix` compilation via `build_aether_exe.py` and `packaging/build_msix.ps1`:

| Component | License | Purpose |
| :--- | :--- | :--- |
| Python Standard Library (3.10–3.12) | PSF License | Local loopback microserver, pure-Python PNG/ICO generator, Win32 `ctypes` System-Tray (`Shell_NotifyIconW`) & `winreg` autostart |
| `PyInstaller` | GPL-2.0 with Bootloader Exception | Packages Python desktop launcher + standalone HTML into a single executable |
| `pywebview` (optional in `webview` mode) | BSD-3-Clause | Native desktop window wrapper around Microsoft Edge WebView2 |
| Microsoft Edge WebView2 Runtime | Proprietary (System Component on Windows 11) | Built-in OS HTML/CSS/JS rendering host |
