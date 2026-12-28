// Re-reads the 5.5e texts that hold a table from the System Reference Document 5.2.1 (Creative Commons Attribution 4.0): every magic
// item, and the entries of the Rules Reference and the spells named below. The first extraction (October 2026) read a table column by
// column ("Omen Weal Woe ... Good Bad"), lost the numbers that stood alone on a line, and put two tables into the entry printed beside
// them. Here a table is a line for each row, its cells separated by " | ", and paragraphs stand apart. Only the texts change.
//
//   npx tsx scripts/gen-texts-2024.ts
import fs from 'fs';
import os from 'os';
import path from 'path';
import { execFileSync } from 'child_process';
import { MAGIC_ROWS } from '../src/content/items/magicItems2024Data';
import { EQUIPMENT_RULES_2024, GLOSSARY_2024, RuleEntry, TOOLBOX_2024 } from '../src/content/rules/rulesReference2024Data';
import { SPELL_VERSIONS_2024 } from '../src/content/spells/spellVersions2024';

const root = path.join(__dirname, '..');
const pdf = path.join(root, 'third_party', 'wotc', 'srd', '5.2.1', 'SRD_CC_v5.2.1.pdf');

// ── the document's lines ─────────────────────────────────────────────────────
// pdftotext's reading modes each know one thing: `-raw` the reading order, a printed line on a line; `-layout` how far a line is
// indented, which is how a paragraph starts; `-table` where the cells of a row stand.
function pages(mode: string): string[][] {
  const file = path.join(os.tmpdir(), `srd521${mode}.txt`);
  execFileSync('pdftotext', [mode, '-enc', 'UTF-8', pdf, file], { stdio: 'ignore' });
  return fs.readFileSync(file, 'utf8').split('\f').map(p => p.split(/\r?\n/));
}
const squeeze = (t: string) => t.replace(/\s+/g, '');

const plain = (t: string) => t.replace(/[‘’]/g, "'").replace(/[“”]/g, '"').replace(/—/g, '--').replace(/[−‐‑]/g, '-').replace(/\u00AD/g, '');

type Place = { row: number; at: number[] };
/** Where the printed lines of a page stand in another mode's page: the row, and the column of each letter. */
function places(page: string[], texts: string[]): Place[] {
  const rows = page.map(l => ({ text: squeeze(l), at: [...l].flatMap((c, i) => (/\s/.test(c) ? [] : [i])) }));
  const all = texts.map(squeeze).map(s => rows.flatMap((r, row) => {
    const found: Place[] = [];
    for (let k = r.text.indexOf(s); k >= 0; k = r.text.indexOf(s, k + 1)) found.push({ row, at: r.at.slice(k, k + s.length) });
    return found;
  }));
  // a line found once is sure; one found several times ("Spell", "Potion of Healing") stands where its neighbours do, or under the line it goes on from
  const sure = all.map(found => (found.length === 1 ? found[0] : null)), letters = (p: Place) => p.at.map(c => `${p.row}:${c}`);
  const taken = new Set(sure.flatMap(p => (p ? letters(p) : []))), away = (p: Place, q?: Place | null) => (q ? Math.abs(p.row - q.row) + Math.abs(p.at[0] - q.at[0]) / 5 : 0);
  all.forEach((found, i) => {
    if (sure[i]) return;
    const next = /^[a-z]/.test(texts[i]) ? null : sure.slice(i + 1).find(Boolean), far = (p: Place) => away(p, sure[i - 1]) + away(p, next);
    const place = found.filter(p => !letters(p).some(x => taken.has(x))).sort((p, q) => far(p) - far(q))[0] ?? { row: 0, at: [] };
    letters(place).forEach(x => taken.add(x));
    sure[i] = place;
  });
  return sure as Place[];
}

type Cell = { text: string; at: number };
type Line = { text: string; cells: Cell[]; indent: number };
const layout = pages('-layout'), tables = pages('-table');
const lines: Line[] = pages('-raw').flatMap((page, n) => {
  const texts = page.map(l => l.trim()).filter(l => l && !/^(?:\d+ )?System Reference Document 5\.2\.1(?: \d+)?$/.test(l) && l !== String(n + 1));
  const left = places(layout[n], texts).map(p => p.at[0] ?? 0), inTable = places(tables[n], texts), count = new Map<number, number>();
  for (const l of left) count.set(l, (count.get(l) ?? 0) + 1);
  // the edge of a line's column of the page: the most common left end at or a little before its own
  const edge = (at: number) => [...count].filter(([c]) => c <= at && c > at - 6).sort((x, y) => y[1] - x[1])[0][0];
  return texts.map((text, i) => ({ text: plain(text), cells: cellsOf(text, inTable[i].at), indent: left[i] - edge(left[i]) }));
});

/** A printed line's cells: a new one after a gap of two or more. */
function cellsOf(text: string, at: number[]): Cell[] {
  const cells: Cell[] = [];
  let n = 0;
  for (const word of text.split(/\s+/)) {
    if (!cells.length || at[n] - at[n - 1] > 2) cells.push({ text: plain(word), at: at[n] ?? 0 });
    else cells[cells.length - 1].text += ` ${plain(word)}`;
    n += word.length;
  }
  return cells;
}
const lineOf = (text: string, from = 0) => {
  const at = lines.findIndex((l, i) => i >= from && l.text === text);
  if (at < 0) throw new Error(`no line "${text}"`);
  return at;
};
// What the document prints in the middle of another text: its first line, the line after it, and the line it belongs before (none: no text here has it).
for (const [first, next, before] of [
  ['Apparatus of the Crab Levers', 'Armor of Vulnerability', 'Armor, +1, +2, or +3'],
  ['Travel Terrain', 'Intelligence or Wisdom. One or both abilities are', 'Good Roads'],
  ['Airborne and Waterborne Vehicles', 'Item Cost'],
  ['Environmental Effects', 'Deep Water'],
]) {
  const from = lineOf(first), part = lines.splice(from, lineOf(next, from) - from);
  if (before) lines.splice(lineOf(before), 0, ...part);
}

// ── lines to text ────────────────────────────────────────────────────────────
// The document's own words, to tell a word cut at the end of a line ("suc-", "ceed") from one written with a hyphen ("self-", "propelled").
const whole = new Set<string>(), hyphened = new Set<string>();
for (const l of lines) {
  for (const word of l.text.toLowerCase().split(/[^a-z-]+/)) {
    word.split('-').forEach((part, i, parts) => { whole.add(part); if (i && part && parts[i - 1]) hyphened.add(`${parts[i - 1]}-${part}`); });
  }
}
/** Printed lines as one text. */
const join = (list: string[]) => list.reduce((t, l) => {
  const cut = /([a-z]+)-$/i.exec(t), rest = /^[a-z]+/.exec(l);
  if (cut && rest && !hyphened.has(`${cut[1]}-${rest[0]}`.toLowerCase())) {
    if (!whole.has((cut[1] + rest[0]).toLowerCase())) unknown.add(cut[1] + rest[0]);
    return t.slice(0, -1) + l;
  }
  return !t || /[-/]$/.test(t) ? t + l : `${t} ${l}`;
}, '');
const unknown = new Set<string>();

/** Lines that stand alone: the titles of tables and of the parts of a stat block. */
const TITLES = new Set(['Apparatus of the Crab Levers', 'Cube of Force Faces', 'Deck of Illusions', 'Feather Tokens', 'Mysterious Deck',
  'Gray Bag of Tricks', 'Rust Bag of Tricks', 'Tan Bag of Tricks', 'Wand of Wonder Effects', 'Traits', 'Actions',
  'Object Armor Class', 'Object Hit Points', 'Carrying Capacity', 'Damage Types', 'Water Needs per Day', 'Food Needs per Day', 'Influence Checks', 'Search', 'Areas of Knowledge',
  'Travel Terrain', 'Sample Fear DCs', 'Sample Mental Stress Effects', 'XP Budget per Character', 'Coin Values', 'Food, Drink, and Lodging', 'Hirelings', 'Spellcasting Services',
  'Spell Scroll Costs', 'Magical Contagion', 'Ingested Poison', 'Inhaled Poison', 'Contact Poison', 'Injury Poison', 'Omens', 'Materials', 'Teleportation Outcome', 'Precipitation', 'Temperature', 'Wind',
  'Divine Word Effects', 'Prismatic Rays', 'Prismatic Layers']);
/** Headers printed on several lines, or so close that no gap shows. Any other header is the first line with a gap. */
const HEADERS: Record<string, string[]> = {
  'Spell Charge Cost': ['Spell', 'Charge Cost'],
  'Spell Charge Cost Spell Charge Cost': ['Spell', 'Charge Cost', 'Spell', 'Charge Cost'],
  '1d100 (13-Card Deck) 1d100 (22-Card Deck) Card': ['1d100 (13-Card Deck)', '1d100 (22-Card Deck)', 'Card'],
  'Number of Spheres Lightning Damage Number of Spheres Lightning Damage': ['Number of Spheres', 'Lightning Damage', 'Number of Spheres', 'Lightning Damage'],
  'Terrain Maximum Pace Encounter Distance Foraging DC Navigation DC Search DC': ['Terrain', 'Maximum Pace', 'Encounter Distance', 'Foraging DC', 'Navigation DC', 'Search DC'],
  'Example Save DC Psychic Damage': ['Example', 'Save DC', 'Psychic Damage'],
  "Party's Level ------Encounter Difficulty ------ Low Moderate High": ["Party's Level", 'Low', 'Moderate', 'High'],
  'Familiarity Mishap Similar Area Off Target On Target': ['Familiarity', 'Mishap', 'Similar Area', 'Off Target', 'On Target'],
};

type Header = { cells: string[]; at: number[]; lines: number };
/** The header of a table that starts at this line: its cells, where they stand, and how many lines it is printed on. */
function headerAt(list: Line[], i: number): Header | null {
  for (let n = 1; n <= 8; n++) {
    const printed = list.slice(i, i + n), cells = HEADERS[printed.map(l => l.text).join(' ')];
    if (cells) return { cells, at: [...new Set(printed.flatMap(l => l.cells.map(c => c.at)))].sort((a, b) => a - b), lines: n };
  }
  const { cells, text } = list[i];
  return cells.length > 1 && !TITLES.has(text) && !ITEM.test(text) ? { cells: cells.map(c => c.text), at: cells.map(c => c.at), lines: 1 } : null;
}

const near = (a: number, b: number) => Math.abs(a - b) <= 4;
/** The rows printed under a header, in one column of the page. */
function rowsOf(printed: Line[], header: Header): string[][] {
  const width = header.cells.length, full = printed.filter(l => l.cells.length === width);
  const columns = header.cells.map((_, k) => full.map(l => l.cells[k].at).sort((a, b) => a - b)[full.length >> 1] ?? header.at[k]);
  const column = (at: number) => columns.reduce((best, c, k) => (Math.abs(c - at) < Math.abs(columns[best] - at) ? k : best), 0);
  const rows: string[][][] = [];
  let alone = false; // the line before held only the start of a row's first cell
  for (const l of printed) {
    const first = column(l.cells[0].at) === 0, single = l.cells.length === 1;
    if (!rows.length || l.cells.length === width || (first && !(single && alone))) rows.push(columns.map(() => []));
    l.cells.forEach((c, k) => rows[rows.length - 1][l.cells.length === width ? k : column(c.at)].push(c.text));
    alone = first && single;
  }
  return rows.map(r => r.map(join));
}

/** The table that starts at line `i`: its text, and the line after it. */
function tableAt(list: Line[], i: number): [string, number] {
  let header = headerAt(list, i)!, part: Line[] = [];
  const width = header.cells.length, rows: string[][] = [];
  // the rest of a cell: right of the first column, and not in the next column of the page unless the table reaches over both
  const later = (l?: Line) => !!l && l.cells[0].at > part[0].cells[0].at + 4
    && (l.cells[0].at < part[0].cells[0].at + 50 || [...header.at, ...part.flatMap(x => x.cells.map(c => c.at))].some(at => near(at, l.cells[0].at)));
  const first = (l?: Line) => !!l && near(l.cells[0].at, part[0].cells[0].at) && !TITLES.has(l.text) && !ITEM.test(l.text);
  // a line that holds only the start of a row, or a heading above the rows of a group; the first line of a paragraph is indented by 2
  const opens = (k: number): boolean => first(list[k]) && list[k].cells.length === 1 && list[k].indent !== 2 && (later(list[k + 1]) || list[k + 1]?.cells.length === width || opens(k + 1));
  for (i += header.lines; i < list.length; i++) {
    const again = headerAt(list, i), l = list[i];
    if (again && again.cells.join() === header.cells.join()) { // printed again where the table goes on in the next column of the page
      rows.push(...rowsOf(part, header));
      [header, part] = [again, []];
      i += again.lines - 1;
    } else if (again && again.cells[width - 1] === header.cells[width - 1]) break; // another table
    else if (!part.length || later(l) || (first(l) && l.cells.length > 1) || opens(i)) part.push(l);
    else break;
  }
  rows.push(...rowsOf(part, header));
  // two halves printed side by side come one after the other
  const half = width / 2, twice = header.cells.slice(0, half).join() === header.cells.slice(half).join();
  const all = twice ? [header.cells.slice(0, half), ...rows.map(r => r.slice(0, half)), ...rows.map(r => r.slice(half)).filter(r => r.some(Boolean))] : [header.cells, ...rows];
  return [all.map(r => r.join(' | ').replace(/(?: \| )+$/, '')).join('\n'), i];
}

/** Lines that go on a line of their own, one under the other: the items of a list, footnotes, formulas and the head of a trap. */
const ITEM = /^(?:[•*†]|[A-Z][\w() ]* = |(?:Nuisance|Deadly) Trap \(|(?:Trigger|Duration): )/;
const NAME = /^[A-Z][a-z]+$/, ENDS = /[.!?:]["')]*$/, HEAD = /^[A-Z][\w'-]*(?: [\w'/-]+){0,5}(?: \([^)]*\))?\. [A-Z]/;
/** Printed lines as text: paragraphs apart, the items of a list, the rows of a table and the top of a stat block on lines of their own. */
function textOf(list: Line[]): string {
  const out: string[] = [];
  let open: Line[] = []; // the paragraph being read
  const close = () => { if (open.length) out.push(join(open.map(l => l.text))); open = []; };
  for (let i = 0; i < list.length; i++) {
    const l = list[i], before = open[open.length - 1];
    if (/^AC \d/.test(list[i + 2]?.text ?? '')) {
      const end = list.findIndex((x, k) => k > i && /^CR /.test(x.text));
      close();
      out.push(list.slice(i, end + 1).map(x => x.text).filter(t => !/^MOD SAVE/.test(t))
        .map(t => t.replace(/([A-Z][a-z]{2}) (\d+) ([+-]\d+) ([+-]\d+)(?= ([A-Z])|$)/g, (_, name, score, mod, save, more) => `${name} ${score} (${mod}, save ${save})${more ? ',' : ''}`))
        .reduce((t, x) => t + (t.endsWith(',') ? ' ' : '\n') + x));
      i = end;
    } else if (TITLES.has(l.text)) { close(); out.push(l.text); }
    else if (NAME.test(l.text) && before?.text.endsWith(':')) { // names printed in columns
      const names = [];
      while (NAME.test(list[i]?.text ?? '')) names.push(list[i++].text);
      close();
      out.push(names.join(', '));
      i--;
    } else if ((!open.length || ENDS.test(before.text)) && headerAt(list, i)) {
      close();
      const [table, next] = tableAt(list, i);
      out.push(table);
      i = next - 1;
    } else {
      // a paragraph's first line is indented; in a list of terms ("Splash. The decanter ...") it is the lines after the first that are
      const hanging = open.length > 1 && !open[0].indent && open[1].indent > 0, term = HEAD.test(l.text);
      const starts = ITEM.test(l.text) || (ITEM.test(open[0]?.text ?? '') ? term || (l.indent < 2 && !/^[a-z\d"(]/.test(l.text))
        : open.length > 0 && ENDS.test(before.text) && (hanging ? !l.indent || (term && !list[i + 1]?.indent) : l.indent > 0 || term));
      if (starts) close();
      open.push(l);
    }
  }
  close();
  return out.reduce((t, b, k) => t + (!k ? '' : TITLES.has(out[k - 1]) || (ITEM.test(b) && ITEM.test(out[k - 1])) ? '\n' : '\n\n') + b, '');
}

// ── magic items ──────────────────────────────────────────────────────────────
const typeLine = /^(?:Armor|Potion|Ring|Rod|Scroll|Staff|Wand|Weapon|Wondrous Item)\b/;
const found = MAGIC_ROWS.map(row => {
  const at = lines.findIndex((l, i) => typeLine.test(lines[i + 1]?.text ?? '') ? l.text === row.name : typeLine.test(lines[i + 2]?.text ?? '') && join([l.text, lines[i + 1].text]) === row.name);
  if (at < 0) throw new Error(`${row.name}: no heading`);
  return { row, at };
}).sort((a, b) => a.at - b.at);
const itemsEnd = lines.findIndex((l, i) => i > found[found.length - 1].at && l.text === 'Monsters');
const texts = new Map(found.map(({ row, at }, k) => {
  let from = at + (typeLine.test(lines[at + 1].text) ? 1 : 2), head = '';
  while (head.length < row.typeLine.length) head = join([head, lines[from++].text].filter(Boolean));
  if (head !== row.typeLine) throw new Error(`${row.name}: "${head}" is not "${row.typeLine}"`);
  return [row.id, textOf(lines.slice(from, found[k + 1]?.at ?? itemsEnd))] as const;
}));

// ── rules reference ──────────────────────────────────────────────────────────
/** The entries of one part of the rules, which stand in the document's order between two lines. */
function entries(rows: RuleEntry[], from: number, to: number): [string, string][] {
  let at = from;
  const heads = rows.map(row => {
    const name = row.name + (row.tag ? ` [${row.tag}]` : ''), two = (i: number) => `${lines[i].text} ${lines[i + 1].text}` === name;
    while (at < to && lines[at].text !== name && !two(at)) at++;
    if (at >= to) throw new Error(`${name}: no heading`);
    const head = at;
    at += lines[at].text === name ? 1 : 2;
    return { head, body: at };
  });
  return rows.map((row, k) => [row.id, textOf(lines.slice(heads[k].body, heads[k + 1]?.head ?? to))]);
}
const toolbox = lineOf('Gameplay Toolbox'), lifestyle = lineOf('Lifestyle Expenses');
const rules = new Map([
  ...entries(GLOSSARY_2024, lineOf('Ability Check', toolbox - 2000), toolbox),
  ...entries(TOOLBOX_2024, toolbox, lineOf('Magic Items', toolbox)),
  ...entries(EQUIPMENT_RULES_2024.slice(0, 1), lineOf('Coins'), lineOf('Weapons', lineOf('Coins'))),
  ...entries(EQUIPMENT_RULES_2024.slice(1), lifestyle, lineOf('Casting in Armor', lifestyle)),
]);

// ── the spells the first extraction garbled: a table, a lost dash ("level 35 slot"), a word cut in two ──
const spellHead = (i: number) => /^(?:Level \d \w+|\w+ Cantrip) \(/.test(lines[i + 1]?.text ?? '');
const garbled = ['augury', 'bestow_curse', 'confusion', 'control_weather', 'creation', 'dancing_lights', 'disguise_self', 'divine_word', 'earthquake', 'false_life',
  'flame_strike', 'globe_of_invulnerability', 'grease', 'hex', 'hunters_mark', 'magic_weapon', 'prismatic_spray', 'prismatic_wall', 'raise_dead', 'reincarnate',
  'reverse_gravity', 'scrying', 'storm_of_vengeance', 'teleport', 'wall_of_stone'];
const HIGHER = 'Using a Higher-Level Spell Slot. ';
const spells = new Map<string, string>(), higher = new Map<string, string>();
for (const id of garbled) {
  const head = lines.findIndex((l, i) => l.text === SPELL_VERSIONS_2024[id].name && spellHead(i));
  const from = lines.findIndex((l, i) => i > head && l.text.startsWith('Duration: ')) + 1;
  const text = textOf(lines.slice(from, lines.findIndex((l, i) => i > head && spellHead(i)))).replace(/–/g, '-').replace(/…/g, '...'); // that file writes both this way
  const [description, more] = text.split(HIGHER);
  spells.set(id, description.trim());
  if (more) higher.set(id, more);
}

// ── into the data files, which hold one record on a line ─────────────────────
function write(file: string, field: string, texts: ReadonlyMap<string, string>) {
  const at = path.join(root, 'src', 'content', file), left = new Set(texts.keys());
  const text = fs.readFileSync(at, 'utf8').replace(/^ {2}(?:\{"id": )?"(\w+)".*$/gm, (line, id) => {
    if (!left.delete(id)) return line;
    return line.replace(new RegExp(`"${field}": (?:null|"(?:[^"\\\\]|\\\\.)*")`), () => `"${field}": ${JSON.stringify(texts.get(id))}`);
  });
  if (left.size) throw new Error(`${file} has no record ${[...left].join(', ')}`);
  fs.writeFileSync(at, text);
  console.log(`${file}: ${texts.size} texts`);
}
write('items/magicItems2024Data.ts', 'text', texts);
write('rules/rulesReference2024Data.ts', 'text', rules);
write('spells/spellVersions2024.ts', 'description', spells);
write('spells/spellVersions2024.ts', 'upcast', higher);
console.log('Words put together that the document has nowhere else (look them over):', [...unknown].join(', '));
