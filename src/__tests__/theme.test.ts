// src/__tests__/theme.test.ts
// Creation-flow safe-area closure: locks in scrollBottomPadding's contract —
// a physical Android device (3-button navigation) confirmed that a creation
// screen's terminal CTA (Continue/Select/Confirm/Save), rendered with only
// the ordinary design-system bottom spacing, can end up underneath the
// system navigation bar's touch-interception zone, swallowing taps meant
// for the app. This is the one pure, directly-testable piece of that fix —
// the RN component rendering itself has no existing render-test harness in
// this codebase, and the task this closes explicitly said not to build one
// just for this.
import * as fs from 'fs';
import * as path from 'path';
import { DARK, LIGHT, Spacing, scrollBottomPadding } from '../theme';

describe('scrollBottomPadding', () => {
  it('insets.bottom = 0 (no device inset) preserves the existing visual spacing exactly', () => {
    expect(scrollBottomPadding(0)).toBe(Spacing.xxl);
  });

  it('insets.bottom > 0 increases total bottom spacing by exactly that inset, on top of the visual spacing', () => {
    expect(scrollBottomPadding(133)).toBe(Spacing.xxl + 133);
    expect(scrollBottomPadding(45)).toBe(Spacing.xxl + 45);
  });

  it('never hardcodes a pixel value in place of the real inset — output scales linearly with whatever inset is passed', () => {
    const a = scrollBottomPadding(20);
    const b = scrollBottomPadding(40);
    expect(b - a).toBe(20);
  });

  it('accepts an explicit visualSpacing override for a caller with different base spacing than Spacing.xxl', () => {
    expect(scrollBottomPadding(30, Spacing.lg)).toBe(Spacing.lg + 30);
  });

  it('keeps a bottom-anchored CTA\'s existing footer spacing and adds the system inset', () => {
    expect(scrollBottomPadding(0, Spacing.md)).toBe(Spacing.md);
    expect(scrollBottomPadding(133, Spacing.md)).toBe(Spacing.md + 133);
  });
});

/** WCAG's contrast ratio of two 6-digit hex colours. */
function contrast(a: string, b: string): number {
  const light = (hex: string) => [1, 3, 5]
    .map(i => parseInt(hex.slice(i, i + 2), 16) / 255)
    .map(x => (x <= 0.03928 ? x / 12.92 : ((x + 0.055) / 1.055) ** 2.4))
    .reduce((sum, x, i) => sum + x * [0.2126, 0.7152, 0.0722][i], 0);
  const [hi, lo] = [light(a), light(b)].sort((x, y) => y - x);
  return (hi + 0.05) / (lo + 0.05);
}

describe.each([['dark', DARK], ['light', LIGHT]])('the %s theme is readable (4.5:1)', (_name, c) => {
  type Name = keyof typeof DARK;
  const pairs: [Name, Name][] = [
    ...(['textPrimary', 'textSecondary', 'textDim', 'gold', 'red', 'blue', 'green', 'purple'] as const)
      .flatMap(t => (['bg', 'surface', 'surfaceHigh'] as const).map((b): [Name, Name] => [t, b])),
    ...(['gold', 'red', 'blue', 'green', 'purple'] as const).map((b): [Name, Name] => ['onAccent', b]),
    ...(['goldDim', 'redDim', 'blueDim', 'greenDim'] as const).map((b): [Name, Name] => ['textPrimary', b]),
    ['pickedInk', 'picked'], ['dieInk', 'die'], ['dieInk', 'dieLow'], ['dieInk', 'dieEmpty'],
  ];
  it.each(pairs)('%s on %s', (text, on) => { expect(contrast(c[text], c[on])).toBeGreaterThanOrEqual(4.5); });
});

describe('the theme picked in Settings', () => {
  const start = (kept: string | null | Error, device: 'light' | 'dark') => {
    let theme!: typeof import('../theme');
    jest.isolateModules(() => {
      jest.doMock('expo-sqlite/kv-store', () => ({
        __esModule: true, default: { getItemSync: () => { if (kept instanceof Error) throw kept; return kept; } },
      }));
      const { Appearance } = require('react-native') as typeof import('react-native');
      jest.spyOn(Appearance, 'getColorScheme').mockReturnValue(device);
      theme = require('../theme') as typeof import('../theme');
    });
    return theme;
  };
  it('is what the app starts in, whatever the phone uses', () => {
    expect(start('light', 'dark').Colors.bg).toBe(LIGHT.bg);
    expect(start('dark', 'light').Colors.bg).toBe(DARK.bg);
  });
  it('is the phone\'s own until one is picked, or when the choice cannot be read', () => {
    expect(start(null, 'light').Colors.bg).toBe(LIGHT.bg);
    expect(start(null, 'dark').Colors.bg).toBe(DARK.bg);
    expect(start(new Error('no storage'), 'light').Colors.bg).toBe(LIGHT.bg);
  });
});

// A colour written out in a screen is the same in both themes: right for the dimming behind a window, the camera and a QR code, unreadable elsewhere.
it('screens take their colours from the theme', () => {
  const root = path.resolve(__dirname, '..', '..');
  const allowed = new Set(['src/components/QrScannerModal.tsx', 'src/components/live/RoomCodeCard.tsx', 'src/components/Pieces.tsx']);
  const files = (dir: string): string[] => fs.readdirSync(dir, { withFileTypes: true }).flatMap(e =>
    e.isDirectory() ? (e.name === '__tests__' ? [] : files(path.join(dir, e.name))) : e.name.endsWith('.tsx') || /Styles\.ts$/.test(e.name) ? [path.join(dir, e.name)] : []);
  const written = [...files(path.join(root, 'app')), ...files(path.join(root, 'src'))]
    .map(f => ({ name: path.relative(root, f).split(path.sep).join('/'), text: fs.readFileSync(f, 'utf8') }))
    .filter(f => !allowed.has(f.name))
    .flatMap(f => [...f.text.matchAll(/['"](#[0-9a-fA-F]{3,8})['"]/g)].filter(m => !/^#0{3,6}/.test(m[1])).map(m => `${f.name}: ${m[1]}`));
  expect(written).toEqual([]);
});
