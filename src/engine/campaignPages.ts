// src/engine/campaignPages.ts
// The pages of a campaign and the links between them, as the desktop app has them (its core/ruleset/dnd5e/live/CampaignPages.cpp; the
// tests of both hold the same cases): a page's name written anywhere is a link to it, and a page says where it is mentioned.
import type { Campaign, CampaignPage } from './types';

type PageName = { low: string; written: string; page: CampaignPage; anyCapitals: boolean };
type PageNames = Map<string, PageName[]>;

/** A piece of a text: plain, or a link to a page. `source` is what was typed: "[[Selka|the rider]]" where `text` is "the rider". */
export type TextPart = { text: string; pageId?: string; source: string };

/** Only A to Z, so that a position in the lowered text is the same position in the text itself. */
const lowered = (s: string): string => s.replace(/[A-Z]/g, c => c.toLowerCase());

/** Part of a word: a letter or digit of any language. Dashes and quotes are not, so "Selka’s" still names Selka. */
function wordAt(s: string, i: number): boolean {
  if (i < 0 || i >= s.length) return false;
  const c = s.charCodeAt(i);
  if (c < 0x80) return /\w/.test(s[i]);
  return c >= 0xc0 && !(c >= 0x2000 && c < 0x2080);
}

/** Every name and other name, by its first letter, the longest first. */
function namesOf(pages: readonly CampaignPage[]): PageNames {
  const names: PageNames = new Map();
  for (const page of pages) {
    for (const name of [page.name, ...(page.also ?? [])]) {
      const written = name.trim();
      if (!written) continue;
      const low = lowered(written);
      // a note's name ("Goal") is often an ordinary word, so a note links only as it is written
      names.set(low[0], [...(names.get(low[0]) ?? []), { low, written, page, anyCapitals: page.kind !== 'note' }]);
    }
  }
  for (const list of names.values()) list.sort((a, b) => b.low.length - a.low.length);
  return names;
}

function nameAt(text: string, low: string, i: number, names: PageNames): PageName | undefined {
  return names.get(low[i])?.find(n => {
    if (!low.startsWith(n.low, i)) return false;
    if (!n.anyCapitals && !text.startsWith(n.written, i)) return false;
    const end = i + n.low.length;
    return !(wordAt(text, i) && wordAt(text, i - 1)) && !(wordAt(text, end - 1) && wordAt(text, end));
  });
}

/** How much of the text from `i` is an address or a written link, [words](address), to be left as it is. */
function addressAt(s: string, i: number): number {
  const rest = /^(?:https?:\/\/[^\s)>"]+|\[[^\]\n]*\]\([^)\n]*\))/;
  return s[i] === 'h' || s[i] === '[' ? (rest.exec(s.slice(i, i + 2000))?.[0].length ?? 0) : 0;
}

const BRACKETS = /^(!?)\[\[([^\]\n|#]*)(?:#[^\]\n|]*)?(?:\|([^\]\n]*))?\]\]/;

/**
 * The text cut where a page is named. Whole words only, the longest name first, and a page never links to itself (`selfId`). [[Name]] and
 * [[Name|words]] always link when the page exists; addresses and written links are left alone.
 */
export function linkParts(text: string, pages: readonly CampaignPage[], selfId?: string): TextPart[] {
  const names = namesOf(pages);
  const low = lowered(text);
  const parts: TextPart[] = [];
  const add = (page: CampaignPage | undefined, shown: string, source: string) => {
    const last = parts[parts.length - 1];
    if (page && page.id !== selfId) parts.push({ text: shown, pageId: page.id, source });
    else if (last && !last.pageId) {
      last.text += shown;
      last.source += source;
    } else parts.push({ text: shown, source });
  };
  for (let i = 0; i < text.length;) {
    const brackets = text.startsWith('[[', i) || text.startsWith('![[', i) ? BRACKETS.exec(text.slice(i, i + 2000)) : null;
    if (brackets) {
      const [source, embed, target, words] = brackets;
      const wanted = lowered(target.trim());
      const page = embed ? undefined : names.get(wanted[0])?.find(n => n.low === wanted)?.page;
      add(page, words ?? target, source);
      i += source.length;
      continue;
    }
    const address = addressAt(text, i);
    const name = address > 0 ? undefined : nameAt(text, low, i, names);
    const taken = text.slice(i, i + (name ? name.low.length : address || 1));
    add(name?.page, taken, taken);
    i += taken.length;
  }
  return parts;
}

/** The pages a text names, each once, in the order they are named. */
export function pagesNamed(text: string, pages: readonly CampaignPage[]): CampaignPage[] {
  const ids = new Set(linkParts(text, pages).flatMap(p => (p.pageId ? [p.pageId] : [])));
  return [...ids].flatMap(id => pages.find(p => p.id === id) ?? []);
}

/** A prepared fight as far as a page or a search needs it. */
export type NamedFight = { id: string; name: string; notes: string };

/** Something in a campaign that a page is mentioned in, or that a search found. */
export type CampaignHit = {
  kind: 'page' | 'quest' | 'log' | 'fight' | 'about' | 'notes';
  id: string; // empty for "about" and "notes"
  title: string;
  excerpt?: string; // the words around what was found
};

/** Markdown as words on one line, its marks taken out. */
const wordsOf = (text: string): string =>
  text
    .replace(/\*+|`+|\[\[|\]\]|-{3,}|^#+ /gm, '')
    .replace(/[|\s]+/g, ' ')
    .trim();

/** About 90 characters around `at`, on one line. */
function excerptOf(text: string, at = 0, size = 90): string {
  let from = Math.max(0, at - Math.floor(size / 3));
  if (from > 0) {
    const space = text.indexOf(' ', from);
    from = space >= 0 && space < at ? space + 1 : at;
  }
  const to = Math.min(text.length, from + size);
  return (from > 0 ? '…' : '') + wordsOf(text.slice(from, to)) + (to < text.length ? '…' : '');
}

/** Everything written in the campaign: what it is, and the texts under it. `titled`: the title is a name, not the text cut short. */
type Written = { hit: CampaignHit; texts: readonly string[]; titled: boolean };
function writtenIn(c: Campaign, fights: readonly NamedFight[]): Written[] {
  return [
    ...(c.pages ?? []).map(
      p => ({ hit: { kind: 'page', id: p.id, title: p.name }, texts: [p.text, p.forPlayers ?? ''], titled: true }) as const,
    ),
    ...(c.quests ?? []).map(q => ({ hit: { kind: 'quest', id: q.id, title: q.name }, texts: [q.description], titled: true }) as const),
    ...fights.map(f => ({ hit: { kind: 'fight', id: f.id, title: f.name }, texts: [f.notes], titled: true }) as const),
    ...(c.sessionLog ?? []).map(
      e => ({ hit: { kind: 'log', id: e.id, title: excerptOf(e.summary) }, texts: [e.summary], titled: false }) as const,
    ),
    { hit: { kind: 'about', id: '', title: 'About this campaign' }, texts: [c.description ?? ''], titled: false },
    { hit: { kind: 'notes', id: '', title: 'DM notes' }, texts: [c.notes], titled: false },
  ];
}

/** Where in the campaign a page is named, other than on itself. */
export function mentionsOf(c: Campaign, pageId: string, fights: readonly NamedFight[] = []): CampaignHit[] {
  const pages = c.pages ?? [];
  const own = pages.filter(p => p.id === pageId).flatMap(p => [p.name, ...(p.also ?? [])].map(name => lowered(name.trim())));
  // most texts do not hold the name at all, and looking for every page's name in all of them takes long on a phone
  const names = (text: string) =>
    own.some(name => name && lowered(text).includes(name)) && linkParts(text, pages).some(p => p.pageId === pageId);
  return writtenIn(c, fights)
    .filter(w => !(w.hit.kind === 'page' && w.hit.id === pageId))
    .filter(w => w.texts.some(names) || (w.titled && w.hit.kind !== 'page' && names(w.hit.title)))
    .map(w => w.hit);
}

/** What the campaign holds with these words in it: what is named so first, then what says so. */
export function searchCampaign(c: Campaign, query: string, fights: readonly NamedFight[] = []): CampaignHit[] {
  const needle = query.trim().toLowerCase();
  if (!needle) return [];
  const named: CampaignHit[] = [];
  const said: CampaignHit[] = [];
  for (const w of writtenIn(c, fights)) {
    const others = w.hit.kind === 'page' ? (c.pages?.find(p => p.id === w.hit.id)?.also ?? []) : [];
    if (w.titled && [w.hit.title, ...others].some(name => name.toLowerCase().includes(needle))) {
      named.push(w.hit);
      continue;
    }
    const text = w.texts.find(t => t.toLowerCase().includes(needle));
    if (text !== undefined) said.push({ ...w.hit, excerpt: excerptOf(text, text.toLowerCase().indexOf(needle)) });
  }
  return [...named, ...said];
}

/** The page under a new name; the old one becomes another name of it while something still links by it. */
export function renamedPage(c: Campaign, page: CampaignPage, name: string): CampaignPage {
  const old = page.name;
  const next = { ...page, name: name.trim() };
  if (next.name === old || (next.also ?? []).includes(old) || mentionsOf(c, page.id).length === 0) return next;
  return { ...next, also: [...(next.also ?? []), old] };
}

/** The folders of the campaign's pages by name, "Session 2" before "Session 10": those the DM made and those a page names. */
export const foldersOf = (c: Pick<Campaign, 'pages' | 'pageFolders'>): string[] =>
  [...new Set([...(c.pageFolders ?? []), ...(c.pages ?? []).flatMap(p => (p.folder ? [p.folder] : []))])].sort((a, b) =>
    a.localeCompare(b, undefined, { numeric: true }),
  );

/** The name as a folder that is there has it, in any capitals; otherwise as it was typed. */
export function folderNamed(folders: readonly string[], name: string): string {
  const typed = name.trim();
  return folders.find(f => f.toLowerCase() === typed.toLowerCase()) ?? typed;
}
