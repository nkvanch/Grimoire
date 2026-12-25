import { campaignMarkdownFiles, headingCounts, pagesFromMarkdown } from '../campaignMarkdown';
import type { Campaign, CampaignPage } from '../types';

// The same cases as the desktop app's tests/test_campaign_pages.cpp: a document splits the same way on both.
const campaign = (over: Partial<Campaign>): Campaign => ({ id: 'c', name: 'Ember', notes: '', ...over }) as Campaign;
const page = (id: string, kind: CampaignPage['kind'], name: string, over: Partial<CampaignPage> = {}): CampaignPage => ({
  id,
  kind,
  name,
  text: '',
  updatedAt: 1,
  ...over,
});

const DOC = `Before anything.

# PART 3 — THE FIVE CITY-PORTS

One land.

## Harun-Va — Guildhall

Smoke.

### Streets

Narrow.

---

# PART 8 — KEY NPCS

## Halvard the Third of House Merrow — "Mr. Quill"

Smiles.

## The King

Old.
\`\`\`
# not a heading
\`\`\`
# PART 13 — RUMOR TABLES

## The King

He is dead.
`;

describe('Markdown in', () => {
  it('splits a document into pages at its headings', () => {
    expect(headingCounts(DOC)).toEqual([3, 4, 1, 0, 0, 0]);
    const pages = pagesFromMarkdown(DOC, 2, 'Ember Coast');
    const named = (name: string) => pages.find(p => p.name === name);
    expect(pages).toHaveLength(7);
    expect(pages[0]).toMatchObject({ name: 'Ember Coast', text: 'Before anything.' });
    expect(named('THE FIVE CITY-PORTS')?.text).toBe('One land.\n\n- [[Harun-Va]]'); // the parts of a chapter are listed in it
    // a deeper heading stays in the page; the closing rule goes
    expect(named('Harun-Va')).toMatchObject({ kind: 'place', text: 'Guildhall\n\nSmoke.\n\n### Streets\n\nNarrow.' });
    expect(named('Halvard the Third of House Merrow')).toMatchObject({ kind: 'person', also: ['Mr. Quill', 'Halvard'] });
    // written about twice: one page with both
    expect(named('The King')?.text).toContain('# not a heading');
    expect(named('The King')?.text).toContain('## RUMOR TABLES\n\nHe is dead.');
  });

  it('takes a document as one page when it is not split, whatever it holds', () => {
    expect(pagesFromMarkdown('\uFEFF# One\r\n\r\ntext\r\n', 0, 'My note')).toMatchObject([{ name: 'My note', text: '# One\n\ntext' }]);
    expect(pagesFromMarkdown('', 2, 'Empty')).toEqual([]);
    expect(pagesFromMarkdown('', 0, 'Not written yet')).toHaveLength(1);
    expect(pagesFromMarkdown('#hashtag\n#\n', 2, 'T')).toHaveLength(1); // neither is a heading with words
  });

  it('reads no picture from another folder', () => {
    for (const path of ['../secret.png', 'C:\\x.png', 'http://x/y.png'])
      expect(pagesFromMarkdown(`![a](${path})`, 0, 'T')[0].picture).toBe('');
    expect(pagesFromMarkdown('![[map.png|300]]\ntext', 0, 'T')[0]).toMatchObject({ picture: 'map.png', text: 'text' });
  });
});

describe('Markdown out', () => {
  const c = campaign({
    pages: [
      page('p1', 'person', 'Selka', {
        also: ['The rider'],
        text: 'Lives in harun-va.\n\nSee [[Harun-Va|the city]].',
        forPlayers: 'A quiet rider.',
        picture: 'abc.jpg',
      }),
      page('p2', 'place', 'Harun-Va'),
      page('p3', 'note', 'What: now?'),
    ],
    quests: [{ id: 'q', name: 'Find Selka', description: '', status: 'completed' }],
    sessionLog: [
      // just before and just after midnight here: one of them is another day in Greenwich, wherever this runs
      { id: 'l2', summary: 'Left.', date: new Date(2026, 11, 24, 0, 30).getTime() },
      { id: 'l1', summary: 'Met Selka.', date: new Date(2026, 11, 23, 23, 30).getTime() },
    ],
  });
  const files = campaignMarkdownFiles(c);
  const fileNamed = (name: string) => files.find(f => f.name === name)?.text ?? 'missing';

  it('writes a file for each page, with links as Obsidian has them', () => {
    expect(fileNamed('Selka.md')).toContain('Lives in [[Harun-Va|harun-va]].');
    expect(fileNamed('Selka.md')).toContain('![[abc.jpg]]');
    expect(fileNamed('What- now-.md')).not.toBe('missing');
    expect(fileNamed('Quests.md')).toBe('- [x] Find [[Selka]]\n');
    expect(fileNamed('Session log.md')).toBe('- 2026-12-23: Met [[Selka]].\n- 2026-12-24: Left.\n'); // read from the start
  });

  it('reads back as the same page', () => {
    expect(pagesFromMarkdown(fileNamed('Selka.md'), 0, 'Selka')).toEqual([
      {
        name: 'Selka',
        kind: 'person',
        also: ['The rider'],
        text: 'Lives in [[Harun-Va|harun-va]].\n\nSee [[Harun-Va|the city]].',
        forPlayers: 'A quiet rider.',
        picture: 'abc.jpg',
        folder: '',
      },
    ]);
  });

  it('puts the pages of a folder in a folder, by a name that is safe and only its own, and reads the folder back', () => {
    const inFolder = (id: string, name: string, folder: string) => page(id, 'note', name, { folder });
    const written = campaignMarkdownFiles(
      campaign({
        pages: [
          inFolder('p1', 'Selka', 'Session 5: the port'),
          inFolder('p2', 'selka', '../../evil'),
          inFolder('p3', 'Tide', 'Pictures'),
          inFolder('p4', 'Ebb', 'a/b'),
          inFolder('p5', 'Flow', 'A-B'),
          page('p6', 'note', 'Loose', { text: 'See Tide.' }),
        ],
      }),
    );
    expect(written.map(f => f.name)).toEqual([
      'Session 5- the port/Selka.md',
      '-..-evil/selka 2.md',
      'Pictures 2/Tide.md', // "pictures" is where the pictures go
      'a-b/Ebb.md',
      'A-B 2/Flow.md',
      'Loose.md',
    ]);
    expect(written[5].text).toContain('See [[Tide]].'); // Obsidian finds a file by its name in any folder
    expect(written.slice(0, 4).map(f => pagesFromMarkdown(f.text, 0, 'x')[0].folder)).toEqual([
      'Session 5: the port',
      '../../evil',
      'Pictures',
      'a/b',
    ]);
  });

  it('gives file names that are safe on every system and never the same', () => {
    const names = campaignMarkdownFiles(
      campaign({ pages: ['../../evil', 'CON', 'Quests', 'selka', 'Selka', 'a.'].map((name, i) => page(`p${i}`, 'note', name)) }),
    ).map(f => f.name);
    expect(names).toEqual(['-..-evil.md', '_CON.md', 'Quests.md', 'selka.md', 'Selka 2.md', 'a.md']);
  });
});
