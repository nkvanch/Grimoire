// What the bytes of a PDF's text mean: which letter each one is, and how wide it is printed.
import { Bytes, isDict, Lexer, Ref, Stream, Word, type Dict, type PdfFile, type Value } from './pdfObjects';

export type Font = {
  /** How many bytes make one letter. */
  bytes: 1 | 2;
  letter: (code: number) => string;
  /** In thousandths of the letter size. */
  width: (code: number) => number;
};

const WINDOWS = '€ ‚ƒ„…†‡ˆ‰Š‹Œ Ž  ‘’“”•–—˜™š›œ žŸ';
const MAC =
  'ÄÅÇÉÑÖÜáàâäãåçéèêëíìîïñóòôöõúùûü†°¢£§•¶ß®©™´¨≠ÆØ∞±≤≥¥µ∂∑∏π∫ªºΩæø¿¡¬√ƒ≈∆«»… ÀÃÕŒœ–—“”‘’÷◊ÿŸ⁄€‹›ﬁﬂ‡·‚„‰ÂÊÁËÈÍÎÏÌÓÔÒÚÛÙıˆ˜¯˘˙˚¸˝˛ˇ';
const STANDARD = new Map([[0x27, '’'], [0x60, '‘'], [0xaa, '“'], [0xab, '«'], [0xac, '‹'], [0xad, '›'], [0xae, 'fi'], [0xaf, 'fl'], [0xb1, '–'], [0xb2, '†'], [0xb7, '•'], [0xba, '”'], [0xbb, '»'], [0xbc, '…'], [0xd0, '—']]); // prettier-ignore

// the names fonts give to what is not a letter of the alphabet
const NAMES = new Map(
  (
    'space  |exclam !|quotedbl "|numbersign #|dollar $|percent %|ampersand &|quotesingle \'|parenleft (|parenright )|asterisk *|plus +|comma ,|' +
    'hyphen -|period .|slash /|zero 0|one 1|two 2|three 3|four 4|five 5|six 6|seven 7|eight 8|nine 9|colon :|semicolon ;|less <|equal =|greater >|' +
    'question ?|at @|bracketleft [|backslash \\|bracketright ]|underscore _|grave `|braceleft {|bar ¦|braceright }|asciitilde ~|quoteleft ‘|' +
    'quoteright ’|quotedblleft “|quotedblright ”|quotesinglbase ‚|quotedblbase „|endash –|emdash —|bullet •|ellipsis …|fi fi|fl fl|ff ff|ffi ffi|' +
    'ffl ffl|minus −|multiply ×|divide ÷|degree °|onehalf ½|onequarter ¼|threequarters ¾|fraction ⁄|nbspace  |sfthyphen -|dagger †|daggerdbl ‡|' +
    'trademark ™|registered ®|copyright ©|germandbls ß|ae æ|AE Æ|oe œ|OE Œ|oslash ø|Oslash Ø|periodcentered ·|section §|paragraph ¶'
  )
    .split('|')
    .map(pair => [pair.slice(0, pair.indexOf(' ')), pair.slice(pair.indexOf(' ') + 1)] as const),
);
const ACCENTS: Record<string, string> = { acute: '\u0301', grave: '\u0300', circumflex: '\u0302', dieresis: '\u0308', tilde: '\u0303', ring: '\u030a', caron: '\u030c', cedilla: '\u0327' }; // prettier-ignore

function letterOf(name: string): string {
  if (name.length === 1) return name;
  const known = NAMES.get(name);
  if (known !== undefined) return known;
  if (name.includes('_')) return name.replace(/\..*/, '').split('_').map(letterOf).join('');
  const accented = /^([A-Za-z])(acute|grave|circumflex|dieresis|tilde|ring|caron|cedilla)$/.exec(name);
  if (accented) return (accented[1] + ACCENTS[accented[2]]).normalize('NFC');
  const code = /^(?:uni|u)([0-9A-Fa-f]{4,6})/.exec(name);
  if (code && parseInt(code[1], 16) <= 0x10ffff) return String.fromCodePoint(parseInt(code[1], 16));
  const dot = name.indexOf('.'); // "one.oldstyle"
  return dot > 0 ? letterOf(name.slice(0, dot)) : '';
}

function plainLetter(encoding: string, code: number): string {
  if (code < 32) return '';
  if (encoding === '/StandardEncoding' && STANDARD.has(code)) return STANDARD.get(code)!;
  if (encoding === '/MacRomanEncoding' && code > 127) return MAC[code - 128] ?? '';
  return code > 127 && code < 160 ? (WINDOWS[code - 128] ?? '') : String.fromCharCode(code);
}

const LAST = 0xffff; // a letter is one or two bytes of the text
const ENTRY = 64; // bytes of memory to remember one
const LETTER = 16; // what one of them stands for is a few letters at most ("ffi")

const codeOf = (v: Value | undefined): number => (v instanceof Bytes ? v.data.reduce((n, b) => n * 256 + b, 0) : Number(v));
function utf16(v: Value | undefined, more = 0): string {
  if (!(v instanceof Bytes)) return '';
  let out = '';
  const end = Math.min(v.data.length, LETTER);
  for (let i = 0; i + 1 < end; i += 2) out += String.fromCharCode(v.data[i] * 256 + v.data[i + 1] + (i + 2 >= end ? more : 0));
  return out;
}

/** The table a font brings for copying text out of it ("ToUnicode"). */
function lettersIn(file: PdfFile, bytes: Uint8Array): Map<number, string> {
  const letters = new Map<number, string>();
  const lexer = new Lexer(bytes);
  let given: Value[] = [];
  for (let v = lexer.next(); v !== undefined; v = lexer.next()) {
    if (!(v instanceof Word)) {
      given.push(v);
      continue;
    }
    if (v.word === 'endbfchar') for (let i = 0; i + 1 < given.length; i += 2) letters.set(codeOf(given[i]), utf16(given[i + 1]));
    if (v.word === 'endbfrange') {
      for (let i = 0; i + 2 < given.length; i += 3) {
        const [from, to, letter] = [codeOf(given[i]), codeOf(given[i + 1]), given[i + 2]];
        const last = Math.min(to, LAST);
        if (!(from >= 0 && last >= from)) continue;
        file.spend(ENTRY * (last - from + 1));
        for (let c = from; c <= last; c++) letters.set(c, Array.isArray(letter) ? utf16(letter[c - from]) : utf16(letter, c - from));
      }
    }
    given = [];
  }
  return letters;
}

function widthsOf(file: PdfFile, font: Dict): (code: number) => number {
  const widths = new Map<number, number>();
  const number = (v: Value | undefined, otherwise: number) => {
    const n = file.get(v);
    return typeof n === 'number' ? n : otherwise;
  };
  const inside = file.get(font.get('/DescendantFonts'));
  if (Array.isArray(inside)) {
    const own = file.dict(inside[0]);
    const list = file.get(own.get('/W'));
    if (Array.isArray(list)) {
      for (let i = 0; i + 1 < list.length;) {
        const from = number(list[i], 0);
        const next = file.get(list[i + 1]);
        if (Array.isArray(next)) {
          next.forEach((w, k) => widths.set(from + k, number(w, 0)));
          i += 2;
        } else {
          const last = Math.min(number(next, 0), LAST);
          const wide = number(list[i + 2], 0);
          i += 3;
          if (!(from >= 0 && last >= from)) continue;
          file.spend(ENTRY * (last - from + 1));
          for (let c = from; c <= last; c++) widths.set(c, wide);
        }
      }
    }
    const usual = number(own.get('/DW'), 1000);
    return code => widths.get(code) ?? usual;
  }
  // a font drawn by the file itself measures in units of its own
  const matrix = font.get('/Subtype') === '/Type3' ? file.get(font.get('/FontMatrix')) : null;
  const scale = Array.isArray(matrix) ? number(matrix[0], 0.001) * 1000 : 1;
  const first = number(font.get('/FirstChar'), 0);
  const list = file.get(font.get('/Widths'));
  if (Array.isArray(list)) list.forEach((w, i) => widths.set(first + i, number(w, 0) * scale));
  // without widths it is one of the few fonts every reader brings, and this is about their average
  const usual = number(file.dict(font.get('/FontDescriptor')).get('/MissingWidth'), widths.size ? 0 : 500);
  return code => widths.get(code) ?? usual;
}

export function readFont(file: PdfFile, font: Dict): Font {
  const table = file.get(font.get('/ToUnicode'));
  const letters = table instanceof Stream ? lettersIn(file, file.bytes(table)) : new Map<number, string>();
  const width = widthsOf(file, font);
  // without a table such a font only numbers its shapes, and nothing in the file says which letter a shape is
  if (font.get('/Subtype') === '/Type0') return { bytes: 2, width, letter: code => letters.get(code) ?? '' };

  const encoding = file.get(font.get('/Encoding'));
  const base = isDict(encoding) ? file.get(encoding.get('/BaseEncoding')) : encoding;
  const plain = typeof base === 'string' ? base : '/StandardEncoding';
  const named = new Map<number, string>();
  const differences = isDict(encoding) ? file.get(encoding.get('/Differences')) : null;
  if (Array.isArray(differences)) {
    let code = 0;
    for (const v of differences) {
      if (typeof v === 'number') code = v;
      else if (typeof v === 'string') named.set(code++, letterOf(v.slice(1)).slice(0, LETTER));
    }
  }
  return { bytes: 1, width, letter: code => letters.get(code) ?? named.get(code) ?? plainLetter(plain, code) };
}

/** A font's own number, or itself: what to remember it by. */
export const fontKey = (v: Value | undefined): unknown => (v instanceof Ref ? v.id : v);
