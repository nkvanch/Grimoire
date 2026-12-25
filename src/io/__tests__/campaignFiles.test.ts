// The export of a campaign as a folder: what is made where the person chose, with a stand-in for Android's folders.
class FakeFolder {
  readonly entries = new Map<string, FakeFolder | string>();
  constructor(readonly name: string) {}
  list() {
    return [...this.entries].map(([name]) => ({ name }));
  }
  createDirectory(name: string) {
    if (this.entries.has(name)) throw new Error(`${name} is there already`);
    const made = new FakeFolder(name);
    this.entries.set(name, made);
    return made;
  }
  createFile(name: string) {
    if (/[/\\]/.test(name) || this.entries.has(name)) throw new Error(`no file ${name}`);
    return { write: (text: string) => void this.entries.set(name, text) };
  }
  tree(): unknown {
    return Object.fromEntries([...this.entries].map(([name, e]) => [name, typeof e === 'string' ? e : e.tree()]));
  }
}
const mockChoose = jest.fn();
jest.mock('expo-file-system', () => ({ Directory: { pickDirectoryAsync: () => mockChoose() } }));
jest.mock('expo-file-system/legacy', () => ({}));
jest.mock('expo-document-picker', () => ({}));

import { exportCampaignFolder } from '../campaignFiles';

it('makes the folder by the name that was typed, with a folder for each folder of pages, and never over one that is there', async () => {
  const downloads = new FakeFolder('Downloads');
  mockChoose.mockResolvedValue(downloads);
  const files = [
    { name: 'Session 5/Plan.md', text: 'plan' },
    { name: 'Session 5/Recap.md', text: 'recap' },
    { name: 'Selka.md', text: 'selka' },
  ];
  const pictures = [{ name: 'a.png', dataUri: 'data:image/png;base64,AAAA' }];
  expect(await exportCampaignFolder('For: Obsidian', files, pictures)).toBe('For- Obsidian');
  expect(await exportCampaignFolder('for: obsidian', files.slice(2), [])).toBe('for- obsidian 2');
  expect(downloads.tree()).toEqual({
    'For- Obsidian': { 'Session 5': { 'Plan.md': 'plan', 'Recap.md': 'recap' }, 'Selka.md': 'selka', pictures: { 'a.png': 'AAAA' } },
    'for- obsidian 2': { 'Selka.md': 'selka' },
  });
  mockChoose.mockRejectedValue(new Error('The picker was cancelled'));
  expect(await exportCampaignFolder('x', files, [])).toBeNull();
});
