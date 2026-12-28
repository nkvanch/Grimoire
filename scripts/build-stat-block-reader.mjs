// The reader of monsters out of a text, for the desktop app: src/content/monsters/importMonsters.ts and src/content/pdf, in one file of
// plain JavaScript that Qt's engine runs. After a change to the reader:
//   node scripts/build-stat-block-reader.mjs "<the desktop app's folder>/ui/js/monsterReader.js"
import { execFileSync } from 'node:child_process';
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { runInNewContext } from 'node:vm';
import { build } from 'esbuild';

const outfile = process.argv[2];
if (!outfile) throw new Error('Say where the file goes.');
const EXPORTS = `
export { importMonsters, traitFromText } from './src/content/monsters/importMonsters';
export { openPdf } from './src/content/pdf/pdfText';
export { bookText } from './src/content/pdf/pageOrder';`;
// what Qt's engine does not know
const MISSING = `if (!Array.prototype.flatMap) Object.defineProperty(Array.prototype, 'flatMap', { value: function (f) {
  const all = [];
  this.forEach((v, i) => { const part = f(v, i, this); if (Array.isArray(part)) part.forEach(p => all.push(p)); else all.push(part); });
  return all;
} });`;
await build({
  stdin: { contents: EXPORTS, resolveDir: process.cwd(), loader: 'ts' },
  outfile,
  bundle: true,
  format: 'iife',
  globalName: 'MonsterReader',
  target: 'es2016',
  charset: 'ascii', // the engine reads it as it is, whatever the program was built with
  legalComments: 'none',
  banner: { js: "// Made by the phone app's scripts/build-stat-block-reader.mjs from src/content/monsters and src/content/pdf. Change it there.\n" + MISSING },
});

// With a second path, the desktop's tests that its engine makes the same: some blocks of both SRDs and a monster in the file of each other
// tool, with what the reader makes of them here; and beside it two pages of the SRD 5.2.1 (monster-book.pdf) with their text.
//   node scripts/build-stat-block-reader.mjs "<...>/ui/js/monsterReader.js" "<...>/tests/fixtures/parity/monster-text.json"
const fixture = process.argv[3];
if (fixture) {
  const { importMonsters, openPdf, bookText } = runInNewContext(`${readFileSync(outfile, 'utf8')};MonsterReader`);
  const every = Number(process.argv[4] ?? 40);
  const newer = execFileSync('pdftotext', ['-raw', '-enc', 'UTF-8', 'third_party/wotc/srd/5.2.1/SRD_CC_v5.2.1.pdf', '-'], { encoding: 'utf8', maxBuffer: 1e8 });
  const texts = [readFileSync('third_party/wotc/srd/5.1/extracted/monsters.txt', 'utf8'), newer.replace(/\r\n/g, '\n')].flatMap(text => {
    const starts = [...text.matchAll(/^(?:Tiny|Small|Medium|Large|Huge|Gargantuan)\b.*,.*$/gm)].map(m => text.lastIndexOf('\n', m.index - 2) + 1);
    return starts.flatMap((from, i) => (i % every ? [] : [text.slice(from, starts[i + 1])]));
  });
  const samples = await build({ entryPoints: ['src/content/monsters/__fixtures__/otherTools.ts'], bundle: true, format: 'iife', globalName: 'Samples', write: false });
  const { ATTACK: _, ...tools } = runInNewContext(`${samples.outputFiles[0].text};Samples`);
  const cases = [...texts, ...Object.values(tools).map(t => JSON.stringify(t))].map(text => ({ text, expected: importMonsters(text, []) }));
  writeFileSync(fixture, `${JSON.stringify(cases, null, 1)}\n`);
  console.log(`${cases.length} cases, ${cases.filter(c => c.expected.length === 1).length} of them one monster`);

  const book = join(dirname(fixture), 'monster-book.pdf');
  if (existsSync(book)) {
    const bytes = readFileSync(book);
    const pdf = openPdf((from, length) => bytes.subarray(from, from + length), bytes.length);
    writeFileSync(book.replace(/pdf$/, 'txt'), bookText(Array.from({ length: pdf.pages }, (_, i) => pdf.page(i))));
  }
}
