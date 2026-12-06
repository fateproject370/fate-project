import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';

const root = resolve(import.meta.dirname, '..');
const baseline = JSON.parse(readFileSync(resolve(import.meta.dirname, 'baseline.json'), 'utf8'));
const current = JSON.parse(readFileSync(resolve(import.meta.dirname, 'current.json'), 'utf8'));
const failures = [];

const stableString = (value) => JSON.stringify(value);
const pageMap = (report) => new Map(report.pages.map((page) => [page.path, page]));
const currentPages = pageMap(current);

const assert = (condition, message) => {
  if (!condition) failures.push(message);
};

const multiset = (items, projection) => {
  const result = new Map();
  for (const item of items) {
    const key = stableString(projection(item));
    result.set(key, (result.get(key) || 0) + 1);
  }
  return result;
};

const assertMultisetEqual = (name, before, after, projection) => {
  const left = multiset(before, projection);
  const right = multiset(after, projection);
  const keys = new Set([...left.keys(), ...right.keys()]);
  for (const key of keys) {
    if ((left.get(key) || 0) !== (right.get(key) || 0)) {
      failures.push(`${name}: ${key} baseline=${left.get(key) || 0} current=${right.get(key) || 0}`);
    }
  }
};

const comparableScript = ({ index, ...script }) => script;

const assertScriptsPreserved = (page, before, after) => {
  let cursor = 0;
  for (const baselineScript of before) {
    const expected = stableString(comparableScript(baselineScript));
    while (cursor < after.length && stableString(comparableScript(after[cursor])) !== expected) cursor += 1;
    if (cursor === after.length) {
      failures.push(`${page}: baseline script block removed, changed or reordered`);
      return;
    }
    cursor += 1;
  }
};

assertMultisetEqual(
  'external anchors',
  baseline.invariants.externalAnchors,
  current.invariants.externalAnchors,
  ({ page, href, normalizedHref, rel, target, text }) => ({ page, href, normalizedHref, rel, target, text }),
);

assertMultisetEqual(
  'sponsored anchors',
  baseline.invariants.sponsoredAnchors,
  current.invariants.sponsoredAnchors,
  ({ page, href, normalizedHref, rel, target, text }) => ({ page, href, normalizedHref, rel, target, text }),
);

assertMultisetEqual(
  'inline script URLs',
  baseline.invariants.inlineScriptUrls,
  current.invariants.inlineScriptUrls,
  ({ page, index, openingTag, inlineSha256, inlineUrls }) => ({ page, index, openingTag, inlineSha256, inlineUrls }),
);

for (const beforePage of baseline.pages) {
  const afterPage = currentPages.get(beforePage.path);
  assert(Boolean(afterPage), `${beforePage.path}: page removed`);
  if (!afterPage) continue;

  assert(beforePage.lang === afterPage.lang, `${beforePage.path}: lang changed`);
  assert(beforePage.title === afterPage.title, `${beforePage.path}: title changed`);
  assert(
    stableString(beforePage.meta) === stableString(afterPage.meta),
    `${beforePage.path}: meta tags changed`,
  );
  assertScriptsPreserved(beforePage.path, beforePage.scripts, afterPage.scripts);
  assert(
    stableString(beforePage.statuses) === stableString(afterPage.statuses),
    `${beforePage.path}: partner/product status changed`,
  );

  const beforeSeoLinks = beforePage.linkElements.filter(({ rel }) => /^(canonical|alternate)$/i.test(rel ?? ''));
  const afterSeoLinks = afterPage.linkElements.filter(({ rel }) => /^(canonical|alternate)$/i.test(rel ?? ''));
  const afterSeoSet = multiset(afterSeoLinks, ({ rel, href, hreflang }) => ({ rel, href, hreflang }));
  for (const [key, count] of multiset(beforeSeoLinks, ({ rel, href, hreflang }) => ({ rel, href, hreflang }))) {
    if ((afterSeoSet.get(key) || 0) < count) failures.push(`${beforePage.path}: SEO link removed or changed ${key}`);
  }

  const afterAnchors = multiset(afterPage.anchors, ({ href, normalizedHref, rel, target, hreflang }) => ({
    href, normalizedHref, rel, target, hreflang,
  }));
  for (const [key, count] of multiset(beforePage.anchors, ({ href, normalizedHref, rel, target, hreflang }) => ({
    href, normalizedHref, rel, target, hreflang,
  }))) {
    if ((afterAnchors.get(key) || 0) < count) failures.push(`${beforePage.path}: anchor removed or changed ${key}`);
  }
}

const cname = readFileSync(resolve(root, 'CNAME'), 'utf8').trim();
assert(cname === 'fateproject.ru', `CNAME changed: ${cname}`);

for (const file of baseline.files) {
  assert(current.files.some((candidate) => candidate.path === file.path), `${file.path}: baseline file removed`);
}

const result = {
  passed: failures.length === 0,
  baselineCommit: baseline.baseCommit,
  baselineSummary: baseline.summary,
  currentSummary: current.summary,
  checks: {
    externalAnchorsPreserved: failures.every((failure) => !failure.startsWith('external anchors')),
    sponsoredAnchorsPreserved: failures.every((failure) => !failure.startsWith('sponsored anchors')),
    scriptsPreserved: failures.every((failure) => !failure.includes('script')),
    statusesPreserved: failures.every((failure) => !failure.includes('status')),
    titlesPreserved: failures.every((failure) => !failure.includes('title changed')),
    metaTagsPreserved: failures.every((failure) => !failure.includes('meta tags changed')),
    seoLinksPreserved: failures.every((failure) => !failure.includes('SEO link')),
    baselineFilesPreserved: failures.every((failure) => !failure.includes('baseline file removed')),
    cnamePreserved: cname === 'fateproject.ru',
  },
  failures,
};

console.log(JSON.stringify(result, null, 2));
if (failures.length) process.exitCode = 1;
