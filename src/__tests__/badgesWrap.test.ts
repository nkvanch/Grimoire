// A sign beside a name (Non-SRD, an edition, Homebrew) goes to the next line when the name is long or the text large; in a row that does
// not wrap it lay over the button next to it (audit 2026-12-28, finding 19).
import fs from 'fs';
import path from 'path';

const root = path.resolve(__dirname, '../..');
const read = (f: string) => fs.readFileSync(f, 'utf8');
const files = ['app', 'src/components']
  .flatMap(d => fs.readdirSync(path.join(root, d), { recursive: true }).map(f => path.join(root, d, String(f))))
  .filter(f => f.endsWith('.tsx') && !f.includes('__tests__'));

/** Where the style object `name` of this screen is written: here, or in the file it is imported from. */
function styleSheetOf(file: string, name: string): string {
  const from = new RegExp(`import \\{[^}]*\\b${name}\\b[^}]*\\} from '(\\.[^']+)'`).exec(read(file))?.[1];
  if (!from) return read(file);
  const at = path.resolve(path.dirname(file), from);
  return read([`${at}.ts`, `${at}.tsx`].find(f => fs.existsSync(f))!);
}

it('every row with a name and a sign wraps', () => {
  const rows = files.flatMap(file =>
    [...read(file).matchAll(/<View style=\{(\w+)\.(\w+)\}>\s*<Text[^>]*>(?:(?!<\/?View)[\s\S]){0,400}?<\w*Badge\b/g)].map(m => ({
      file: path.relative(root, file).replace(/\\/g, '/'),
      style: m[2],
      css: new RegExp(`\\b${m[2]}:\\s*\\{([^}]*)\\}`).exec(styleSheetOf(file, m[1]))?.[1] ?? '',
    })),
  );
  expect(rows.length).toBeGreaterThan(8);
  expect(rows.filter(r => /flexDirection: 'row'/.test(r.css) && !/flexWrap: 'wrap'/.test(r.css)).map(r => `${r.file} ${r.style}`)).toEqual(
    [],
  );
});
