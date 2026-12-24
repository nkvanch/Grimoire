// src/engine/pageText.ts
// A campaign page's Markdown as pieces a screen can draw: headings, lists, tables, bold and italic, and the links to other pages. No picture
// and no address in it is ever loaded or opened, so reading someone's document reaches nothing outside the app.
import { linkParts } from './campaignPages';
import type { CampaignPage } from './types';

export type Span = { text: string; bold?: boolean; italic?: boolean; pageId?: string };
export type TextBlock = {
  kind: 'heading' | 'line' | 'item' | 'quote' | 'rule' | 'row' | 'code';
  /** A heading's level, or how deep a list item lies. */
  level: number;
  /** What stands before a list item: "•", "2.", "☐" or "☑". */
  mark?: string;
  /** One list of spans; a table row has one for each cell. */
  cells: Span[][];
  /** An empty line stood before it. */
  gap: boolean;
};

const LINK_AT = 0xe000; // a letter nobody types stands for a link while the line is read
const WRITTEN_LINK = /^!?\[([^\]\n]*)\]\([^)\n]*\)/;

/** Bold, italic and code marks read; `links` are the pages behind the stand-in letters. */
function spansOf(line: string, links: readonly Span[]): Span[] {
  const spans: Span[] = [];
  let bold = false;
  let italic = false;
  const put = (text: string, pageId?: string) => {
    const last = spans[spans.length - 1];
    if (last && !pageId && !last.pageId && !!last.bold === bold && !!last.italic === italic) last.text += text;
    else spans.push({ text, ...(bold ? { bold } : {}), ...(italic ? { italic } : {}), ...(pageId ? { pageId } : {}) });
  };
  for (let i = 0; i < line.length;) {
    const c = line[i];
    const link = links[line.charCodeAt(i) - LINK_AT];
    if (link) {
      put(link.text, link.pageId);
      i++;
    } else if (c === '\\' && /[^\w\s]/.test(line[i + 1] ?? '')) {
      put(line[i + 1]);
      i += 2;
    } else if (c === '*' || c === '_') {
      const mark = line[i + 1] === c ? c + c : c;
      const on = mark.length === 2 ? bold : italic;
      const after = line[i + mark.length] ?? ' ';
      const closes = on && line[i - 1] !== ' ';
      const opens = !on && after !== ' ' && line.includes(mark, i + mark.length + 1) && (c === '*' || !/\w/.test(line[i - 1] ?? ' '));
      if (!closes && !opens) put(mark);
      else if (mark.length === 2) bold = !bold;
      else italic = !italic;
      i += mark.length;
    } else if (c === '`') {
      i++;
    } else {
      const written = c === '[' || c === '!' ? WRITTEN_LINK.exec(line.slice(i)) : null;
      put(written ? written[1] : c);
      i += written ? written[0].length : 1;
    }
  }
  return spans;
}

const CELL_RULE = /^\s*\|?\s*:?-{2,}:?\s*(\|\s*:?-{2,}:?\s*)*\|?\s*$/;

/** The text cut into blocks, page names in it linked; a page never links to itself. */
export function textBlocks(text: string, pages: readonly CampaignPage[], selfId?: string): TextBlock[] {
  const links: Span[] = [];
  const marked = linkParts(text.replace(/[\uE000-\uF8FF]/g, ''), pages, selfId)
    .map(p =>
      p.pageId && links.length < 6000 ? String.fromCharCode(LINK_AT + links.push({ text: p.text, pageId: p.pageId }) - 1) : p.text,
    )
    .join('');
  const blocks: TextBlock[] = [];
  let gap = false;
  let inCode = false;
  const add = (kind: TextBlock['kind'], level: number, cells: string[], mark?: string) => {
    blocks.push({ kind, level, cells: cells.map(cell => spansOf(cell, links)), gap, ...(mark ? { mark } : {}) });
    gap = false;
  };
  for (const line of marked.split(/\r?\n/)) {
    if (/^\s*(```|~~~)/.test(line)) {
      inCode = !inCode;
      continue;
    }
    if (!line.trim()) {
      gap = blocks.length > 0;
      continue;
    }
    if (inCode) {
      blocks.push({
        kind: 'code',
        level: 0,
        cells: [[{ text: Array.from(line, c => links[c.charCodeAt(0) - LINK_AT]?.text ?? c).join('') }]],
        gap,
      });
      gap = false;
      continue;
    }
    const heading = /^(#{1,6})\s+(.*?)\s*#*\s*$/.exec(line);
    const item = /^(\s*)([-*+]|\d+[.)])\s+(?:\[([ xX])\]\s+)?(.*)$/.exec(line);
    if (heading) add('heading', heading[1].length, [heading[2]]);
    else if (/^\s*([-*_])(\s*\1){2,}\s*$/.test(line)) add('rule', 0, []);
    else if (/^\s*\|/.test(line)) {
      if (CELL_RULE.test(line)) {
        // the line under a table's first row says only that the row is its heading
        const head = blocks[blocks.length - 1];
        if (head?.kind === 'row') head.cells = head.cells.map(cell => cell.map(span => ({ ...span, bold: true })));
      } else
        add(
          'row',
          0,
          line
            .trim()
            .replace(/^\||\|$/g, '')
            .split('|')
            .map(cell => cell.trim()),
        );
    } else if (item) {
      const [, indent, bullet, box, words] = item;
      const mark = box !== undefined ? (box === ' ' ? '☐' : '☑') : /\d/.test(bullet) ? bullet : '•';
      add('item', Math.min(4, Math.floor(indent.replace(/\t/g, '  ').length / 2)), [words], mark);
    } else if (/^\s*>/.test(line)) add('quote', 0, [line.replace(/^\s*>\s?/, '')]);
    else add('line', 0, [line.trim()]);
  }
  return blocks;
}
