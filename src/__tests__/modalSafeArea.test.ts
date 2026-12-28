// Every pop-up goes through components/AppModal, which keeps it above the Android navigation bar (edge-to-edge draws a bare
// react-native Modal under it, so Save buttons sat where a tap hits Back). Scans app/ and src/ so a new modal can't skip it.
import * as fs from 'fs';
import * as path from 'path';

const ROOT = path.resolve(__dirname, '..', '..');
const OWN = path.join(ROOT, 'src', 'components', 'AppModal.tsx');

function tsxFiles(dir: string, acc: string[] = []): string[] {
  for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
    if (e.name === 'node_modules' || e.name.startsWith('.') || e.name === '__tests__') continue;
    const p = path.join(dir, e.name);
    if (e.isDirectory()) tsxFiles(p, acc);
    else if (p.endsWith('.tsx')) acc.push(p);
  }
  return acc;
}

it('no file but AppModal takes Modal from react-native', () => {
  const bad = [...tsxFiles(path.join(ROOT, 'app')), ...tsxFiles(path.join(ROOT, 'src'))]
    .filter(f => f !== OWN)
    .filter(f => /import\s*\{[^}]*\bModal\b[^}]*\}\s*from\s*['"]react-native['"]/.test(fs.readFileSync(f, 'utf8')))
    .map(f => path.relative(ROOT, f));
  expect(bad).toEqual([]);
});

// AppModal leaves the top to the window: without room of its own its title and its close button lie under the clock ("Add a Class" did).
it('a window that fills the screen leaves room for the clock', () => {
  const bad: string[] = [];
  for (const file of [...tsxFiles(path.join(ROOT, 'app')), ...tsxFiles(path.join(ROOT, 'src'))]) {
    const source = fs.readFileSync(file, 'utf8');
    const imported = [...source.matchAll(/from '(\.[^']*Styles)'/g)].map(m =>
      fs.readFileSync(path.resolve(path.dirname(file), `${m[1]}.ts`), 'utf8'),
    );
    const roomy = (style: string) =>
      new RegExp(`\\b${style}: *\\{[^}]*(paddingTop: *Spacing\\.xl \\+ 8|\\btop: 52)`).test([source, ...imported].join('\n'));
    for (const window of source.matchAll(/<Modal\b((?:=>|[^>])*)>([\s\S]*?)<\/Modal>/g)) {
      if (/\btransparent\b/.test(window[1]) || window[2].includes('insets.top')) continue;
      if (![...window[2].matchAll(/\bs(?:tyles)?\.(\w+)/g)].some(m => roomy(m[1])))
        bad.push(`${path.relative(ROOT, file)}: ${window[2].trim().split('\n')[0]}`);
    }
  }
  expect(bad).toEqual([]);
});
