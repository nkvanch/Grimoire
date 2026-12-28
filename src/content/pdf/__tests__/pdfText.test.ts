import { readFileSync } from 'node:fs';
import { deflateRawSync, deflateSync } from 'node:zlib';
import { importMonsters } from '../../monsters/importMonsters';
import { inflate } from '../inflate';
import { bookText, type Piece } from '../pageOrder';
import { openPdf } from '../pdfText';

type Part = string | { dict: string; data: Buffer };

/** A PDF of these objects (1 is the catalog), with a plain table of where they are. */
function pdf(objects: Part[], trailer = ''): Uint8Array {
  const chunks: Buffer[] = [Buffer.from('%PDF-1.4\n')];
  const at: number[] = [];
  const size = () => chunks.reduce((n, c) => n + c.length, 0);
  objects.forEach((o, i) => {
    at.push(size());
    if (typeof o === 'string') chunks.push(Buffer.from(`${i + 1} 0 obj\n${o}\nendobj\n`, 'latin1'));
    else {
      chunks.push(Buffer.from(`${i + 1} 0 obj\n<<${o.dict} /Length ${o.data.length}>>\nstream\n`), o.data);
      chunks.push(Buffer.from('\nendstream\nendobj\n'));
    }
  });
  const table = size();
  const rows = at.map(n => `${String(n).padStart(10, '0')} 00000 n \n`).join('');
  chunks.push(
    Buffer.from(`xref\n0 ${at.length + 1}\n0000000000 65535 f \n${rows}trailer\n<</Size ${at.length + 1} /Root 1 0 R ${trailer}>>\n`),
    Buffer.from(`startxref\n${table}\n%%EOF`),
  );
  return Buffer.concat(chunks);
}

const page = (content: string, font: string, extra: Part[] = []): Uint8Array =>
  pdf([
    '<</Type /Catalog /Pages 2 0 R>>',
    '<</Type /Pages /Kids [3 0 R] /Count 1 /Resources <</Font <</F1 5 0 R>>>>>>',
    '<</Type /Page /Parent 2 0 R /Contents 4 0 R>>',
    { dict: '/Filter /FlateDecode', data: deflateSync(Buffer.from(content, 'latin1')) },
    font,
    ...extra,
  ]);
const open = (bytes: Uint8Array) => openPdf((from, length) => bytes.subarray(from, from + length), bytes.length);
const textOf = (bytes: Uint8Array): string => bookText([open(bytes).page(0)]);
const HELVETICA = '<</Type /Font /Subtype /Type1 /BaseFont /Helvetica /Encoding /WinAnsiEncoding>>';

const ORDER_OF_LENGTHS = [16, 17, 18, 0, 8, 7, 9, 6, 10, 5, 11, 4, 12, 3, 13, 2, 14, 1, 15]; // RFC 1951
const free = () => {}; // nobody counts the work here

describe('inflate', () => {
  test.each([
    ['nothing', Buffer.alloc(0)],
    ['a short text (fixed codes)', Buffer.from('Bog Imp')],
    ['a long text (codes of its own)', Buffer.from('The stalker has advantage on checks that rely on smell. '.repeat(4000))],
    ['noise (stored as it is)', Buffer.from(Array.from({ length: 70000 }, (_, i) => (i * 7919 + (i >> 3) * 31) & 255))],
  ])('%s comes back as it was', (_, data) => {
    expect(Buffer.from(inflate(deflateSync(data), data.length, free)).equals(data)).toBe(true);
    expect(Buffer.from(inflate(deflateSync(data, { level: 0 }), data.length, free)).equals(data)).toBe(true);
  });

  test('no more is unpacked than was asked for', () => {
    const data = Buffer.from('Claw. '.repeat(5000));
    for (const level of [0, 9])
      expect(Buffer.from(inflate(deflateSync(data, { level }), 1001, free)).equals(data.subarray(0, 1001))).toBe(true);
  });

  test('a stream that ends too early gives what it held', () => {
    const data = Buffer.from('Claw. '.repeat(20) + deflateRawSync(Buffer.from('x')).toString('hex'));
    expect(Buffer.from(inflate(deflateSync(data).subarray(0, 12), 1000, free)).toString()).toMatch(/^Cl/);
  });
});

describe('the text of a PDF', () => {
  test('lines as they are printed, with a space where the print leaves one', () => {
    const doc = textOf(
      page('BT /F1 10 Tf 50 700 Td (Mire) Tj 40 0 Td (Stalker) Tj -40 -12 Td [(La) 20 (rge) -300 (monstrosity)] TJ T* ET', HELVETICA),
    );
    expect(doc).toBe('Mire Stalker\nLarge monstrosity\n');
  });

  test('a line drawn twice for a bold look counts once', () => {
    const twice = '1 0 0 1 50 700 Tm (Bog) Tj 30 0 Td (Imp) Tj ';
    expect(textOf(page(`BT /F1 10 Tf ${twice}${twice}ET`, HELVETICA))).toBe('Bog Imp\n');
  });

  test('strings with escapes, in hexadecimal, and the quotes and dashes of Windows', () => {
    const doc = textOf(page('BT /F1 10 Tf 0 0 Td (a\\(b\\)\\\\ \\2265\\224) Tj 0 -20 Td <4869 2E> Tj ET', HELVETICA));
    expect(doc).toBe('a(b)\\ –5”\nHi.\n');
  });

  test('a font with its own letters: the table that says which is which', () => {
    const map =
      '1 begincodespacerange <0000> <FFFF> endcodespacerange 1 beginbfchar <0003> <00660069> endbfchar 1 beginbfrange <0010> <0012> <0041> endbfrange';
    const doc = textOf(
      page(
        'BT /F1 10 Tf 0 0 Td <0010001100120003> Tj ET',
        '<</Type /Font /Subtype /Type0 /ToUnicode 6 0 R /DescendantFonts [<</DW 500>>]>>',
        [{ dict: '', data: Buffer.from(map) }],
      ),
    );
    expect(doc).toBe('ABCfi\n');
  });

  test('a font that names its letters', () => {
    const font = '<</Type /Font /Subtype /Type1 /Encoding <</Differences [1 /H /i /exclam /eacute /uni2019 /f_i]>>>>';
    expect(textOf(page('BT /F1 10 Tf 0 0 Td <010203040506> Tj ET', font))).toBe('Hi!é’fi\n');
  });

  test('a protected file and one that is no PDF say so', () => {
    expect(() => open(pdf(['<</Type /Catalog>>'], '/Encrypt 9 0 R'))).toThrow('protected');
    expect(() => open(Buffer.from('Mire Stalker'))).toThrow('not a PDF');
  });

  // each of these is small and asked for minutes of work or gigabytes of memory
  const word = 'BT /F1 10 Tf <0041> Tj ET';
  const wide = (font: string, table = '') => page(word, `<</Subtype /Type0 ${font}>>`, [{ dict: '', data: Buffer.from(table) }]);
  const form = (i: number) => ({ dict: '/Subtype /Form', data: Buffer.from(`/X${i + 1} Do `.repeat(20)) });
  test.each<[string, () => Uint8Array]>([
    ['a page that unpacks to 300 MB', () => page(' '.repeat(3e8), HELVETICA)],
    ['widths for the same letters again and again', () => wide(`/DescendantFonts [<</W [${'0 65535 5 '.repeat(20000)}]>>]`)],
    ['letters for the same codes again and again', () => wide('/ToUnicode 6 0 R', `${'<0000> <FFFF> <0041> '.repeat(5000)} endbfrange`)],
    [
      'drawings that draw each other',
      () => {
        const names = Array.from({ length: 9 }, (_, i) => `/X${i} ${i + 6} 0 R`).join(' ');
        const forms = Array.from({ length: 9 }, (_, i) => form(i));
        return pdf([
          '<</Type /Catalog /Pages 2 0 R>>',
          `<</Kids [3 0 R] /Resources <</XObject <<${names}>>>>>>`,
          '<</Type /Page /Contents 4 0 R>>',
          { dict: '', data: Buffer.from('/X0 Do '.repeat(20)) },
          HELVETICA,
          ...forms,
        ]);
      },
    ],
  ])('%s: the file is refused', (_, make) => {
    const doc = open(make());
    expect(() => doc.page(0)).toThrow('far more work');
  });

  test('a drawing shorter than nothing gives no work back', () => {
    const doc = Buffer.from(
      '%PDF-1.4\n1 0 obj\n<</Type /Catalog /Pages 2 0 R>>\nendobj\n2 0 obj\n<</Kids [3 0 R]>>\nendobj\n' +
        '3 0 obj\n<</Contents 4 0 R /Resources <</XObject <</X 4 0 R /Y 5 0 R>>>>>>\nendobj\n' +
        `4 0 obj\n<</Subtype /Form /Length 260>>\nstream\n${'/Y Do /X Do '.repeat(20).padEnd(260)}\nendstream\nendobj\n` +
        '5 0 obj\n<</Subtype /Form /Length -9999999>>\nstream\n\nendstream\nendobj\n',
    );
    const pages = open(doc);
    expect(() => pages.page(0)).toThrow('far more work');
  });

  test('packed blocks that hold nothing cost work too', () => {
    // a block of the kind that brings its codes: 15 bits long, only the end of the block has one, and that comes at once
    const small = ORDER_OF_LENGTHS.map(symbol => (symbol === 18 || symbol === 15 ? '100' : '000')).join('');
    const zeros = (n: number) => '1' + [...(n - 11).toString(2).padStart(7, '0')].reverse().join('');
    const block = `001${'00000'}${'00000'}${'1111'}${small}${zeros(138)}${zeros(118)}00${'0'.repeat(15)}`;
    const bits = block.repeat(8 * 5000);
    const bytes = Buffer.from(bits.match(/.{8}/g)!.map(b => parseInt([...b].reverse().join(''), 2)));
    const doc = pdf([
      '<</Type /Catalog /Pages 2 0 R>>',
      '<</Kids [3 0 R]>>',
      '<</Type /Page /Contents 4 0 R>>',
      { dict: '/Filter /FlateDecode', data: Buffer.concat([Buffer.from([0x78, 0x9c]), bytes]) },
    ]);
    expect(() => open(doc).page(0)).toThrow('far more work');
  });

  test.each<[string, Uint8Array]>([
    ['widths up to a letter that cannot be', wide('/DescendantFonts [<</W [0 99999999999 500]>>]')],
    ['letters past the last one', wide('/ToUnicode 6 0 R', '<20000000000000> <20000000000001> <0041> endbfrange')],
    ['a range without numbers', wide('/ToUnicode 6 0 R /DescendantFonts [<</W [/a /b 500]>>]', '/a /b <0041> endbfrange')],
  ])('%s are passed over', (_, bytes) => {
    expect(textOf(bytes)).toBe('');
  });

  test('tables that count further than the file goes come to an end', () => {
    const table = (text: string) => Buffer.from(`%PDF-1.4\n${text}\nstartxref\n9\n%%EOF`);
    const stream = (dict: string) => table(`1 0 obj\n<<${dict} /Length 4>>\nstream\n1 0 \nendstream\nendobj`);
    expect(open(table('xref\n0 99999999999\ntrailer\n<</Root 1 0 R>>')).pages).toBe(0);
    expect(open(stream('/Type /XRef /W [0 0 0] /Index [0 99999999999]')).pages).toBe(0);
    expect(open(stream('/Type /ObjStm /N 99999999999 /First 4')).pages).toBe(0);
  });

  test('the SRD 5.2.1: its pages, and the monsters of some of them', () => {
    const doc = open(readFileSync('third_party/wotc/srd/5.2.1/SRD_CC_v5.2.1.pdf'));
    expect(doc.pages).toBe(364);
    const text = bookText(Array.from({ length: 6 }, (_, i) => doc.page(258 + i)));
    const found = importMonsters(text, []);
    expect(found.map(f => f.monster.name)).toEqual(expect.arrayContaining(['Animated Armor', 'Ankheg']));
    expect(found.filter(f => f.doubts.length)).toEqual([]);
  });
});

describe('the order of a page', () => {
  const column = (word: string, x: number, from: number, n: number): Piece[] =>
    Array.from({ length: n }, (_, i) => ({ text: `${word}${i + 1}`, x, endX: x + 80, y: from - i * 12, size: 10 }));

  const lines = (pieces: Piece[]) => bookText([pieces]).trim().split('\n');

  test('the left column first, even where the file draws the right one first; a heading across both between them', () => {
    const heading = { text: 'Heading', x: 50, endX: 250, y: 630, size: 14 };
    expect(
      lines([...column('d', 150, 610, 5), ...column('b', 150, 700, 5), heading, ...column('a', 50, 700, 5), ...column('c', 50, 610, 5)]),
    ).toEqual([
      'a1',
      'a2',
      'a3',
      'a4',
      'a5',
      'b1',
      'b2',
      'b3',
      'b4',
      'b5',
      'Heading',
      'c1',
      'c2',
      'c3',
      'c4',
      'c5',
      'd1',
      'd2',
      'd3',
      'd4',
      'd5',
    ]);
  });

  test('the columns of a small table are read across', () => {
    expect(lines([...column('STR', 50, 700, 2), ...column('DEX', 150, 700, 2)])).toEqual(['STR1 DEX1', 'STR2 DEX2']);
  });

  test('what stands at the edge of page after page is left out; a heading of a stat block there stays', () => {
    const at = (text: string, y: number, x = 50): Piece => ({ text, x, endX: x + 80, y, size: 10 });
    const pages = Array.from({ length: 8 }, (_, i) => [
      at('Actions', 700),
      at('Bestiary', 700, 300),
      at(`Bite ${i}`, 600),
      at(`${100 + i} A Book of Beasts`, 50),
    ]);
    expect(bookText(pages)).toBe(Array.from({ length: 8 }, (_, i) => `Actions\nBite ${i}\n`).join(''));
    expect(bookText(pages.slice(0, 2))).toContain('Actions Bestiary\nBite 0\n100 A Book of Beasts\n');
  });
});
