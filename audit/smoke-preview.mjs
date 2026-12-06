import { execFileSync, spawn } from 'node:child_process';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const auditDir = dirname(fileURLToPath(import.meta.url));
const root = resolve(auditDir, '..');
const port = Number(process.env.FATE_SMOKE_PORT || 4176);
const origin = `http://127.0.0.1:${port}`;
const preview = spawn(process.execPath, [resolve(auditDir, 'preview-server.mjs'), root, String(port)], {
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
  throw new Error(`Preview server did not start. ${stderr}`.trim());
};

const htmlFiles = execFileSync('git', ['ls-files', '*.html'], { cwd: root, encoding: 'utf8' })
  .split(/\r?\n/)
  .filter(Boolean)
  .map((path) => path.replaceAll('\\', '/'));

const failures = [];
const responses = [];

try {
  await waitForServer();
  const targets = [
    ...htmlFiles.map((path) => `/${path}`),
    '/assets/css/styles.css',
    '/assets/img/tech-datacenter-cinematic.jpg',
    '/assets/img/travel-airport-cinematic.jpg',
  ];

  for (const target of targets) {
    const response = await fetch(`${origin}${target}`, { signal: AbortSignal.timeout(5000) });
    responses.push({ target, status: response.status, contentType: response.headers.get('content-type') });
    if (response.status !== 200) failures.push(`${target}: HTTP ${response.status}`);
    await response.arrayBuffer();
  }

  const traversal = await fetch(`${origin}/%2e%2e%5cCNAME`, {
    redirect: 'manual',
    signal: AbortSignal.timeout(5000),
  });
  if (traversal.status !== 403) failures.push(`path traversal guard: expected 403, got ${traversal.status}`);

  console.log(JSON.stringify({
    passed: failures.length === 0,
    summary: {
      htmlPages: htmlFiles.length,
      checkedResponses: responses.length,
      pathTraversalStatus: traversal.status,
    },
    failures,
  }, null, 2));
} finally {
  preview.kill('SIGTERM');
}

if (failures.length) process.exitCode = 1;
