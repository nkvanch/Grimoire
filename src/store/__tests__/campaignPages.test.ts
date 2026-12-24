// The pages of a campaign through the real store: what is saved, which pictures are kept and which are forgotten.
const mockPictures = new Map<string, string>();
jest.mock('../../db/campaignPictureRepo', () => ({
  saveCampaignPicture: jest.fn(async (name: string, data: string) => void (mockPictures.has(name) || mockPictures.set(name, data))),
  loadCampaignPicture: jest.fn(async (name: string) => mockPictures.get(name) ?? null),
  deleteCampaignPicture: jest.fn(async (name: string) => void mockPictures.delete(name)),
}));
jest.mock('../../db/campaignRepo', () => ({
  ...jest.requireActual('../../db/campaignRepo'),
  saveCampaign: jest.fn(() => Promise.resolve()),
  deleteCampaign: jest.fn(() => Promise.resolve()),
}));

import { pagesFromMarkdown } from '../../engine/campaignMarkdown';
import type { Campaign, CampaignPage } from '../../engine/types';
import { saveCampaign } from '../../db/campaignRepo';
import { importPages, removePage, savePage } from '../campaignPages';
import { useCampaignStore } from '../campaignStore';

const JPG = 'data:image/jpeg;base64,AAAA';
const PNG = 'data:image/png;base64,BBBB';
const campaign = (id: string, pages: CampaignPage[] = []) => ({ id, name: id, notes: '', characterIds: [], pages }) as unknown as Campaign;
const pagesOf = (id = 'c1') => useCampaignStore.getState().campaigns.find(c => c.id === id)?.pages ?? [];
const pageNamed = (name: string) => pagesOf().find(p => p.name === name)!;

beforeEach(() => {
  mockPictures.clear();
  useCampaignStore.setState({ campaigns: [campaign('c1')], activeCampaign: null, isDm: true });
});

it('saves a new page and changes it in its place, with what a newer app wrote kept', async () => {
  const id = await savePage('c1', { kind: 'person', name: '  Selka ', text: 'A rider' });
  await savePage('c1', { kind: 'place', name: 'Dunmar', text: '' });
  expect(pagesOf().map(p => p.name)).toEqual(['Selka', 'Dunmar']);
  expect(Math.abs(pagesOf()[0].updatedAt - Date.now() / 1000)).toBeLessThan(60); // seconds, as the desktop keeps it
  useCampaignStore.setState(s => ({ campaigns: s.campaigns.map(c => ({ ...c, pages: c.pages?.map(p => ({ ...p, colour: 'red' })) })) }));
  await savePage('c1', { id, kind: 'person', name: 'Selka', text: 'A quiet rider' });
  expect(pagesOf()[0]).toMatchObject({ id, name: 'Selka', text: 'A quiet rider', colour: 'red' });
  expect(saveCampaign).toHaveBeenLastCalledWith(expect.objectContaining({ id: 'c1', pages: pagesOf() }));
});

it('a renamed page is still reached by its old name where that is written', async () => {
  const id = await savePage('c1', { kind: 'person', name: 'Selka', text: '' });
  await savePage('c1', { kind: 'place', name: 'Dunmar', text: 'Selka sleeps here' });
  await savePage('c1', { id, kind: 'person', name: 'Selma', text: '' });
  expect(pagesOf()[0]).toMatchObject({ name: 'Selma', also: ['Selka'] });
});

it('a page without a name, and one for a campaign that is gone, are refused aloud', async () => {
  await expect(savePage('c1', { kind: 'note', name: '  ', text: 'x' })).rejects.toThrow('needs a name');
  await expect(savePage('gone', { kind: 'note', name: 'A', text: 'x' })).rejects.toThrow('not on this device');
  jest.mocked(saveCampaign).mockRejectedValueOnce(new Error('disk full'));
  await expect(savePage('c1', { kind: 'note', name: 'A', text: 'x' })).rejects.toThrow('disk full');
  expect(pagesOf()).toEqual([]);
});

it('a picture goes when the last page with it does, and not before', async () => {
  const id = await savePage('c1', { kind: 'place', name: 'Dunmar', text: '' }, JPG);
  const first = pageNamed('Dunmar').picture!;
  expect(first).toMatch(/^[\w-]+\.jpg$/);
  await savePage('c1', { kind: 'place', name: 'Old Dunmar', text: '', picture: first }); // the same picture on two pages
  await savePage('c1', { id, kind: 'place', name: 'Dunmar', text: '', picture: first }, PNG);
  const second = pageNamed('Dunmar').picture!;
  expect(second).toMatch(/\.png$/);
  expect([...mockPictures.keys()]).toEqual([first, second]);
  await removePage('c1', pageNamed('Old Dunmar').id);
  expect([...mockPictures.keys()]).toEqual([second]);
  await useCampaignStore.getState().deleteCampaignPermanently('c1');
  expect([...mockPictures.keys()]).toEqual([]);
});

it('a document comes in with its pictures, and a name already here is left as it is', async () => {
  await savePage('c1', { kind: 'person', name: 'selka', text: 'mine' });
  const incoming = [
    ...pagesFromMarkdown('![[map.png]]\nA city', 0, 'Dunmar'),
    ...pagesFromMarkdown('![[face.png]]\ntheirs', 0, 'Selka'),
    ...pagesFromMarkdown('again', 0, 'DUNMAR'),
  ];
  const count = await importPages(
    'c1',
    incoming,
    new Map([
      ['map.png', PNG],
      ['face.png', PNG],
      ['unused.png', PNG],
    ]),
  );
  expect(count).toBe(1);
  expect(pagesOf().map(p => [p.name, p.text])).toEqual([
    ['selka', 'mine'],
    ['Dunmar', 'A city'],
  ]);
  expect([...mockPictures.keys()]).toEqual([pageNamed('Dunmar').picture]); // no picture is kept that no page has
});
