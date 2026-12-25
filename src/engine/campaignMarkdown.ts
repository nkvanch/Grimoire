// src/engine/campaignMarkdown.ts
// A campaign's pages from and to Markdown files, as the desktop app has it (its core/ruleset/dnd5e/live/CampaignMarkdown.cpp; the tests of
// both hold the same cases): a long document split at its headings, or a folder of files that Obsidian opens.
import { linkParts } from './campaignPages';
import { dayOf } from './days';
import type { Campaign, CampaignPage } from './types';

const FOR_PLAYERS_HEADING = '## What players may know';
const KINDS: readonly string[] = ['person', 'place', 'thing', 'note'];

/** A page read from a document; `picture` is the name of a picture file beside it, `folder` the one it was in when it was exported. */
export type ImportedPage = Pick<CampaignPage, 'name' | 'kind' | 'text'> & {
  also: string[];
  forPlayers: string;
  picture: string;
  folder: string;
};
const emptyPage = (name: string): ImportedPage => ({ name, kind: 'note', also: [], text: '', forPlayers: '', picture: '', folder: '' });

const linesOf = (document: string): string[] => document.replace(/^\uFEFF/, '').split(/\r?\n/);
const joined = (lines: readonly string[]): string => lines.join('\n').trim();

/** Says of each line in turn whether it is a heading, which it is not inside a block of code. */
function headingReader(): (line: string) => { level: number; words: string } | null {
  let inCode = false;
  return line => {
    if (/^\s*(```|~~~)/.test(line)) inCode = !inCode;
    const found = inCode ? null : /^(#{1,6})[ \t]+(.*)$/.exec(line);
    const words = found?.[2]
      .replace(/[*`[\]]/g, '')
      .replace(/[# ]+$/, '')
      .trim();
    return found && words ? { level: found[1].length, words } : null;
  };
}

/** How many headings the document has of each level: six counts, the first for "#". */
export function headingCounts(document: string): number[] {
  const counts = [0, 0, 0, 0, 0, 0];
  const read = headingReader();
  for (const line of linesOf(document)) {
    const heading = read(line);
    if (heading) counts[heading.level - 1]++;
  }
  return counts;
}

/** "PART 8", "Sessions 4-5", "PC 1": a number of something, not a name. */
const isNumbered = (s: string): boolean => /^(parts?|chapters?|act|sessions?|scene|day|section|pc|npc) [\d\-+. ]*\d[\d\-+. ]*$/i.test(s);

/** "Halvard the Third" is spoken of as Halvard, "Ursin, Lord of the Sea" as Ursin; "The King" and "Desert Warlock" are not names cut short. */
function firstNameOf(name: string): string {
  const found = /^([^\s,]+)(,?) (\S+)/.exec(name);
  if (!found) return '';
  const [, first, comma, next] = found;
  if (!comma && !/^(the|of|son|daughter|de|von|van)$/i.test(next)) return '';
  return first.length < 3 || /^(the|king|queen|lord|lady|prince|princess|house|order|captain|master)$/i.test(first) ? '' : first;
}

/** In "Harun-Va — Guildhall" the name is what stands before the dash, unless that is only a number; a nickname in quotes is another name. */
function headingOf(words: string): { name: string; also: string; rest: string } {
  const dash = [' — ', ' – ', ' - '].find(d => words.includes(d));
  const at = dash ? words.indexOf(dash) : -1;
  const left = words.slice(0, Math.max(at, 0)).trim();
  const right = dash ? words.slice(at + dash.length).trim() : '';
  if (!left || !right) return { name: words, also: '', rest: '' };
  if (isNumbered(left)) return { name: right, also: '', rest: '' };
  const nickname = /^["“](.+)["”]$/.exec(right);
  return nickname ? { name: left, also: nickname[1].trim(), rest: '' } : { name: left, also: '', rest: right };
}

/** What a chapter's pages are, from the chapter's name. */
function kindUnder(chapter: string): CampaignPage['kind'] {
  if (/npc|character|people|villain/i.test(chapter)) return 'person';
  if (/city|cities|town|village|location|places|regions/i.test(chapter)) return 'place';
  if (/items|treasure|loot|artifact/i.test(chapter)) return 'thing';
  return 'note';
}

/** Without a rule (---) that only closed the part. */
function sectionText(lines: readonly string[]): string {
  let end = lines.length;
  while (end > 0 && /^(---)?$/.test(lines[end - 1].trim())) end--;
  return joined(lines.slice(0, end));
}

const unquoted = (value: string): string => value.trim().replace(/^(["'])(.*)\1$/, '$2');

const listOf = (value: string): string[] => value.replace(/[[\]]/g, '').split(',').map(unquoted).filter(Boolean);

/** The properties Obsidian keeps at the top of a file, between two lines of "---": they are taken off, and aliases, kind and folder are read. */
function takeProperties(lines: string[], page: ImportedPage): string[] {
  const end = lines[0]?.trim() === '---' ? lines.findIndex((l, i) => i > 0 && l.trim() === '---') : -1;
  if (end < 0) return lines;
  let key = '';
  for (const raw of lines.slice(1, end)) {
    const line = raw.trim();
    if (line.startsWith('- ') && key === 'aliases') {
      page.also.push(...listOf(line.slice(2)));
      continue;
    }
    const colon = line.indexOf(':');
    if (colon < 0) continue;
    key = line.slice(0, colon).trim().toLowerCase();
    const value = line.slice(colon + 1).trim();
    if (key === 'aliases') page.also = listOf(value);
    if (key === 'kind' && KINDS.includes(value)) page.kind = value as CampaignPage['kind'];
    if (key === 'folder') page.folder = unquoted(value).trim();
  }
  return lines.slice(end + 1);
}

/** A picture as the first thing in the file, ![[map.png]] or ![map](map.png), is the page's own. Only a plain file name. */
function takePicture(lines: string[], page: ImportedPage): string[] {
  const at = lines.findIndex(l => l.trim() !== '');
  const found = /^!(?:\[\[([^\]|]+)(?:\|[^\]]*)?\]\]|\[[^\]]*\]\(([^)]+)\))$/.exec(lines[at]?.trim() ?? '');
  const file = found?.[1] ?? found?.[2] ?? '';
  if (!/^[^/\\:]+\.(png|jpe?g|webp|gif|bmp)$/i.test(file)) return lines;
  page.picture = file;
  return lines.slice(at + 1);
}

/** A page's file whole, as Obsidian keeps one: an empty file too, which there is a note not written yet. */
function onePage(document: string, name: string): ImportedPage {
  const page = emptyPage(name);
  const lines = takePicture(takeProperties(linesOf(document), page), page);
  const shared = lines.findIndex(l => l.trim() === FOR_PLAYERS_HEADING);
  page.text = joined(shared < 0 ? lines : lines.slice(0, shared));
  page.forPlayers = shared < 0 ? '' : joined(lines.slice(shared + 1));
  return page;
}

/**
 * The pages of a document: one for every heading of `maxLevel` or higher ("#" is 1), or the whole of it as one page for 0. What stands before
 * the first heading is a page named `title`. A name with two headings is one page with both texts, and a chapter lists the pages under it.
 */
export function pagesFromMarkdown(document: string, maxLevel: number, title: string): ImportedPage[] {
  if (maxLevel <= 0) return [onePage(document, title)];
  type Section = { level: number; name: string; also: string; rest: string; lines: string[]; parent: number; parts: string[] };
  const sections: Section[] = [{ level: 0, name: title, also: '', rest: '', lines: [], parent: -1, parts: [] }];
  const read = headingReader();
  for (const line of takeProperties(linesOf(document), emptyPage(''))) {
    const heading = read(line);
    if (!heading || heading.level > maxLevel) {
      sections[sections.length - 1].lines.push(line);
      continue;
    }
    let parent = sections.length - 1;
    while (parent > 0 && sections[parent].level >= heading.level) parent = sections[parent].parent;
    const section: Section = { level: heading.level, ...headingOf(heading.words), lines: [], parent, parts: [] };
    if (parent > 0) sections[parent].parts.push(section.name);
    sections.push(section);
  }

  const pages: ImportedPage[] = [];
  const byName = new Map<string, ImportedPage>();
  sections.forEach((s, i) => {
    const text = [s.rest, sectionText(s.lines), s.parts.map(name => `- [[${name}]]`).join('\n')].filter(Boolean).join('\n\n');
    if (i === 0 && !text) return;
    const chapter = s.parent > 0 ? sections[s.parent].name : '';
    const known = byName.get(s.name.toLowerCase());
    if (known) {
      if (text) known.text = [known.text, `## ${chapter || s.name}`, text].filter(Boolean).join('\n\n');
      return;
    }
    const kind = kindUnder(chapter);
    const also = [s.also, kind === 'person' ? firstNameOf(s.name) : ''].filter(Boolean);
    const page: ImportedPage = { ...emptyPage(s.name), kind, also, text };
    byName.set(s.name.toLowerCase(), page);
    pages.push(page);
  });
  return pages;
}

/** A name a file or folder can have on Windows, Linux and a phone, and that an Obsidian link can hold. */
export function safeFileName(name: string): string {
  const out = Array.from(name, c => (c < ' ' || '<>:"/\\|?*#^[]'.includes(c) ? '-' : c))
    .slice(0, 80)
    .join('')
    .replace(/^[ .]+|[ .]+$/g, '');
  if (!out) return 'Page';
  return /^(con|prn|aux|nul|com\d|lpt\d)(\.|$)/i.test(out) ? `_${out}` : out;
}

export type MarkdownFile = { name: string; text: string };

/**
 * A file for each page, and one each for the quests, the log and the campaign's own notes when there are any. A page's name in a text is
 * written as [[Name]], which Obsidian links by, in whatever folder the file is. File names are safe on every system and differ in any
 * capitals; the file of a page in a folder is named "Folder/Name.md".
 */
export function campaignMarkdownFiles(c: Campaign): MarkdownFile[] {
  const pages = c.pages ?? [];
  const names = (taken: Set<string>) => (name: string) => {
    const stem = safeFileName(name);
    let one = stem;
    for (let n = 2; taken.has(one.toLowerCase()); n++) one = `${stem} ${n}`;
    taken.add(one.toLowerCase());
    return one;
  };
  const fileNameFor = names(new Set());
  const directoryFor = names(new Set(['pictures'])); // the pictures' own folder
  const directories = new Map<string, string>();
  for (const { folder } of pages) if (folder && !directories.has(folder)) directories.set(folder, `${directoryFor(folder)}/`);
  const stems = new Map(pages.map(p => [p.id, fileNameFor(p.name)]));
  const linked = (text: string, selfId?: string): string =>
    linkParts(text, pages, selfId)
      .map(part => {
        const stem = part.pageId && stems.get(part.pageId);
        if (!stem) return part.source;
        const shown = part.text.replace(/\|/g, '/');
        return shown === stem ? `[[${stem}]]` : `[[${stem}|${shown}]]`;
      })
      .join('');
  const pageFile = (p: CampaignPage): string =>
    [
      `---\nkind: ${p.kind}\n${p.folder ? `folder: "${p.folder}"\n` : ''}${p.also?.length ? `aliases:\n${p.also.map(name => `  - "${name}"\n`).join('')}` : ''}---`,
      p.picture ? `![[${p.picture}]]` : '',
      linked(p.text, p.id),
      p.forPlayers ? `${FOR_PLAYERS_HEADING}\n\n${linked(p.forPlayers, p.id)}` : '',
    ]
      .filter(Boolean)
      .join('\n\n') + '\n';

  const files = pages.map(p => ({ name: `${directories.get(p.folder ?? '') ?? ''}${stems.get(p.id)}.md`, text: pageFile(p) }));
  const quests = (c.quests ?? []).map(q => {
    const how = q.status === 'failed' ? ' (failed)' : '';
    const notes = q.description.trim() ? `\n  ${linked(q.description)}` : '';
    return `- [${q.status === 'completed' ? 'x' : ' '}] ${linked(q.name)}${how}${notes}`;
  });
  // kept newest first here; a log is read from the start
  const log = [...(c.sessionLog ?? [])].reverse().map(e => `- ${dayOf(e.date)}: ${linked(e.summary)}`);
  const own = [linked(c.description ?? '').trim(), c.notes.trim() ? `## DM notes\n\n${linked(c.notes)}` : ''].filter(Boolean);
  for (const [name, text] of [
    ['Quests', quests.join('\n')],
    ['Session log', log.join('\n')],
    [c.name, own.join('\n\n')],
  ])
    if (text.trim()) files.push({ name: `${fileNameFor(name)}.md`, text: `${text}\n` });
  return files;
}
