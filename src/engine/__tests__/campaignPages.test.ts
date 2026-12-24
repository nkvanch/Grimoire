import { linkParts, mentionsOf, pagesNamed, renamedPage, searchCampaign } from '../campaignPages';
import type { Campaign, CampaignPage } from '../types';

// The same cases as the desktop app's tests/test_campaign_pages.cpp: a text links the same way on both.
const page = (id: string, kind: CampaignPage['kind'], name: string, also: string[] = [], text = ''): CampaignPage => ({
  id,
  kind,
  name,
  also,
  text,
  updatedAt: 1,
});
/** The text with each link written as <page id:words>. */
const marked = (text: string, pages: CampaignPage[], self?: string) =>
  linkParts(text, pages, self)
    .map(p => (p.pageId ? `<${p.pageId}:${p.text}>` : p.text))
    .join('');
const campaign = (over: Partial<Campaign>): Campaign => ({ id: 'c', name: 'Ember', notes: '', ...over }) as Campaign;

describe('links by name', () => {
  it('a page’s name written in a text is a link by itself, as a whole word and in any capitals', () => {
    const pages = [page('p1', 'person', 'Selka'), page('p2', 'place', 'Harun-Va')];
    expect(marked('Selka waits in Harun-Va.', pages)).toBe('<p1:Selka> waits in <p2:Harun-Va>.');
    expect(marked('selka’s debt', pages)).toBe('<p1:selka>’s debt');
    expect(marked('Selkana and Trivia', pages)).toBe('Selkana and Trivia');
    expect(marked('', pages)).toBe('');
  });

  it('the longest name wins, and another name of a page links to it', () => {
    const pages = [page('p1', 'place', 'House Merrow'), page('p2', 'person', 'Halvard of House Merrow', ['Mr. Quill', 'Halvard'])];
    expect(marked('Halvard of House Merrow left House Merrow', pages)).toBe('<p2:Halvard of House Merrow> left <p1:House Merrow>');
    expect(marked('Mr. Quill, that is Halvard', pages)).toBe('<p2:Mr. Quill>, that is <p2:Halvard>');
  });

  it('a page never links to itself, and a note links only as it is written', () => {
    const pages = [page('p1', 'person', 'Oswin'), page('p2', 'note', 'Goal')];
    expect(marked('Oswin has a goal: the Goal', pages, 'p1')).toBe('Oswin has a goal: the <p2:Goal>');
  });

  it('brackets name a page too, and one that does not exist is only its words', () => {
    const pages = [page('p1', 'person', 'Selka'), page('p2', 'note', 'Goal')];
    expect(marked('[[selka]] and [[Goal|the aim]] and [[Selka#Past]]', pages)).toBe('<p1:selka> and <p2:the aim> and <p1:Selka>');
    expect(marked('[[Nobody]] and ![[map.png]] [[', pages)).toBe('Nobody and map.png [[');
    expect(marked('[[]] [[|x]]', pages)).toBe(' x');
  });

  it('an address and a written link are left as they are', () => {
    const pages = [page('p1', 'person', 'Selka')];
    expect(marked('https://example.com/Selka then Selka', pages)).toBe('https://example.com/Selka then <p1:Selka>');
    expect(marked('[about Selka](https://example.com) and Selka', pages)).toBe('[about Selka](https://example.com) and <p1:Selka>');
  });

  it('letters outside English are part of a word', () => {
    const pages = [page('p1', 'place', '서울'), page('p2', 'person', 'Ana')];
    expect(marked('서울, 서울에서', pages)).toBe('<p1:서울>, 서울에서');
    expect(marked('Anaïs is not Ana', pages)).toBe('Anaïs is not <p2:Ana>');
  });

  it('gives each page a text names once', () => {
    const pages = [page('p1', 'person', 'Selka'), page('p2', 'place', 'Harun-Va')];
    expect(pagesNamed('Harun-Va, Selka, harun-va', pages).map(p => p.id)).toEqual(['p2', 'p1']);
  });
});

describe('a campaign with pages', () => {
  const town = page('town', 'place', 'Harun-Va', ['The Guildhall'], 'A long road leads to where Selka sleeps, behind the market.');
  const c = campaign({
    pages: [town, page('selka', 'person', 'Selka')],
    quests: [{ id: 'q', name: 'Find selka', description: '', status: 'active' }],
    sessionLog: [
      { id: 'l1', summary: 'Nothing happened.', date: 2 },
      { id: 'l2', summary: 'The party met Selka and left.', date: 1 },
    ],
    notes: 'Ask what Selka wants',
  });
  const fights = [{ id: 'f', name: 'Ambush', notes: 'Selka watches' }];

  it('says where a page is mentioned', () => {
    expect(mentionsOf(c, 'selka', fights).map(h => [h.kind, h.id, h.title])).toEqual([
      ['page', 'town', 'Harun-Va'],
      ['quest', 'q', 'Find selka'],
      ['fight', 'f', 'Ambush'],
      ['log', 'l2', 'The party met Selka and left.'],
      ['notes', '', 'DM notes'],
    ]);
    expect(mentionsOf(c, 'nope')).toEqual([]);
  });

  it('is searched by name first and then by what is written', () => {
    const found = searchCampaign(c, 'sel');
    expect(found.slice(0, 3).map(h => h.id)).toEqual(['selka', 'q', 'town']);
    expect(found[2].excerpt).toContain('Selka sleeps');
    expect(searchCampaign(c, 'guildhall')).toHaveLength(1);
    expect(searchCampaign(c, '  ')).toEqual([]);
  });

  it('shows what was found as words, without the marks of Markdown', () => {
    const text = '## Rumors\n\n| Roll | Rumor |\n|---|---|\n| 1 | **Zed** owes [[Selka]] |';
    const [hit] = searchCampaign(campaign({ pages: [{ ...town, text }] }), 'rumors');
    expect(hit.excerpt).toBe('Rumors Roll Rumor 1 Zed owes Selka');
  });

  it('keeps the links written with a page’s old name when it is renamed', () => {
    expect(renamedPage(c, c.pages![1], ' Selma ')).toMatchObject({ name: 'Selma', also: ['Selka'] });
    expect(renamedPage(c, town, 'Dunmar').also).toEqual(['The Guildhall']); // nothing was written with the old name
  });
});
