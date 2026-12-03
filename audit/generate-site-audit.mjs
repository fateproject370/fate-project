import { createHash } from 'node:crypto';
import { execFileSync } from 'node:child_process';
import { mkdirSync, readFileSync, statSync, writeFileSync } from 'node:fs';
import { dirname, extname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const auditDir = dirname(fileURLToPath(import.meta.url));
const repoRoot = resolve(auditDir, '..');
const label = process.argv[2] || 'current';
const outputPath = resolve(auditDir, `${label}.json`);

const trackedFiles = execFileSync('git', ['ls-files', '-z'], {
  cwd: repoRoot,
  encoding: 'utf8',
})
  .split('\0')
  .filter(Boolean)
  .filter((relativePath) => !relativePath.replaceAll('\\', '/').startsWith('audit/'))
  .sort((a, b) => a.localeCompare(b, 'en'));

const baseCommit = execFileSync('git', ['rev-parse', 'HEAD'], {
  cwd: repoRoot,
  encoding: 'utf8',
}).trim();

const sha256 = (value) => createHash('sha256').update(value).digest('hex');
const stripTags = (value) => value
  .replace(/<script\b[^>]*>[\s\S]*?<\/script>/gi, ' ')
  .replace(/<style\b[^>]*>[\s\S]*?<\/style>/gi, ' ')
  .replace(/<[^>]+>/g, ' ')
  .replace(/&nbsp;/gi, ' ')
  .replace(/&amp;/gi, '&')
  .replace(/&quot;/gi, '"')
  .replace(/&#39;/gi, "'")
  .replace(/\s+/g, ' ')
  .trim();

const getAttribute = (tag, name) => {
  const match = tag.match(new RegExp(`\\s${name}\\s*=\\s*(?:"([^"]*)"|'([^']*)'|([^\\s>]+))`, 'i'));
  return match ? (match[1] ?? match[2] ?? match[3] ?? '') : null;
};

const normalizedUrl = (value) => value === null ? null : value.replace(/&amp;/gi, '&');

const auditHtml = (relativePath, source) => {
  const htmlTag = source.match(/<html\b[^>]*>/i)?.[0] ?? '';
  const anchors = [...source.matchAll(/<a\b[^>]*>[\s\S]*?<\/a>/gi)].map((match, index) => {
    const openingTag = match[0].match(/<a\b[^>]*>/i)?.[0] ?? '';
    const href = getAttribute(openingTag, 'href');
    return {
      index,
      href,
      normalizedHref: normalizedUrl(href),
      rel: getAttribute(openingTag, 'rel'),
      target: getAttribute(openingTag, 'target'),
      hreflang: getAttribute(openingTag, 'hreflang'),
      text: stripTags(match[0]),
    };
  });

  const scripts = [...source.matchAll(/<script\b[^>]*>([\s\S]*?)<\/script>/gi)].map((match, index) => {
    const openingTag = match[0].match(/<script\b[^>]*>/i)?.[0] ?? '';
    const inline = match[1] ?? '';
    return {
      index,
      openingTag,
      src: getAttribute(openingTag, 'src'),
      type: getAttribute(openingTag, 'type'),
      async: /\sasync(?:\s|=|>)/i.test(openingTag),
      defer: /\sdefer(?:\s|=|>)/i.test(openingTag),
      inlineSha256: inline.trim() ? sha256(inline) : null,
      inlineUrls: [...inline.matchAll(/https?:\/\/[^\s'"<>]+/gi)].map((urlMatch) => urlMatch[0]),
    };
  });

  const linkElements = [...source.matchAll(/<link\b[^>]*>/gi)].map((match, index) => ({
    index,
    rel: getAttribute(match[0], 'rel'),
    href: getAttribute(match[0], 'href'),
    hreflang: getAttribute(match[0], 'hreflang'),
    media: getAttribute(match[0], 'media'),
  }));

  const meta = [...source.matchAll(/<meta\b[^>]*>/gi)].map((match, index) => ({
    index,
    name: getAttribute(match[0], 'name'),
    property: getAttribute(match[0], 'property'),
    httpEquiv: getAttribute(match[0], 'http-equiv'),
    content: getAttribute(match[0], 'content'),
    charset: getAttribute(match[0], 'charset'),
  }));

  const statuses = [...source.matchAll(/<article\b[^>]*>([\s\S]*?)<\/article>/gi)]
    .map((match) => {
      const article = match[1];
      const tag = article.match(/<span\b[^>]*class=(?:"[^"]*\btag\b[^"]*"|'[^']*\btag\b[^']*')[^>]*>([\s\S]*?)<\/span>/i);
      const heading = article.match(/<h[23]\b[^>]*>([\s\S]*?)<\/h[23]>/i);
      return tag ? {
        item: heading ? stripTags(heading[1]) : null,
        status: stripTags(tag[1]),
      } : null;
    })
    .filter(Boolean);

  return {
    path: relativePath,
    lang: getAttribute(htmlTag, 'lang'),
    title: stripTags(source.match(/<title\b[^>]*>([\s\S]*?)<\/title>/i)?.[1] ?? ''),
    anchors,
    scripts,
    linkElements,
    meta,
    statuses,
    literalUrls: [...source.matchAll(/https?:\/\/[^\s'"<>]+/gi)].map((match) => match[0]),
  };
};

const files = trackedFiles.map((relativePath) => {
  const absolutePath = resolve(repoRoot, relativePath);
  const bytes = readFileSync(absolutePath);
  return {
    path: relativePath.replaceAll('\\', '/'),
    bytes: statSync(absolutePath).size,
    sha256: sha256(bytes),
  };
});

const pages = trackedFiles
  .filter((relativePath) => extname(relativePath).toLowerCase() === '.html')
  .map((relativePath) => auditHtml(
    relativePath.replaceAll('\\', '/'),
    readFileSync(resolve(repoRoot, relativePath), 'utf8'),
  ));

const allAnchors = pages.flatMap((page) => page.anchors.map((anchor) => ({ page: page.path, ...anchor })));
const allScripts = pages.flatMap((page) => page.scripts.map((script) => ({ page: page.path, ...script })));
const externalAnchors = allAnchors.filter(({ href }) => /^https?:\/\//i.test(href ?? ''));
const sponsoredAnchors = allAnchors.filter(({ rel }) => /(?:^|\s)sponsored(?:\s|$)/i.test(rel ?? ''));

const report = {
  schemaVersion: 1,
  label,
  baseCommit,
  summary: {
    trackedFiles: trackedFiles.length,
    htmlPages: pages.length,
    anchors: allAnchors.length,
    externalAnchors: externalAnchors.length,
    sponsoredAnchors: sponsoredAnchors.length,
    scriptElements: allScripts.length,
    externalScripts: allScripts.filter(({ src }) => /^https?:\/\//i.test(src ?? '')).length,
    statuses: pages.reduce((count, page) => count + page.statuses.length, 0),
  },
  invariants: {
    externalAnchors: externalAnchors.map(({ page, href, normalizedHref, rel, target, text }) => ({
      page, href, normalizedHref, rel, target, text,
    })),
    sponsoredAnchors: sponsoredAnchors.map(({ page, href, normalizedHref, rel, target, text }) => ({
      page, href, normalizedHref, rel, target, text,
    })),
    externalScripts: allScripts.filter(({ src }) => /^https?:\/\//i.test(src ?? '')),
    inlineScriptUrls: allScripts
      .filter(({ inlineUrls }) => inlineUrls.length)
      .map(({ page, index, openingTag, inlineSha256, inlineUrls }) => ({
        page, index, openingTag, inlineSha256, inlineUrls,
      })),
  },
  pages,
  files,
};

mkdirSync(auditDir, { recursive: true });
writeFileSync(outputPath, `${JSON.stringify(report, null, 2)}\n`, 'utf8');
console.log(JSON.stringify({ outputPath, baseCommit, summary: report.summary }, null, 2));
