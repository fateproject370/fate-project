import { readFileSync, writeFileSync } from 'node:fs';
import { resolve } from 'node:path';

const root = resolve(import.meta.dirname, '..');
const pages = [
  { path: 'index.html', label: 'Меню', ariaLabel: 'Открыть основное меню' },
  { path: 'products.html', label: 'Меню', ariaLabel: 'Открыть основное меню' },
  { path: 'travel.html', label: 'Меню', ariaLabel: 'Открыть основное меню' },
  { path: 'founder.html', label: 'Меню', ariaLabel: 'Открыть основное меню' },
  { path: 'en/index.html', label: 'Menu', ariaLabel: 'Open main menu' },
  { path: 'en/products.html', label: 'Menu', ariaLabel: 'Open main menu' },
  { path: 'en/travel.html', label: 'Menu', ariaLabel: 'Open main menu' },
  { path: 'en/about.html', label: 'Menu', ariaLabel: 'Open main menu' },
  { path: 'zh-cn/index.html', label: '菜单', ariaLabel: '打开主导航' },
  { path: 'zh-cn/products.html', label: '菜单', ariaLabel: '打开主导航' },
  { path: 'zh-cn/travel.html', label: '菜单', ariaLabel: '打开主导航' },
  { path: 'zh-cn/about.html', label: '菜单', ariaLabel: '打开主导航' },
];

for (const page of pages) {
  const absolutePath = resolve(root, page.path);
  let source = readFileSync(absolutePath, 'utf8');

  if (!/<button\b[^>]*class="nav-toggle"/i.test(source)) {
    const details = source.match(/<details\b[^>]*class="nav-menu"[^>]*><summary\b[\s\S]*?<\/summary>(<nav\b[^>]*class="site-nav"[^>]*>[\s\S]*?<\/nav>)<\/details>/i);
    const navigation = details?.[1] ?? source.match(/<nav\b[^>]*class="site-nav"[^>]*>[\s\S]*?<\/nav>/i)?.[0];
    if (!navigation) throw new Error(`${page.path}: main navigation not found`);
    const navigationWithId = /\sid="site-navigation"/i.test(navigation)
      ? navigation
      : navigation.replace('<nav ', '<nav id="site-navigation" ');
    const toggle = `<button class="nav-toggle" type="button" aria-expanded="false" aria-controls="site-navigation" aria-label="${page.ariaLabel}"><span class="nav-toggle-label">${page.label}</span><span class="nav-toggle-icon" aria-hidden="true"></span></button>`;
    source = details
      ? source.replace(details[0], `${toggle}${navigationWithId}`)
      : source.replace(navigation, `${toggle}${navigationWithId}`);
  }

  source = source.replaceAll('styles.css?v=20261203cinematic3', 'styles.css?v=20261204cinematic4');
  source = source.replaceAll(
    '<span class="brand-strong">FATE</span> PROJECT <span class="brand-tech">TECHNOLOGY</span>',
    '<span class="brand-strong">FATE</span><span class="brand-project">PROJECT</span><span class="brand-tech">TECHNOLOGY</span>',
  );
  if (!source.includes('/assets/js/navigation.js')) {
    source = source.replace('</body>', '<script src="/assets/js/navigation.js?v=20261204" defer></script></body>');
  }
  writeFileSync(absolutePath, source, 'utf8');
}

console.log(JSON.stringify({ updatedPages: pages.map(({ path }) => path) }, null, 2));
