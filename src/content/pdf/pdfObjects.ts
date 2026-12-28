// The objects a PDF is made of (ISO 32000): numbers, names, texts, lists, dictionaries and streams, each found by its number. Only what
// is asked for is read, so a book of 150 MB, nearly all of it pictures, costs no more than its text.
import { inflate } from './inflate';

export class Bytes {
  constructor(readonly data: Uint8Array) {}
}
export class Ref {
  constructor(readonly id: number) {}
}
/** A bare word: an instruction of a page, or "obj", "stream", "R". */
export class Word {
  constructor(readonly word: string) {}
}
export class Stream {
  constructor(
    readonly dict: Dict,
    readonly at: number,
  ) {}
}
export type Dict = Map<string, Value>;
/** A name is a string with its slash: "/Font". */
export type Value = number | boolean | null | string | Bytes | Ref | Word | Stream | Dict | Value[];

export type ReadBytes = (from: number, length: number) => Uint8Array;

const SPACE = new Uint8Array(256);
for (const c of [0, 9, 10, 12, 13, 32]) SPACE[c] = 1;
for (const c of '()<>[]{}/%') SPACE[c.charCodeAt(0)] = 2; // ends a word, and is something itself

const LETTERS = Array.from({ length: 256 }, (_, c) => String.fromCharCode(c));

const hex = (c: number): number => (c >= 48 && c <= 57 ? c - 48 : (c | 32) >= 97 && (c | 32) <= 102 ? (c | 32) - 87 : -1);

/** The values written in some bytes, one after another. */
export class Lexer {
  at = 0;
  constructor(readonly bytes: Uint8Array) {}

  /** The next value; undefined at the end. In a page "1 0 R" is no reference, so that is left to `object`. */
  next(): Value | undefined {
    const { bytes } = this;
    for (;;) {
      while (SPACE[bytes[this.at]] === 1) this.at++;
      if (bytes[this.at] !== 37) break; // %
      while (this.at < bytes.length && bytes[this.at] !== 10 && bytes[this.at] !== 13) this.at++;
    }
    if (this.at >= bytes.length) return undefined;
    const c = bytes[this.at];
    if ((c >= 48 && c <= 57) || c === 45 || c === 46 || c === 43) return this.number();
    if (c === 47) return this.name();
    if (c === 40) return this.text();
    if (c === 60) return bytes[this.at + 1] === 60 ? this.dict() : this.hexText();
    if (c === 91) {
      this.at++;
      return this.until(']');
    }
    if (SPACE[c] === 2) {
      this.at += c === 62 && bytes[this.at + 1] === 62 ? 2 : 1; // >>
      return new Word(c === 62 ? '>>' : String.fromCharCode(c));
    }
    const word = this.word();
    return word === 'true' ? true : word === 'false' ? false : word === 'null' ? null : new Word(word);
  }

  private word(): string {
    const { bytes } = this;
    const from = this.at;
    let at = from;
    while (at < bytes.length && !SPACE[bytes[at]]) at++;
    this.at = at;
    if (at - from === 1) return LETTERS[bytes[from]];
    if (at - from === 2) return LETTERS[bytes[from]] + LETTERS[bytes[from + 1]];
    return String.fromCharCode(...this.bytes.subarray(from, Math.min(this.at, from + 200)));
  }

  private number(): number | Word {
    const { bytes } = this;
    const from = this.at;
    // a page is mostly numbers, so a plain one ("12", "-0.25") is not made a text first
    const minus = bytes[from] === 45;
    let at = minus ? from + 1 : from;
    let digits = 0;
    let whole = 0;
    let parts = 0; // 0 before the point, then 1, 10, 100
    for (let c = bytes[at]; (c >= 48 && c <= 57) || (c === 46 && !parts); c = bytes[++at]) {
      if (c === 46) parts = 1;
      else {
        whole = whole * 10 + c - 48;
        parts *= 10;
        digits++;
      }
    }
    if (digits && digits < 16 && (at >= bytes.length || SPACE[bytes[at]])) {
      this.at = at;
      const n = parts ? whole / parts : whole;
      return minus ? -n : n;
    }
    const word = this.word();
    const n = Number(word);
    if (n === n) return n;
    const start = /^[+-]*\d*\.?\d*/.exec(word)![0]; // "12.5-3", "--4": what other readers make of it
    if (start.length === 0) return new Word(word);
    this.at = from + word.length;
    return Number(start.replace(/^[+-]*(?=[+-])/, '')) || 0;
  }

  private name(): string {
    this.at++;
    return '/' + this.word().replace(/#([0-9a-fA-F]{2})/g, (_, h: string) => String.fromCharCode(parseInt(h, 16)));
  }

  private text(): Bytes {
    const { bytes } = this;
    const out: number[] = [];
    this.at++;
    for (let depth = 1; this.at < bytes.length;) {
      let c = bytes[this.at++];
      if (c === 40) depth++;
      else if (c === 41 && --depth === 0) break;
      else if (c === 92) {
        c = bytes[this.at++];
        if (c >= 48 && c <= 55) {
          let n = c - 48;
          for (let i = 0; i < 2 && bytes[this.at] >= 48 && bytes[this.at] <= 55; i++) n = n * 8 + bytes[this.at++] - 48;
          c = n & 255;
        } else if (c === 13 || c === 10) {
          if (c === 13 && bytes[this.at] === 10) this.at++;
          continue; // a line broken only in the file
        } else c = c === 110 ? 10 : c === 114 ? 13 : c === 116 ? 9 : c === 98 ? 8 : c === 102 ? 12 : c;
      }
      out.push(c);
    }
    return new Bytes(Uint8Array.from(out));
  }

  private hexText(): Bytes {
    const digits: number[] = [];
    for (this.at++; this.at < this.bytes.length && this.bytes[this.at] !== 62; this.at++) {
      const digit = hex(this.bytes[this.at]);
      if (digit >= 0) digits.push(digit);
    }
    this.at++;
    const out = new Uint8Array((digits.length + 1) >> 1);
    digits.forEach((d, i) => (out[i >> 1] |= i & 1 ? d : d << 4));
    return new Bytes(out);
  }

  /** Everything up to the closing word, with "5 0 R" made one reference. */
  private until(end: string): Value[] {
    const out: Value[] = [];
    for (let v = this.next(); v !== undefined; v = this.next()) {
      if (v instanceof Word) {
        if (v.word === end) return out;
        if (v.word === 'R' && out.length > 1) {
          out.pop();
          out.push(new Ref(out.pop() as number));
          continue;
        }
      }
      out.push(v);
    }
    return out;
  }

  private dict(): Dict {
    this.at += 2;
    const list = this.until('>>');
    const dict: Dict = new Map();
    for (let i = 0; i + 1 < list.length; i += 2) if (typeof list[i] === 'string') dict.set(list[i] as string, list[i + 1]);
    return dict;
  }
}

export const isDict = (v: Value | undefined): v is Dict => v instanceof Map;

/** Where an object is: at a place of the file, or the n-th of those packed together in a stream. */
type Place = { at: number } | { inside: number; index: number };

/** How much work one page may be, in bytes looked at or unpacked. The heaviest page of the 27 books tried takes 5 MB. */
const PAGE = 16e6;

export class PdfFile {
  private left: number;
  private kept = 0;
  private places = new Map<number, Place>();
  private packs = new Map<number, { bytes: Uint8Array; starts: number[] }>();
  readonly trailer: Dict = new Map();

  constructor(
    private readonly read: ReadBytes,
    private readonly size: number,
  ) {
    this.left = 2 * PAGE + 4 * size; // a file without a table is looked through whole
    const head = String.fromCharCode(...read(0, Math.min(1024, size)));
    if (!head.includes('%PDF-')) throw new Error('This is not a PDF file.');
    const from = Math.max(0, size - 2048);
    const tail = String.fromCharCode(...read(from, size - from));
    const start = /startxref\s+(\d+)(?![\s\S]*startxref)/.exec(tail);
    try {
      const seen = new Set<number>();
      const next = start ? [Number(start[1])] : [];
      for (let at = next.pop(); at !== undefined; at = next.pop()) {
        if (seen.has(at)) continue;
        seen.add(at);
        const older = this.table(at);
        for (const key of ['/Prev', '/XRefStm']) if (typeof older.get(key) === 'number') next.push(older.get(key) as number);
      }
    } catch {
      this.places.clear(); // a damaged table: look for the objects themselves
    }
    if (!isDict(this.get(this.trailer.get('/Root')))) this.search();
    if (this.trailer.has('/Encrypt')) throw new Error('This PDF is protected, so its text cannot be read out of the file.');
  }

  /** Counts work done for the file. A small file can stand for endless work, made so by mistake or on purpose: that ends here. */
  spend(work: number): void {
    this.left -= work >= 0 ? work : Infinity; // no work is less than none
    this.kept += work;
    if (!(this.left >= 0)) throw new Error('This PDF asks for far more work than a book does, so it is not read.');
  }

  /** A new page may work anew. True when so much was read since the last time that what is remembered should be let go. */
  nextPage(): boolean {
    this.left = PAGE;
    if (this.kept < 4 * PAGE) return false;
    this.kept = 0;
    this.packs.clear();
    return true;
  }

  /** What the value stands for: the object, where it is a reference to one. */
  get(value: Value | undefined): Value | undefined {
    for (let n = 0; value instanceof Ref && n < 20; n++) value = this.object(value.id);
    return value instanceof Ref ? undefined : value;
  }

  dict(value: Value | undefined): Dict {
    const v = this.get(value);
    return v instanceof Stream ? v.dict : isDict(v) ? v : new Map();
  }

  /** What a stream holds, unpacked. Empty for one packed in a way only pictures use. */
  bytes({ dict, at }: Stream): Uint8Array {
    const given = this.get(dict.get('/Length'));
    const length = Math.max(0, Math.min(typeof given === 'number' ? given : 0, this.size - at));
    this.spend(length + 1000); // to find and start one costs more than its bytes
    let data = this.read(at, length);
    const list = (v: Value | undefined) => (Array.isArray(v) ? v : v === undefined || v === null ? [] : [v]);
    const filters = list(this.get(dict.get('/Filter') ?? dict.get('/F')));
    const settings = list(this.get(dict.get('/DecodeParms') ?? dict.get('/DP')));
    filters.forEach((f, i) => {
      const filter = this.get(f);
      if (filter === '/FlateDecode' || filter === '/Fl')
        data = unpredicted(
          inflate(data, this.left + 1, work => this.spend(work)),
          this.dict(settings[i]),
        );
      else if (filter === '/ASCII85Decode' || filter === '/A85') data = ascii85(data);
      else if (filter === '/ASCIIHexDecode' || filter === '/AHx') data = (new Lexer(Uint8Array.from([60, ...data])).next() as Bytes).data;
      else data = new Uint8Array(0);
      this.spend(data.length);
    });
    return data;
  }

  private object(id: number): Value | undefined {
    const place = this.places.get(id);
    if (!place) return undefined;
    if ('at' in place) return this.objectAt(place.at)?.value;
    let pack = this.packs.get(place.inside);
    if (!pack) {
      const stream = this.object(place.inside);
      if (!(stream instanceof Stream)) return undefined;
      const bytes = this.bytes(stream);
      const lexer = new Lexer(bytes);
      const first = this.get(stream.dict.get('/First')) as number;
      const starts: number[] = [];
      for (let n = this.get(stream.dict.get('/N')) as number; n > 0 && lexer.at < bytes.length; n--) {
        lexer.next();
        starts.push(first + (lexer.next() as number));
      }
      this.packs.set(place.inside, (pack = { bytes, starts }));
    }
    const lexer = new Lexer(pack.bytes);
    lexer.at = pack.starts[place.index];
    const value = lexer.next();
    this.spend(Math.max(0, lexer.at - pack.starts[place.index]) || 0);
    return value;
  }

  /** The object written at a place: "12 0 obj ...". Read in a piece that grows until the object is whole. */
  private objectAt(at: number): { id: number; value: Value } | null {
    for (let length = 1024; ; length *= 8) {
      const lexer = new Lexer(this.read(at, Math.min(length, this.size - at)));
      const id = lexer.next();
      lexer.next();
      const obj = lexer.next();
      if (typeof id !== 'number' || !(obj instanceof Word) || obj.word !== 'obj') return null;
      const value = lexer.next();
      const after = lexer.next();
      this.spend(lexer.at);
      if (after === undefined && at + length < this.size) continue;
      if (value === undefined) return null;
      if (!(after instanceof Word) || after.word !== 'stream' || !isDict(value)) return { id, value };
      if (lexer.at + 2 > lexer.bytes.length) continue;
      if (lexer.bytes[lexer.at] === 13) lexer.at++;
      if (lexer.bytes[lexer.at] === 10) lexer.at++;
      return { id, value: new Stream(value, at + lexer.at) };
    }
  }

  private place(id: number, place: Place): void {
    if (!this.places.has(id)) this.places.set(id, place); // the newest table is read first
  }

  private keep(trailer: Dict): Dict {
    trailer.forEach((v, k) => this.trailer.has(k) || this.trailer.set(k, v));
    return trailer;
  }

  /** One table of places, in either of its two forms; gives its trailer. */
  private table(at: number): Dict {
    const packed = this.objectAt(at)?.value;
    if (packed instanceof Stream) {
      const { dict } = packed;
      const bytes = this.bytes(packed);
      const widths = dict.get('/W') as number[];
      if (!(widths[0] + widths[1] + widths[2] > 0)) throw new Error('no table');
      const ranges = (dict.get('/Index') ?? [0, dict.get('/Size') as number]) as number[];
      let i = 0;
      const field = (width: number, otherwise: number): number => {
        let n = width ? 0 : otherwise;
        for (let k = 0; k < width && i < bytes.length; k++) n = n * 256 + bytes[i++];
        return n;
      };
      for (let r = 0; r < ranges.length; r += 2) {
        for (let id = ranges[r]; id < ranges[r] + ranges[r + 1] && i < bytes.length; id++) {
          const [kind, a, b] = [field(widths[0], 1), field(widths[1], 0), field(widths[2], 0)];
          if (kind === 1) this.place(id, { at: a });
          else if (kind === 2) this.place(id, { inside: a, index: b });
        }
      }
      return this.keep(dict);
    }
    for (let length = 65536; ; length *= 4) {
      const lexer = new Lexer(this.read(at, Math.min(length, this.size - at)));
      const first = lexer.next();
      if (!(first instanceof Word) || first.word !== 'xref') throw new Error('no table');
      let v = lexer.next();
      while (typeof v === 'number') {
        const count = lexer.next() as number;
        for (let id = v; id < v + count && lexer.at < lexer.bytes.length; id++) {
          const place = lexer.next() as number;
          lexer.next();
          const use = lexer.next();
          if (use instanceof Word && use.word === 'n') this.place(id, { at: place });
        }
        v = lexer.next();
      }
      const trailer = lexer.next();
      this.spend(lexer.at);
      if (v instanceof Word && v.word === 'trailer' && isDict(trailer)) return this.keep(trailer);
      if (at + length >= this.size) throw new Error('no trailer');
    }
  }

  /** Every "12 0 obj" of the file, for one whose table is missing or wrong. */
  private search(): void {
    this.places.clear();
    const packs: number[] = [];
    const STEP = 1 << 20;
    for (let from = 0; from < this.size; from += STEP) {
      const bytes = this.read(from, Math.min(STEP + 32, this.size - from));
      for (let i = 4; i + 3 < bytes.length; i++) {
        if (bytes[i] !== 111 || bytes[i + 1] !== 98 || bytes[i + 2] !== 106) continue; // obj
        let start = i - 1;
        for (const digits of [false, true, false, true]) {
          while (start >= 0 && (digits ? bytes[start] >= 48 && bytes[start] <= 57 : SPACE[bytes[start]] === 1)) start--;
        }
        const found = this.objectAt(from + start + 1);
        if (!found) continue;
        this.places.set(found.id, { at: from + start + 1 }); // the last one written counts
        const dict = found.value instanceof Stream ? found.value.dict : found.value;
        if (!isDict(dict)) continue;
        if (dict.get('/Type') === '/Catalog') this.trailer.set('/Root', new Ref(found.id));
        if (dict.get('/Type') === '/XRef') this.keep(dict);
        if (dict.get('/Type') === '/ObjStm') packs.push(found.id);
      }
    }
    for (const inside of packs) {
      const stream = this.object(inside);
      if (!(stream instanceof Stream)) continue;
      const lexer = new Lexer(this.bytes(stream));
      for (let index = 0, n = this.get(stream.dict.get('/N')) as number; index < n && lexer.at < lexer.bytes.length; index++) {
        const id = lexer.next();
        lexer.next();
        if (typeof id === 'number') this.place(id, { inside, index });
      }
    }
  }
}

/** Rows stored as the difference to the row above (as PNG does), made whole again. */
function unpredicted(data: Uint8Array, settings: Dict): Uint8Array {
  if (Number(settings.get('/Predictor') ?? 1) < 10) return data;
  const step = Math.max(1, (Number(settings.get('/Colors') ?? 1) * Number(settings.get('/BitsPerComponent') ?? 8)) >> 3);
  const width = Number(settings.get('/Columns') ?? 1) * step;
  const rows = Math.floor(data.length / (width + 1));
  const out = new Uint8Array(rows * width);
  for (let row = 0; row < rows; row++) {
    const kind = data[row * (width + 1)];
    for (let i = 0; i < width; i++) {
      const at = row * width + i;
      const left = i >= step ? out[at - step] : 0;
      const up = row ? out[at - width] : 0;
      const corner = row && i >= step ? out[at - width - step] : 0;
      const guess = left + up - corner;
      const [a, b, c] = [Math.abs(guess - left), Math.abs(guess - up), Math.abs(guess - corner)];
      const paeth = a <= b && a <= c ? left : b <= c ? up : corner;
      out[at] = data[row * (width + 1) + 1 + i] + [0, left, up, (left + up) >> 1, paeth][kind];
    }
  }
  return out;
}

function ascii85(data: Uint8Array): Uint8Array {
  const out: number[] = [];
  let group: number[] = [];
  const write = () => {
    const missing = 5 - group.length;
    const n = [...group, 84, 84, 84, 84].slice(0, 5).reduce((sum, d) => sum * 85 + d, 0);
    for (let i = 0; i < 4 - missing; i++) out.push(Math.floor(n / 256 ** (3 - i)) & 255);
    group = [];
  };
  for (const c of data) {
    if (c === 126) break; // ~>
    if (c === 122 && group.length === 0) out.push(0, 0, 0, 0);
    else if (c >= 33 && c <= 117 && group.push(c - 33) === 5) write();
  }
  if (group.length > 1) write();
  return Uint8Array.from(out);
}
