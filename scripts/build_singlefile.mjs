import fs from 'node:fs';
import path from 'node:path';

const rootDir = path.resolve(import.meta.dirname, '..');
const distDir = path.join(rootDir, 'dist');
const distHtmlPath = path.join(distDir, 'index.html');
const outRootHtml = path.join(rootDir, 'aether_hygiene_engine.html');
const outPublicHtml = path.join(rootDir, 'public', 'aether_hygiene_engine.html');

if (!fs.existsSync(distHtmlPath)) {
  throw new Error(`dist/index.html not found at ${distHtmlPath}. Run vite build first.`);
}

let html = fs.readFileSync(distHtmlPath, 'utf8');

// Inline stylesheet link tags produced by Vite
html = html.replace(
  /<link\b[^>]*rel=["']stylesheet["'][^>]*>/gi,
  (tag) => {
    const hrefMatch = tag.match(/\bhref=["']([^"']+)["']/i);
    if (!hrefMatch) return tag;
    const rel = hrefMatch[1].replace(/^\//, '');
    const cssPath = path.join(distDir, rel);
    if (!fs.existsSync(cssPath)) {
      throw new Error(`Referenced stylesheet missing in dist: ${cssPath}`);
    }
    const css = fs.readFileSync(cssPath, 'utf8');
    return `<style>\n${css}\n</style>`;
  }
);

// Inline module script tags produced by Vite
html = html.replace(
  /<script\b[^>]*type=["']module["'][^>]*><\/script>/gi,
  (tag) => {
    const srcMatch = tag.match(/\bsrc=["']([^"']+)["']/i);
    if (!srcMatch) return tag;
    const rel = srcMatch[1].replace(/^\//, '');
    const jsPath = path.join(distDir, rel);
    if (!fs.existsSync(jsPath)) {
      throw new Error(`Referenced module script missing in dist: ${jsPath}`);
    }
    const js = fs.readFileSync(jsPath, 'utf8');
    // Escape </script inside JS bundle safely
    const safeJs = js.replace(/<\/script/gi, '<\\/script');
    return `<script type="module">\n${safeJs}\n</script>`;
  }
);

// Strip crossorigin/modulepreload hints to external assets if any remain
html = html.replace(/<link\s+rel="modulepreload"[^>]*>/gi, '');

// Remove any workspace attachment folder copied by Vite from public/assets/
const distAiStudioDir = path.join(distDir, 'assets', 'aistudio');
if (fs.existsSync(distAiStudioDir)) {
  fs.rmSync(distAiStudioDir, { recursive: true, force: true });
}

// Guard against accidental CDN leakage
const forbidden = [
  'cdn.' + 'tailwindcss.com',
  'fonts.' + 'googleapis.com',
  'fonts.' + 'gstatic.com',
];
for (const token of forbidden) {
  if (html.includes(token)) {
    throw new Error(`Forbidden external CDN reference found in standalone HTML: ${token}`);
  }
}

fs.writeFileSync(outRootHtml, html, 'utf8');
fs.mkdirSync(path.dirname(outPublicHtml), { recursive: true });
fs.writeFileSync(outPublicHtml, html, 'utf8');

// Also keep public copies of BUILD_AETHER_EXE.bat & build_aether_exe.py synced for UI fetch()
for (const filename of ['BUILD_AETHER_EXE.bat', 'build_aether_exe.py']) {
  const srcFile = path.join(rootDir, filename);
  if (fs.existsSync(srcFile)) {
    fs.copyFileSync(srcFile, path.join(rootDir, 'public', filename));
    fs.copyFileSync(srcFile, path.join(distDir, filename));
  }
}
fs.copyFileSync(outRootHtml, path.join(distDir, 'aether_hygiene_engine.html'));

const kb = (Buffer.byteLength(html, 'utf8') / 1024).toFixed(1);
console.log(`[singlefile] Built offline zero-CDN standalone aether_hygiene_engine.html (${kb} KB)`);
