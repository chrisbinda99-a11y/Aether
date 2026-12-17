import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';

const rootDir = path.resolve(import.meta.dirname, '..');

const TEXT_EXTENSIONS = new Set([
  '.ts',
  '.tsx',
  '.js',
  '.mjs',
  '.cjs',
  '.json',
  '.html',
  '.css',
  '.py',
  '.bat',
  '.ps1',
  '.xml',
  '.md',
  '.txt',
  '.yml',
  '.yaml',
  '',
]);

const SKIP_DIRS = new Set([
  'node_modules',
  '.git',
  '.venv_build',
  'dist_exe',
  'coverage',
  '.playwright-cli',
]);

// Build forbidden patterns dynamically so this verification script remains clean itself
const STUDIO_DOT = '.' + 'aistudio';
const STUDIO_ASSETS = 'assets/' + 'aistudio';
const STUDIO_META = 'AIS_METADATA_' + 'SECTION';
const STUDIO_MEDIA_PREFIX = 'step_' + '\\d+_media_';

const CDN_PATTERNS = [
  'cdn.' + 'tailwindcss.com',
  'fonts.' + 'googleapis.com',
  'fonts.' + 'gstatic.com',
  'googletagmanager.' + 'com',
  'google-analytics.' + 'com',
  'doubleclick.' + 'net',
  'unpkg.' + 'com',
  'cdn.jsdelivr.' + 'net',
  'cdnjs.cloudflare.' + 'com',
];

const RULES = [
  {
    name: 'Email address (PII)',
    regex: /\b[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}\b/gi,
  },
  {
    name: 'Local Windows user path',
    regex: /C:(?:\\|\/)Users(?:\\|\/)[A-Za-z0-9._-]+/gi,
  },
  {
    name: 'Local macOS/Linux user home path',
    regex: /(?:\/Users\/|\/home\/)[A-Za-z0-9._-]+/g,
  },
  {
    name: 'Private key or hardcoded API secret',
    regex: /AIza[0-9A-Za-z_-]{20,}|ghp_[0-9A-Za-z]{20,}|sk-[0-9A-Za-z]{20,}|BEGIN (?:RSA|OPENSSH|EC|PGP) PRIVATE KEY/g,
  },
  {
    name: 'Studio session or attachment trace',
    regex: new RegExp(
      `(?:${STUDIO_DOT.replace('.', '\\.')}|${STUDIO_ASSETS}|${STUDIO_META}|${STUDIO_MEDIA_PREFIX})`,
      'gi'
    ),
  },
  {
    name: 'External CDN or tracking URL',
    regex: new RegExp(
      CDN_PATTERNS.map((d) => d.replace(/\./g, '\\.')).join('|'),
      'gi'
    ),
  },
];

function isTextFile(filePath) {
  const base = path.basename(filePath);
  if (base === 'LICENSE') return true;
  const ext = path.extname(filePath).toLowerCase();
  return TEXT_EXTENSIONS.has(ext);
}

function collectReleaseFiles() {
  const files = [];

  const rootEntries = fs.readdirSync(rootDir, { withFileTypes: true });
  for (const entry of rootEntries) {
    if (SKIP_DIRS.has(entry.name)) continue;
    if (entry.name === STUDIO_DOT) continue;
    if (entry.name.startsWith('.env') && entry.name !== '.env.example') continue;

    const fullPath = path.join(rootDir, entry.name);
    if (entry.isFile()) {
      files.push(fullPath);
    } else if (entry.isDirectory()) {
      walkDir(fullPath, entry.name);
    }
  }

  function walkDir(dirPath, relTop) {
    const relFromRoot = path.relative(rootDir, dirPath).replace(/\\/g, '/');
    // Skip raw workspace prompt upload staging folder in public/ (excluded via .gitignore & stripped from dist/)
    if (relFromRoot === `public/${STUDIO_ASSETS}` || relFromRoot.startsWith(`public/${STUDIO_ASSETS}/`)) {
      return;
    }

    const entries = fs.readdirSync(dirPath, { withFileTypes: true });
    for (const entry of entries) {
      if (SKIP_DIRS.has(entry.name)) continue;
      const fullPath = path.join(dirPath, entry.name);
      if (entry.isDirectory()) {
        walkDir(fullPath, relTop);
      } else if (entry.isFile()) {
        files.push(fullPath);
      }
    }
  }

  return files;
}

function scanText(label, text, findings, options = {}) {
  for (const rule of RULES) {
    if (options.allowIgnoreRules && rule.name === 'Studio session or attachment trace') {
      continue;
    }
    const matches = text.match(rule.regex);
    if (matches && matches.length > 0) {
      findings.push({
        target: label,
        rule: rule.name,
        sample: matches.slice(0, 3).join(', '),
        count: matches.length,
      });
    }
  }
}

function decodeZipTextEntries(zipBuffer, zipLabel, findings) {
  const dv = new DataView(zipBuffer.buffer, zipBuffer.byteOffset, zipBuffer.byteLength);
  const decoder = new TextDecoder();
  let cursor = 0;
  let entryCount = 0;

  while (cursor + 4 <= zipBuffer.length) {
    const sig = dv.getUint32(cursor, true);
    if (sig !== 0x04034b50) break;
    const compSize = dv.getUint32(cursor + 18, true);
    const nameLen = dv.getUint16(cursor + 26, true);
    const extraLen = dv.getUint16(cursor + 28, true);
    const nameStart = cursor + 30;
    const dataStart = nameStart + nameLen + extraLen;
    const entryName = decoder.decode(zipBuffer.subarray(nameStart, nameStart + nameLen));
    const entryData = zipBuffer.subarray(dataStart, dataStart + compSize);
    entryCount += 1;

    if (isTextFile(entryName)) {
      const content = decoder.decode(entryData);
      scanText(`${zipLabel}:${entryName}`, content, findings);
    }
    cursor = dataStart + compSize;
  }
  return entryCount;
}

function resolveTsxCli(repoRoot = rootDir) {
  const tsxPkgPath = path.resolve(repoRoot, 'node_modules', 'tsx', 'package.json');
  if (!fs.existsSync(tsxPkgPath)) {
    throw new Error(`tsx package not found at ${tsxPkgPath}. Run npm install first.`);
  }
  const tsxPkg = JSON.parse(fs.readFileSync(tsxPkgPath, 'utf8'));
  const binRel = typeof tsxPkg.bin === 'string' ? tsxPkg.bin : tsxPkg.bin?.tsx;
  if (!binRel) {
    throw new Error(`Unable to resolve tsx CLI entry from ${tsxPkgPath}.`);
  }
  const tsxCliPath = path.resolve(path.dirname(tsxPkgPath), binRel);
  if (!fs.existsSync(tsxCliPath)) {
    throw new Error(`tsx CLI file not found at ${tsxCliPath}. Run npm install first.`);
  }
  return tsxCliPath;
}

function inspectGeneratedZips(findings) {
  const tsxCliPath = resolveTsxCli(rootDir);

  const inlineScript = [
    "import fs from 'node:fs';",
    "import { createInitialLedgerState } from './src/core/auditEngine';",
    "import { buildMv3ExtensionPackageEntries, buildUncompressedZip } from './src/core/mv3Bundle';",
    "import { buildDesktopExeBuilderZip } from './src/core/desktopExeBundle';",
    'const ledger = createInitialLedgerState();',
    "const mv3 = buildUncompressedZip(buildMv3ExtensionPackageEntries({ whitelists: ledger.whitelists, dynamicRules: ledger.dynamicRules, targetBrowser: 'chromium' }));",
    "const ffZip = buildUncompressedZip(buildMv3ExtensionPackageEntries({ whitelists: ledger.whitelists, dynamicRules: ledger.dynamicRules, targetBrowser: 'firefox' }));",
    "const pySource = fs.readFileSync('./build_aether_exe.py', 'utf8');",
    "const batSource = fs.readFileSync('./BUILD_AETHER_EXE.bat', 'utf8');",
    "const htmlSource = fs.existsSync('./aether_hygiene_engine.html') ? fs.readFileSync('./aether_hygiene_engine.html', 'utf8') : fs.readFileSync('./index.html', 'utf8');",
    "const exeZip = buildDesktopExeBuilderZip({ config: { mode: 'webview', exeName: 'AETHER-Hygiene-Engine', autoInstallDeps: true }, builderScriptSource: pySource, oneClickBatSource: batSource, standaloneHtmlContent: htmlSource });",
    'console.log(JSON.stringify({ mv3B64: Buffer.from(mv3).toString("base64"), ffB64: Buffer.from(ffZip).toString("base64"), exeZipB64: Buffer.from(exeZip).toString("base64") }));',
  ].join('\n');

  const rawOut = execFileSync(process.execPath, [tsxCliPath, '-e', inlineScript], {
    cwd: rootDir,
    encoding: 'utf8',
    maxBuffer: 64 * 1024 * 1024,
  });
  const parsed = JSON.parse(rawOut.trim().split('\n').pop());
  const mv3Buf = Buffer.from(parsed.mv3B64, 'base64');
  const ffBuf = Buffer.from(parsed.ffB64, 'base64');
  const exeBuf = Buffer.from(parsed.exeZipB64, 'base64');

  const mv3Count = decodeZipTextEntries(mv3Buf, 'aether-mv3-extension.zip', findings);
  const ffCount = decodeZipTextEntries(ffBuf, 'aether-firefox-extension.zip', findings);
  const exeCount = decodeZipTextEntries(exeBuf, 'aether-exe-builder.zip', findings);
  return { mv3Count, ffCount, exeCount };
}

function main() {
  const findings = [];

  // 1. Verify dist/ never ships prompt attachment artifacts
  const distStudioPath = path.join(rootDir, 'dist', 'assets', STUDIO_DOT.slice(1));
  if (fs.existsSync(distStudioPath)) {
    findings.push({
      target: 'dist/assets/' + STUDIO_DOT.slice(1),
      rule: 'Forbidden build output artifact',
      sample: distStudioPath,
      count: 1,
    });
  }

  // 2. Scan all repository source, packaging, docs, and built dist/ files
  const files = collectReleaseFiles();
  let scannedTextFiles = 0;
  for (const file of files) {
    if (!isTextFile(file)) continue;
    const rel = path.relative(rootDir, file).replace(/\\/g, '/');
    const content = fs.readFileSync(file, 'utf8');
    scannedTextFiles += 1;
    scanText(rel, content, findings, { allowIgnoreRules: rel === '.gitignore' });
  }

  // 3. Dynamically generate and inspect both ZIP exports
  const zipStats = inspectGeneratedZips(findings);

  if (findings.length > 0) {
    console.error(`[verify:privacy] FAILED with ${findings.length} violation(s):`);
    for (const f of findings) {
      console.error(`  - [${f.rule}] ${f.target} (${f.count}x): ${f.sample}`);
    }
    process.exit(1);
  }

  console.log(
    `[verify:privacy] PASSED: 0 emails, 0 user paths, 0 secrets, 0 Studio traces, 0 external CDNs across ${scannedTextFiles} text files + ${zipStats.mv3Count} Chromium ZIP entries + ${zipStats.ffCount} Firefox ZIP entries + ${zipStats.exeCount} EXE-Builder ZIP entries.`
  );
}

main();
