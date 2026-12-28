// The text of a PDF, page by page. Both apps run this file
// (scripts/build-stat-block-reader.mjs), so it uses nothing newer than the desktop app's JavaScript engine knows.
import { fontKey, readFont, type Font } from './pdfFonts';
import type { Piece } from './pageOrder';
import { Bytes, Lexer, PdfFile, Ref, Stream, Word, type Dict, type ReadBytes, type Value } from './pdfObjects';

/** What stands on each page; `bookText` makes one text of it. */
export type Pdf = { pages: number; page: (from0: number) => Piece[] };

type Matrix = [number, number, number, number, number, number];
const SAME: Matrix = [1, 0, 0, 1, 0, 0];
const times = (a: Matrix, b: Matrix): Matrix => [
  a[0] * b[0] + a[1] * b[2],
  a[0] * b[1] + a[1] * b[3],
  a[2] * b[0] + a[3] * b[2],
  a[2] * b[1] + a[3] * b[3],
  a[4] * b[0] + a[5] * b[2] + b[4],
  a[4] * b[1] + a[5] * b[3] + b[5],
];

/** The place moved by x and y of its own measure. */
const moved = (m: Matrix, x: number, y: number): Matrix => [m[0], m[1], m[2], m[3], x * m[0] + y * m[2] + m[4], x * m[1] + y * m[3] + m[5]];

type State = {
  place: Matrix;
  font: Font | null;
  size: number;
  letters: number;
  words: number;
  stretch: number;
  leading: number;
  rise: number;
};

/** Puts what is drawn together to pieces of a line: a space where the print leaves a gap, a new piece where it moves down, back or far on. */
class Pieces {
  readonly list: Piece[] = [];
  constructor(private readonly file: PdfFile) {}
  private last = { text: '', x: 0, y: 0 };

  add(text: string, x: number, y: number, endX: number, size: number): void {
    if (!text) return;
    // a word printed twice, a hair apart, is one bold word
    if (text === this.last.text && Math.abs(y - this.last.y) < size * 0.2 && Math.abs(x - this.last.x) < size * 0.2) return;
    this.last = { text, x, y };
    const piece = this.list[this.list.length - 1];
    if (piece) {
      const gap = x - piece.endX;
      const wide = Math.max(size, piece.size);
      if (Math.abs(y - piece.y) <= wide * 0.5 && gap >= -wide * 0.5 && gap < Math.min(size, piece.size) * 1.5) {
        piece.text += gap > wide * 0.15 ? ` ${text}` : text;
        piece.endX = endX;
        piece.size = wide;
        return;
      }
    }
    this.file.spend(1000); // putting them in order takes far longer than reading them
    this.list.push({ text, x, endX, y, size });
  }
}

/** Opens a PDF by reading pieces of it. Fails, saying why, on a protected or unreadable file. */
export function openPdf(read: ReadBytes, size: number): Pdf {
  const file = new PdfFile(read, size);
  const fonts = new Map<unknown, Font>();
  const pages: { page: Dict; resources: Value | undefined }[] = [];
  const seen = new Set<number>();
  const collect = (value: Value | undefined, above: Value | undefined): void => {
    if (value instanceof Ref) {
      if (seen.has(value.id)) return;
      seen.add(value.id);
    }
    const node = file.dict(value);
    const resources = node.get('/Resources') ?? above;
    const kids = file.get(node.get('/Kids'));
    if (Array.isArray(kids)) kids.forEach(kid => collect(kid, resources));
    else if (node.size) pages.push({ page: node, resources });
  };
  collect(file.dict(file.trailer.get('/Root')).get('/Pages'), undefined);

  function run(content: Uint8Array, resources: Dict, start: State, pieces: Pieces, depth: number): void {
    let now = { ...start };
    const kept: State[] = [];
    let line = SAME;
    let at = SAME;
    let given: Value[] = [];
    const n = (i: number): number => (typeof given[i] === 'number' ? given[i] : 0);
    const down = (x: number, y: number) => (at = line = moved(line, x, y));
    const show = (v: Value | undefined): void => {
      const { font } = now;
      if (!(v instanceof Bytes) || !font) return;
      const scale = now.size * now.stretch;
      let text = '';
      let wide = 0;
      for (let i = 0; i + font.bytes <= v.data.length; i += font.bytes) {
        const code = font.bytes === 2 ? v.data[i] * 256 + v.data[i + 1] : v.data[i];
        text += font.letter(code);
        wide += (font.width(code) / 1000) * scale + (now.letters + (code === 32 && font.bytes === 1 ? now.words : 0)) * now.stretch;
      }
      const from = moved(times(at, now.place), 0, now.rise);
      at = moved(at, wide, 0);
      const upright = Math.abs(from[1]) < Math.abs(from[0]) * 0.2 && from[0] > 0; // text up the side of a page belongs to no stat block
      if (upright) pieces.add(text, from[4], from[5], from[4] + wide * from[0], Math.abs(from[3] * now.size));
    };
    const lexer = new Lexer(content);
    for (let v = lexer.next(); v !== undefined; v = lexer.next()) {
      if (!(v instanceof Word)) {
        given.push(v);
        continue;
      }
      switch (v.word) {
        case 'q':
          kept.push({ ...now });
          break;
        case 'Q':
          now = kept.pop() ?? now;
          break;
        case 'cm':
          now.place = times([n(0), n(1), n(2), n(3), n(4), n(5)], now.place);
          break;
        case 'BT':
          at = line = SAME;
          break;
        case 'Tm':
          at = line = [n(0), n(1), n(2), n(3), n(4), n(5)];
          break;
        case 'TD':
          now.leading = -n(1);
          down(n(0), n(1));
          break;
        case 'Td':
          down(n(0), n(1));
          break;
        case 'T*':
          down(0, -now.leading);
          break;
        case 'TL':
          now.leading = n(0);
          break;
        case 'Tc':
          now.letters = n(0);
          break;
        case 'Tw':
          now.words = n(0);
          break;
        case 'Tz':
          now.stretch = n(0) / 100;
          break;
        case 'Ts':
          now.rise = n(0);
          break;
        case 'Tf': {
          const value = file.dict(resources.get('/Font')).get(String(given[0]));
          const key = fontKey(value);
          let font = fonts.get(key);
          if (!font && value !== undefined) fonts.set(key, (font = readFont(file, file.dict(value))));
          now.font = font ?? null;
          now.size = n(1);
          break;
        }
        case "'":
          down(0, -now.leading);
          show(given[0]);
          break;
        case '"':
          now.words = n(0);
          now.letters = n(1);
          down(0, -now.leading);
          show(given[2]);
          break;
        case 'Tj':
          show(given[0]);
          break;
        case 'TJ':
          for (const part of Array.isArray(given[0]) ? given[0] : []) {
            if (typeof part === 'number') at = moved(at, (-part / 1000) * now.size * now.stretch, 0);
            else show(part);
          }
          break;
        case 'Do': {
          const form = file.get(file.dict(resources.get('/XObject')).get(String(given[0])));
          if (!(form instanceof Stream) || form.dict.get('/Subtype') !== '/Form' || depth > 8) break;
          const matrix = file.get(form.dict.get('/Matrix'));
          const place = Array.isArray(matrix) ? times(matrix as Matrix, now.place) : now.place;
          const own = form.dict.has('/Resources') ? file.dict(form.dict.get('/Resources')) : resources;
          run(file.bytes(form), own, { ...now, place }, pieces, depth + 1);
          break;
        }
        case 'ID': // a picture in the middle of the page: go on after it
          while (
            lexer.at < content.length &&
            !(content[lexer.at] === 69 && content[lexer.at + 1] === 73 && content[lexer.at - 1] <= 32 && !(content[lexer.at + 2] > 32))
          )
            lexer.at++;
          lexer.at += 2;
          break;
      }
      given = [];
    }
  }

  return {
    pages: pages.length,
    page(index) {
      const { page, resources } = pages[index];
      if (file.nextPage()) fonts.clear();
      const contents = file.get(page.get('/Contents'));
      const parts = (Array.isArray(contents) ? contents : [contents]).map(part => file.get(part)).filter(part => part instanceof Stream);
      const bytes = parts.map(part => file.bytes(part));
      const whole = new Uint8Array(bytes.reduce((sum, b) => sum + b.length + 1, 0)).fill(32);
      let at = 0;
      for (const b of bytes) {
        whole.set(b, at);
        at += b.length + 1;
      }
      const pieces = new Pieces(file);
      run(
        whole,
        file.dict(resources),
        { place: SAME, font: null, size: 1, letters: 0, words: 0, stretch: 1, leading: 0, rise: 0 },
        pieces,
        0,
      );
      const printed = new Set<string>(); // a line drawn twice at one place is a bold line
      return pieces.list
        .map(p => ({ ...p, text: p.text.replace(/\s+/g, ' ').trim() }))
        .filter(({ text, x, y }) => {
          const once = `${Math.round(x)} ${Math.round(y)} ${text}`;
          return text && !printed.has(once) && printed.add(once);
        });
    },
  };
}
