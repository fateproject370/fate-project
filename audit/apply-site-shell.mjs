import { readFileSync, writeFileSync } from 'node:fs';
import { resolve } from 'node:path';

const root = resolve(import.meta.dirname, '..');
const corePages = [
  'index.html',
  'products.html',
  'travel.html',
  'founder.html',
  'en/index.html',
  'en/products.html',
  'en/travel.html',
  'en/about.html',
  'zh-cn/index.html',
  'zh-cn/products.html',
  'zh-cn/travel.html',
  'zh-cn/about.html',
];

const read = (path) => readFileSync(resolve(root, path), 'utf8');
const write = (path, source) => writeFileSync(resolve(root, path), source, 'utf8');

const replaceOnce = (source, from, to, path) => {
  const first = source.indexOf(from);
  const last = source.lastIndexOf(from);
  if (first < 0 || first !== last) throw new Error(`${path}: expected one occurrence of ${from}`);
  return source.slice(0, first) + to + source.slice(first + from.length);
};

for (const path of corePages) {
  let source = read(path);
  source = replaceOnce(source, 'v=20261203cinematic2', 'v=20261203cinematic3', path);
  write(path, source);
}

const ruPages = new Map([
  ['index.html', { current: '/', en: '/en/' }],
  ['products.html', { current: '/products.html', en: '/en/products.html' }],
  ['travel.html', { current: '/travel.html', en: '/en/travel.html' }],
  ['founder.html', { current: '/founder.html', en: '/en/about.html' }],
]);

for (const [path, links] of ruPages) {
  let source = read(path);
  const nav = source.match(/<nav\b[\s\S]*?<\/nav>/i)?.[0];
  if (!nav) throw new Error(`${path}: nav not found`);
  if (/aria-current="page">RU<\/a>/.test(nav)) throw new Error(`${path}: RU switch already present`);
  const firstLanguageSwitch = nav.indexOf('<a class="lang-switch"');
  if (firstLanguageSwitch < 0) throw new Error(`${path}: language switch not found`);
  const ruSwitch = `<a class="lang-switch" href="${links.current}" lang="ru" hreflang="ru" aria-current="page">RU</a>`;
  const enSwitch = `<a class="lang-switch" href="${links.en}" lang="en" hreflang="en" aria-label="English version">EN</a>`;
  const needsEnglish = !/class="lang-switch"[^>]+hreflang="en"/.test(nav);
  const insertion = needsEnglish ? `${ruSwitch}${enSwitch}` : ruSwitch;
  const updatedNav = nav.slice(0, firstLanguageSwitch) + insertion + nav.slice(firstLanguageSwitch);
  source = replaceOnce(source, nav, updatedNav, path);
  write(path, source);
}

const enPages = new Map([
  ['en/index.html', '/en/'],
  ['en/products.html', '/en/products.html'],
  ['en/travel.html', '/en/travel.html'],
  ['en/about.html', '/en/about.html'],
]);

for (const [path, current] of enPages) {
  let source = read(path);
  const nav = source.match(/<nav\b[\s\S]*?<\/nav>/i)?.[0];
  if (!nav) throw new Error(`${path}: nav not found`);
  if (/aria-current="page">EN<\/a>/.test(nav)) throw new Error(`${path}: EN switch already present`);
  const zhSwitch = nav.indexOf('<a class="lang-switch" href="/zh-cn/');
  if (zhSwitch < 0) throw new Error(`${path}: Chinese language switch not found`);
  const enSwitch = `<a class="lang-switch" href="${current}" lang="en" hreflang="en" aria-current="page">EN</a>`;
  const updatedNav = nav.slice(0, zhSwitch) + enSwitch + nav.slice(zhSwitch);
  source = replaceOnce(source, nav, updatedNav, path);
  write(path, source);
}

for (const path of ['founder.html', 'en/about.html']) {
  let source = read(path);
  source = replaceOnce(source, '<body>', '<body class="tech-site">', path);
  write(path, source);
}

{
  const path = 'founder.html';
  let source = read(path);
  source = replaceOnce(
    source,
    '<a class="brand-link" href="/" aria-label="FATE Project — главная">FATE Project</a>',
    '<a class="brand-link" href="/" aria-label="FATE PROJECT TECHNOLOGY — главная"><span class="brand-strong">FATE</span> PROJECT <span class="brand-tech">TECHNOLOGY</span></a>',
    path,
  );
  source = replaceOnce(
    source,
    '<link rel="canonical" href="https://fateproject.ru/founder.html">',
    '<link rel="canonical" href="https://fateproject.ru/founder.html">\n  <link rel="alternate" hreflang="ru" href="https://fateproject.ru/founder.html">\n  <link rel="alternate" hreflang="en" href="https://fateproject.ru/en/about.html">',
    path,
  );
  write(path, source);
}

console.log(`Updated ${corePages.length} core pages.`);
