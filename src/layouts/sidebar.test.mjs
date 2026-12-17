import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const layout = readFileSync(new URL('./AppLayout.jsx', import.meta.url), 'utf8');
const sidebar = readFileSync(new URL('./Sidebar.jsx', import.meta.url), 'utf8');
const header = readFileSync(new URL('./Header.jsx', import.meta.url), 'utf8');
const mobileCss = readFileSync(new URL('../mobile.css', import.meta.url), 'utf8');
const app = readFileSync(new URL('../App.jsx', import.meta.url), 'utf8');
const tailwind = readFileSync(new URL('../../tailwind.config.js', import.meta.url), 'utf8');

test('desktop sidebar remains collapsible at the shared 1100px breakpoint', () => {
  assert.match(tailwind, /desktop:\s*'1100px'/);
  assert.match(layout, /matchMedia\('\(min-width: 1100px\)'\)/);
  assert.match(layout, /desktop:flex-row/);
  assert.match(sidebar, /desktop:w-\[230px\]/);
  assert.match(sidebar, /desktop:w-0/);
  assert.match(header, /onClick=\{onToggleSidebar\}/);
});

test('mobile drawer is fixed, closed off-screen, non-interactive, and accessible while closed', () => {
  const drawerClasses = sidebar.match(/className=\{`(mobile-sidebar[^`]+)`\}/)?.[1] || '';
  assert.match(drawerClasses, /mobile-sidebar fixed inset-y-0 left-0/);
  assert.match(sidebar, /-translate-x-full pointer-events-none/);
  assert.match(sidebar, /aria-hidden=\{!open\}/);
  assert.match(sidebar, /inert=\{!open \? true : undefined\}/);
  assert.doesNotMatch(drawerClasses, /(?:^|\s)h-full(?:\s|$)/);
  assert.match(drawerClasses, /desktop:h-full/);
});

test('drawer backdrop sits behind the sidebar and closes it when tapped', () => {
  assert.match(sidebar, /open && <button type="button" className="mobile-sidebar-backdrop fixed inset-0 z-30/);
  assert.match(sidebar, /mobile-sidebar fixed[^\n]*z-40/);
  assert.match(sidebar, /aria-label="Close navigation" onClick=\{onNavigate\}/);
});

test('mobile links close the drawer while desktop navigation preserves collapse state', () => {
  assert.match(sidebar, /onClick=\{onNavigate\}/);
  assert.match(layout, /onNavigate=\{\(\) => \{\s*if \(!window\.matchMedia\('\(min-width: 1100px\)'\)\.matches\) setSidebarOpen\(false\);/);
});

test('route changes clear mobile drawer state without changing desktop state', () => {
  assert.match(layout, /useEffect\(\(\) => \{\s*mainRef\.current\.scrollTop = 0;\s*if \(!window\.matchMedia\('\(min-width: 1100px\)'\)\.matches\) setSidebarOpen\(false\);\s*\}, \[pathname\]\)/);
});

test('mobile content keeps full width and stops its own scrolling only while the drawer is open', () => {
  assert.match(layout, /app-main w-full min-w-0 flex-1/);
  assert.match(mobileCss, /\.app-main\s*\{\s*width:\s*100%;/);
  assert.match(mobileCss, /\.app-shell\.mobile-drawer-open \.app-main\s*\{\s*overflow-y:\s*hidden;/);
  assert.match(mobileCss, /\.mobile-sidebar\s*\{[^}]*top:\s*var\(--safe-top\);[^}]*bottom:\s*var\(--safe-bottom\);/s);
});

test('long labels truncate within the drawer and retain icon alignment', () => {
  assert.match(sidebar, /min-w-0 flex-1 truncate/);
  assert.match(sidebar, /flex-shrink-0/);
});

test('Admin and Employee navigation filtering remains role-gated', () => {
  assert.match(sidebar, /accountType === 'employee' \? QUOTE_NAV\.filter/);
  assert.match(sidebar, /accountType === 'admin' && BOTTOM_NAV/);
  assert.match(app, /accountType === 'admin' && <Route path="\/settings"/);
  assert.match(app, /accountType === 'admin' && <Route path="\/settings\/employees"/);
});

test('Android Back closes the open drawer before page navigation or app minimization', () => {
  assert.match(app, /document\.querySelector\('\[data-mobile-drawer-open="true"\]'\)/);
  assert.match(app, /window\.dispatchEvent\(new KeyboardEvent\('keydown', \{ key: 'Escape' \}\)\)/);
  assert.ok(app.indexOf("document.querySelector('[data-mobile-drawer-open=\"true\"]')") < app.indexOf('else if (isAuthenticated &&'));
});
