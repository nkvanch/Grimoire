// LAYER-1, LAYER-2 and LAYER-3 (docs/engineering/ARCHITECTURE_RULES.md), checked: every import in app/ and src/ follows the layer
// table, `import type` included, and no two layers import each other other than engine and content. The one exception is the
// app's start-up (app/_layout.tsx), which opens the database and restores saved state before any store can (LAYER-3).
import * as fs from 'fs';
import * as path from 'path';

const ROOT = path.resolve(__dirname, '..', '..');
type Layer =
  'platform' | 'engine' | 'content' | 'packs' | 'db' | 'session' | 'store' | 'io' | 'hooks' | 'utils' | 'theme' | 'components' | 'app';

/** The table: what each layer may import besides itself. */
const UI_ALLOWED: Layer[] = ['store', 'engine', 'content', 'packs', 'io', 'session', 'hooks', 'utils', 'theme', 'platform'];
export const TABLE: Record<Layer, Layer[]> = {
  platform: [],
  engine: ['content'],
  content: ['engine'],
  packs: ['engine', 'content', 'db', 'platform'],
  db: ['engine', 'content'],
  session: ['engine', 'db', 'platform'],
  store: ['engine', 'content', 'packs', 'db', 'session'],
  io: ['engine', 'content', 'packs', 'db', 'platform'],
  hooks: ['utils', 'theme', 'content'],
  utils: ['hooks', 'theme'],
  theme: ['hooks', 'utils'],
  components: UI_ALLOWED,
  app: [...UI_ALLOWED, 'components'],
};

/** The start-up screen opens the database and restores state before the stores load (LAYER-3's named exception). */
const BOOT_ROOT = 'app/_layout.tsx';

export function layerOf(rel: string): Layer | null {
  if (rel.startsWith('app/')) return 'app';
  if (rel === 'src/theme.ts') return 'theme';
  const m = rel.match(/^src\/([^/]+)\//);
  return m && m[1] in TABLE ? (m[1] as Layer) : null;
}

const IMPORT = /(?:^|\n)\s*(?:import|export)\s+(?:type\s+)?(?:[^'";]*?\s+from\s+)?['"](\.[^'"]+)['"]|require\(\s*['"](\.[^'"]+)['"]\s*\)/g;

function sourceFiles(dir: string): string[] {
  return fs.readdirSync(dir, { withFileTypes: true }).flatMap(e => {
    const p = path.join(dir, e.name);
    if (e.isDirectory()) return e.name === '__tests__' || e.name === 'node_modules' ? [] : sourceFiles(p);
    return /\.tsx?$/.test(e.name) && !/\.test\.tsx?$/.test(e.name) ? [p] : [];
  });
}

/** Every import from one layer to another: "from-file -> to-path". */
export function crossLayerImports(): { from: string; to: string; fromLayer: Layer; toLayer: Layer }[] {
  const out: { from: string; to: string; fromLayer: Layer; toLayer: Layer }[] = [];
  for (const file of [...sourceFiles(path.join(ROOT, 'app')), ...sourceFiles(path.join(ROOT, 'src'))]) {
    const from = path.relative(ROOT, file).split(path.sep).join('/');
    const fromLayer = layerOf(from);
    if (!fromLayer) continue;
    for (const m of fs.readFileSync(file, 'utf8').matchAll(IMPORT)) {
      const to = path
        .relative(ROOT, path.resolve(path.dirname(file), m[1] ?? m[2]))
        .split(path.sep)
        .join('/');
      const toLayer = layerOf(to) ?? layerOf(to + '.ts') ?? layerOf(to + '/');
      if (toLayer && toLayer !== fromLayer) out.push({ from, to, fromLayer, toLayer });
    }
  }
  return out;
}

describe('the layer table (LAYER-1, LAYER-3)', () => {
  const edges = crossLayerImports();
  it('every import follows the table', () => {
    const broken = edges
      .filter(e => !TABLE[e.fromLayer].includes(e.toLayer) && !(e.from === BOOT_ROOT && e.toLayer === 'db'))
      .map(e => `${e.from} -> ${e.to}`);
    expect(broken).toEqual([]);
  });

  it('the check sees a screen importing the database, and start-up is the only screen allowed to', () => {
    const toDb = edges.filter(e => e.toLayer === 'db' && (e.fromLayer === 'app' || e.fromLayer === 'components'));
    expect(toDb.length).toBeGreaterThan(0);
    expect(new Set(toDb.map(e => e.from))).toEqual(new Set([BOOT_ROOT]));
  });

  it('no two layers import each other, other than engine and content (LAYER-2)', () => {
    const pairs = new Set(edges.map(e => `${e.fromLayer}>${e.toLayer}`));
    const cycles = [...pairs]
      .filter(p => {
        const [a, b] = p.split('>');
        return a < b && pairs.has(`${b}>${a}`);
      })
      .filter(p => p !== 'content>engine');
    expect(cycles).toEqual([]);
  });

  it('the layer of a path', () => {
    expect(layerOf('src/store/characterStore.ts')).toBe('store');
    expect(layerOf('src/theme.ts')).toBe('theme');
    expect(layerOf('app/sheet/[id].tsx')).toBe('app');
    expect(layerOf('src/mocks/x.ts')).toBeNull();
  });
});
