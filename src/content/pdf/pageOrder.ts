// The pieces of text on a page, in the order a person reads them. A file may draw them in any order, the right column before the left one.
import { sectionOf } from '../monsters/statBlock';

export type Piece = { text: string; x: number; endX: number; y: number; size: number };

const FEWEST = 5; // lines a column has: fewer are the columns of a small table, which is read across

/** Where a column begins: as many whole pieces as can be on both sides, and few that lie across. */
function gutter(pieces: Piece[]): number | null {
  let best: number | null = null;
  let most = 0;
  const tried = new Set<number>();
  for (const { x } of pieces) {
    const at = Math.round(x);
    if (tried.has(at)) continue;
    tried.add(at);
    let left = 0;
    let across = 0;
    for (const p of pieces) {
      if (p.endX <= at + 1) left++;
      else if (p.x < at - 1) across++;
    }
    const least = Math.min(left, pieces.length - left - across);
    const score = least - 2 * across;
    if (least >= FEWEST && score > most) {
      most = score;
      best = at;
    }
  }
  return best;
}

/** Rows from top to bottom, each from left to right. */
function rows(pieces: Piece[]): Piece[][] {
  const out: Piece[][] = [];
  for (const p of [...pieces].sort((a, b) => b.y - a.y)) {
    const row = out[out.length - 1];
    if (row && row[0].y - p.y <= Math.min(row[0].size, p.size) * 0.4) row.push(p);
    else out.push([p]);
  }
  return out.map(row => row.sort((a, b) => a.x - b.x));
}

/** The lines of a page: down one column, then down the next; what lies across both (a heading) stands between what is over and under it. */
function linesOf(pieces: Piece[]): string[] {
  const at = gutter(pieces);
  if (at === null) return rows(pieces).map(row => row.map(p => p.text).join(' '));
  const lines: string[] = [];
  let left: Piece[] = [];
  let right: Piece[] = [];
  const columns = () => {
    lines.push(...linesOf(left), ...linesOf(right));
    left = [];
    right = [];
  };
  for (const p of [...pieces].sort((a, b) => b.y - a.y)) {
    if (p.endX <= at + 1) left.push(p);
    else if (p.x >= at - 1) right.push(p);
    else {
      columns();
      lines.push(p.text);
    }
  }
  columns();
  return lines;
}

const OFTEN = 4; // on so many pages, and on every twentieth, a line at the edge is no part of the text

/** "263 System Reference Document" and "264 System ..." are the same line. */
const asPrinted = (text: string): string => text.replace(/^[\s\d]+|[\s\d]+$/g, '');

/** A book as one text, without what stands at the top or the bottom of page after page. */
export function bookText(pages: readonly Piece[][]): string {
  const times = new Map<string, number>();
  const edges = pages.map(pieces => {
    const top = pieces.reduce((y, p) => Math.max(y, p.y), -Infinity);
    const bottom = pieces.reduce((y, p) => Math.min(y, p.y), Infinity);
    const edge = new Set(pieces.filter(p => (top - p.y < p.size / 2 || p.y - bottom < p.size / 2) && !sectionOf(p.text)));
    new Set([...edge].map(p => asPrinted(p.text))).forEach(text => times.set(text, (times.get(text) ?? 0) + 1));
    return edge;
  });
  const enough = Math.max(OFTEN, pages.length / 20);
  return pages
    .flatMap((pieces, i) => linesOf(pieces.filter(p => !edges[i].has(p) || times.get(asPrinted(p.text))! < enough)))
    .map(line => `${line}\n`)
    .join('');
}
