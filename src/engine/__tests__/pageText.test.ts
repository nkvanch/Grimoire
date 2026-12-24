import { textBlocks } from '../pageText';
import type { CampaignPage } from '../types';

const pages: CampaignPage[] = [{ id: 'p1', kind: 'person', name: 'Selka', text: '', updatedAt: 1 }];
const words = (text: string) => textBlocks(text, pages).map(b => b.cells.map(cell => cell.map(s => s.text).join('')).join(' | '));

describe('a page’s text as pieces to draw', () => {
  it('reads headings, lists, rules, quotes and code', () => {
    const blocks = textBlocks('# One\ntext\n\n- a\n  - b\n2. c\n- [x] d\n---\n> e\n```\n**f** Selka\n```', pages);
    expect(blocks.map(b => [b.kind, b.level, b.mark ?? '', b.gap])).toEqual([
      ['heading', 1, '', false],
      ['line', 0, '', false],
      ['item', 0, '•', true],
      ['item', 1, '•', false],
      ['item', 0, '2.', false],
      ['item', 0, '☑', false],
      ['rule', 0, '', false],
      ['quote', 0, '', false],
      ['code', 0, '', false],
    ]);
    expect(blocks[8].cells[0][0].text).toBe('**f** Selka');
  });

  it('links a page’s name, inside bold too, and marks bold and italic', () => {
    expect(textBlocks('**Met Selka** at *noon*', pages)[0].cells[0]).toEqual([
      { text: 'Met ', bold: true },
      { text: 'Selka', bold: true, pageId: 'p1' },
      { text: ' at ' },
      { text: 'noon', italic: true },
    ]);
  });

  it('leaves marks that mean nothing as they were typed', () => {
    expect(words('5 * 3 * 2')).toEqual(['5 * 3 * 2']);
    expect(words('snake_case_name and 2 ** 3')).toEqual(['snake_case_name and 2 ** 3']);
    expect(words('\\*not italic\\*')).toEqual(['*not italic*']);
    expect(words('a * b')).toEqual(['a * b']);
  });

  it('keeps only the words of an address or a picture', () => {
    expect(words('[site](https://x.y) ![map](http://x/y.png) <b>')).toEqual(['site map <b>']);
  });

  it('reads a table, its first row as the heading', () => {
    const rows = textBlocks('| Roll | Who |\n|---|:--:|\n| 1 | Selka |', pages);
    expect(rows.map(r => r.kind)).toEqual(['row', 'row']);
    expect(rows[0].cells.map(cell => cell[0])).toEqual([
      { text: 'Roll', bold: true },
      { text: 'Who', bold: true },
    ]);
    expect(rows[1].cells[1]).toEqual([{ text: 'Selka', pageId: 'p1' }]);
  });
});
