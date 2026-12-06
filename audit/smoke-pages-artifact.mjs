import { spawn } from 'node:child_process';
import { copyFileSync, mkdirSync, mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const auditDir = dirname(fileURLToPath(import.meta.url));
const root = resolve(auditDir, '..');
const manifest = JSON.parse(readFileSync(resolve(auditDir, 'pages-artifact.json'), 'utf8'));
if (!manifest.passed) throw new Error('pages-artifact.json is not valid; run validate-pages-artifact.mjs first');

const artifactRoot = mkdtempSync(join(tmpdir(), 'fate-pages-'));
for (const path of manifest.publishFiles) {
  const destination = resolve(artifactRoot, path);
  mkdirSync(dirname(destination), { recursive: true });
  copyFileSync(resolve(root, path), destination);
}

const port = Number(process.env.FATE_PAGES_SMOKE_PORT || 4177);
const origin = `http://127.0.0.1:${port}`;
const preview = spawn(process.execPath, [resolve(auditDir, 'preview-server.mjs'), artifactRoot, String(port)], {
  cwd: root,
  stdio: ['ignore', 'pipe', 'pipe'],
});
let stderr = '';
preview.stderr.setEncoding('utf8');
preview.stderr.on('data', (chunk) => { stderr += chunk; });

const waitForServer = async () => {
  for (let attempt = 0; attempt < 30; attempt += 1) {
    try {
      const response = await fetch(`${origin}/`, { signal: AbortSignal.timeout(1000) });
      if (response.ok) return;
    } catch {
      await new Promise((resolveWait) => setTimeout(resolveWait, 100));
    }
  }
  throw new Error(`Pages artifact preview did not start. ${stderr}`.trim());
};

const failures = [];
const checked = [];

try {
  await waitForServer();
  const requiredPaths = [
    ...manifest.publishFiles.filter((path) => path.endsWith('.html')).map((path) => `/${path}`),
    '/assets/css/styles.css',
    '/assets/img/tech-datacenter-cinematic.jpg',
    '/assets/img/travel-airport-cinematic.jpg',
    '/assets/js/navigation.js',
    '/CNAME',
  ];
  for (const path of requiredPaths) {
    const response = await fetch(`${origin}${path}`, { signal: AbortSignal.timeout(5000) });
    checked.push({ path, expected: 200, actual: response.status });
    if (response.status !== 200) failures.push(`${path}: expected HTTP 200, got ${response.status}`);
    await response.arrayBuffer();
  }

  const forbiddenPaths = [
    '/audit/TEST_REPORT.md',
    '/README.md',
    '/PRODUCTS.md',
    '/README.html',
    '/docs/travel-roadmap-2026-12.html',
    '/assets/img/cinematic-tech.svg',
    '/assets/img/cinematic-travel.svg',
    '/assets/img/tech-infrastructure.svg',
    '/assets/img/travel-skyline.svg',
  ];
  for (const path of forbiddenPaths) {
    const response = await fetch(`${origin}${path}`, { signal: AbortSignal.timeout(5000) });
    checked.push({ path, expected: 404, actual: response.status });
    if (response.status !== 404) failures.push(`${path}: expected HTTP 404, got ${response.status}`);
    await response.arrayBuffer();
  }

  console.log(JSON.stringify({
    passed: failures.length === 0,
    summary: {
      publishedHtmlPages: manifest.publishFiles.filter((path) => path.endsWith('.html')).length,
      requiredResponses: requiredPaths.length,
      excludedResponses: forbiddenPaths.length,
      checkedResponses: checked.length,
    },
    failures,
  }, null, 2));
} finally {
  preview.kill('SIGTERM');
  await Promise.race([
    new Promise((resolveExit) => preview.once('exit', resolveExit)),
    new Promise((resolveWait) => setTimeout(resolveWait, 1000)),
  ]);
  rmSync(artifactRoot, { recursive: true, force: true });
}

if (failures.length) process.exitCode = 1;
