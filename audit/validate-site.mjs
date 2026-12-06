import { execFileSync } from 'node:child_process';
import { existsSync, readFileSync } from 'node:fs';
import { dirname, extname, posix, resolve } from 'node:path';

const root = resolve(import.meta.dirname, '..');
const htmlFiles = execFileSync('git', ['ls-files', '*.html'], { cwd: root, encoding: 'utf8' })
  .split(/\r?\n/)
  .filter(Boolean)
  .map((path) => path.replaceAll('\\', '/'));
const failures = [];
const warnings = [];
const htmlLangExemptions = new Set([
  'google83134ce61dc3cd2c.html',
  'yandex_45732fd08187c99e.html',
]);

const attr = (tag, name) => {
  const match = tag.match(new RegExp(`\\s${name}\\s*=\\s*(?:"([^"]*)"|'([^']*)'|([^\\s>]+))`, 'i'));
  return match ? (match[1] ?? match[2] ?? match[3] ?? '') : null;
};

const normalizeTarget = (pagePath, href) => {
  const withoutQuery = href.split('#')[0].split('?')[0];
  if (!withoutQuery) return pagePath;
  let pathname;
  if (withoutQuery.startsWith('/')) pathname = withoutQuery.slice(1);
  else pathname = posix.normalize(posix.join(posix.dirname(pagePath), withoutQuery));
  if (!pathname || pathname.endsWith('/')) pathname += 'index.html';
  return pathname;
};

const idsByPage = new Map();
const sourceByPage = new Map();

for (const path of htmlFiles) {
  const source = readFileSync(resolve(root, path), 'utf8');
  sourceByPage.set(path, source);
  const ids = [...source.matchAll(/\sid\s*=\s*(?:"([^"]+)"|'([^']+)')/gi)].map((match) => match[1] ?? match[2]);
  idsByPage.set(path, new Set(ids));
  const duplicateIds = ids.filter((id, index) => ids.indexOf(id) !== index);
  if (duplicateIds.length) failures.push(`${path}: duplicate IDs ${[...new Set(duplicateIds)].join(', ')}`);
  if (!htmlLangExemptions.has(path) && !/<html\b[^>]*\slang=/i.test(source)) {
    failures.push(`${path}: missing html lang`);
  }

  for (const match of source.matchAll(/<img\b[^>]*>/gi)) {
    if (attr(match[0], 'alt') === null) failures.push(`${path}: image without alt: ${match[0]}`);
  }
}

const checkedResources = new Set();
for (const [pagePath, source] of sourceByPage) {
  const resourceTags = [
    ...source.matchAll(/<(?:a|link)\b[^>]*\shref\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s>]+))[^>]*>/gi),
    ...source.matchAll(/<(?:img|script)\b[^>]*\ssrc\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s>]+))[^>]*>/gi),
  ];

  for (const match of resourceTags) {
    const url = match[1] ?? match[2] ?? match[3] ?? '';
    if (!url || /^(?:https?:|mailto:|tel:|data:|javascript:)/i.test(url)) continue;
    const targetPath = normalizeTarget(pagePath, url);
    const targetAbsolute = resolve(root, targetPath);
    if (!existsSync(targetAbsolute)) {
      failures.push(`${pagePath}: missing local target ${url} -> ${targetPath}`);
      continue;
    }
    checkedResources.add(targetPath);

    const fragment = url.includes('#') ? decodeURIComponent(url.slice(url.indexOf('#') + 1)) : '';
    if (fragment && extname(targetPath).toLowerCase() === '.html' && !idsByPage.get(targetPath)?.has(fragment)) {
      failures.push(`${pagePath}: missing fragment #${fragment} in ${targetPath}`);
    }
  }
}

const cssPath = resolve(root, 'assets/css/styles.css');
const css = readFileSync(cssPath, 'utf8');
for (const match of css.matchAll(/url\(\s*["']?([^"')]+)["']?\s*\)/gi)) {
  const url = match[1];
  if (/^(?:https?:|data:)/i.test(url)) continue;
  const targetPath = normalizeTarget('assets/css/styles.css', url);
  if (!existsSync(resolve(root, targetPath))) failures.push(`assets/css/styles.css: missing URL ${url} -> ${targetPath}`);
  else checkedResources.add(targetPath);
}

const cssWithoutComments = css.replace(/\/\*[\s\S]*?\*\//g, '');
let braceDepth = 0;
for (const character of cssWithoutComments) {
  if (character === '{') braceDepth += 1;
  if (character === '}') braceDepth -= 1;
  if (braceDepth < 0) break;
}
if (braceDepth !== 0) failures.push(`assets/css/styles.css: unbalanced braces (${braceDepth})`);

const languageExpectations = new Map([
  ['index.html', ['/', '/en/', '/zh-cn/']],
  ['products.html', ['/products.html', '/en/products.html', '/zh-cn/products.html']],
  ['travel.html', ['/travel.html', '/en/travel.html', '/zh-cn/travel.html']],
  ['founder.html', ['/founder.html', '/en/about.html', '/zh-cn/about.html']],
  ['en/index.html', ['/', '/en/', '/zh-cn/']],
  ['en/products.html', ['/products.html', '/en/products.html', '/zh-cn/products.html']],
  ['en/travel.html', ['/travel.html', '/en/travel.html', '/zh-cn/travel.html']],
  ['en/about.html', ['/founder.html', '/en/about.html', '/zh-cn/about.html']],
  ['zh-cn/index.html', ['/', '/en/', '/zh-cn/']],
  ['zh-cn/products.html', ['/products.html', '/en/products.html', '/zh-cn/products.html']],
  ['zh-cn/travel.html', ['/travel.html', '/en/travel.html', '/zh-cn/travel.html']],
  ['zh-cn/about.html', ['/founder.html', '/en/about.html', '/zh-cn/about.html']],
]);

const menuLabels = new Map([
  ['index.html', 'Меню'],
  ['products.html', 'Меню'],
  ['travel.html', 'Меню'],
  ['founder.html', 'Меню'],
  ['en/index.html', 'Menu'],
  ['en/products.html', 'Menu'],
  ['en/travel.html', 'Menu'],
  ['en/about.html', 'Menu'],
  ['zh-cn/index.html', '菜单'],
  ['zh-cn/products.html', '菜单'],
  ['zh-cn/travel.html', '菜单'],
  ['zh-cn/about.html', '菜单'],
]);

for (const [path, expectedHrefs] of languageExpectations) {
  const source = sourceByPage.get(path);
  const nav = source?.match(/<nav\b[\s\S]*?<\/nav>/i)?.[0] ?? '';
  const switches = [...nav.matchAll(/<a\b[^>]*class=(?:"[^"]*lang-switch[^"]*"|'[^']*lang-switch[^']*')[^>]*>/gi)]
    .map((match) => attr(match[0], 'href'));
  if (JSON.stringify(switches) !== JSON.stringify(expectedHrefs)) {
    failures.push(`${path}: language switch mismatch ${JSON.stringify(switches)}`);
  }

  const expectedMenuLabel = menuLabels.get(path);
  const toggle = source?.match(/<button\b[^>]*class=(?:"[^"]*nav-toggle[^"]*"|'[^']*nav-toggle[^']*')[^>]*>[\s\S]*?<\/button>/i)?.[0] ?? '';
  const navigation = source?.match(/<nav\b[^>]*id=(?:"site-navigation"|'site-navigation')[^>]*>[\s\S]*?<\/nav>/i)?.[0] ?? '';
  const navigationScript = /<script\b[^>]*src=(?:"\/assets\/js\/navigation\.js\?v=20261204"|'\/assets\/js\/navigation\.js\?v=20261204')[^>]*\sdefer(?:\s|>|=)/i.test(source ?? '');
  if (!toggle || !navigation || !navigationScript || !toggle.includes(`>${expectedMenuLabel}<`) || !/aria-expanded="false"/i.test(toggle)) {
    failures.push(`${path}: accessible mobile menu missing or mislabeled`);
  }
}

const importantCount = (css.match(/!important/gi) || []).length;
if (importantCount > 1) warnings.push(`styles.css contains ${importantCount} !important declarations`);

const result = {
  passed: failures.length === 0,
  summary: {
    htmlPages: htmlFiles.length,
    checkedLocalTargets: checkedResources.size,
    duplicateIds: failures.filter((item) => item.includes('duplicate IDs')).length,
    missingTargets: failures.filter((item) => item.includes('missing local target') || item.includes('missing URL')).length,
    missingFragments: failures.filter((item) => item.includes('missing fragment')).length,
    imagesWithoutAlt: failures.filter((item) => item.includes('image without alt')).length,
    accessibleMobileMenus: languageExpectations.size - failures.filter((item) => item.includes('accessible mobile menu')).length,
    importantCount,
  },
  failures,
  warnings,
};

console.log(JSON.stringify(result, null, 2));
if (failures.length) process.exitCode = 1;
