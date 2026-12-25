// The Pages screens as they are used: write a page, follow a link, find it, and what the players' screen shows of it.
const mockPush = jest.fn();
const mockReplace = jest.fn();
const mockParams = { current: {} as Record<string, string> };
jest.mock('expo-router', () => ({
  useRouter: () => ({ push: mockPush, replace: mockReplace, navigate: mockPush, back: jest.fn(), canGoBack: () => true }),
  useLocalSearchParams: () => mockParams.current,
  useNavigation: () => ({ dispatch: jest.fn() }),
}));
const mockPrevent = jest.fn();
jest.mock('expo-router/react-navigation', () => ({ usePreventRemove: (on: boolean) => mockPrevent(on) }));
jest.mock('react-native-safe-area-context', () => ({
  ...jest.requireActual('react-native-safe-area-context'),
  useSafeAreaInsets: () => ({ top: 0, right: 0, bottom: 0, left: 0 }),
}));
jest.mock('../db/campaignRepo', () => ({ ...jest.requireActual('../db/campaignRepo'), saveCampaign: jest.fn(() => Promise.resolve()) }));
jest.mock('../db/campaignPictureRepo', () => ({
  loadCampaignPicture: jest.fn(() => Promise.resolve('data:image/png;base64,AAAA')),
  saveCampaignPicture: jest.fn(),
  deleteCampaignPicture: jest.fn(() => Promise.resolve()),
}));
const mockPick = jest.fn();
const mockExport = jest.fn();
jest.mock('../io/campaignFiles', () => ({
  CAN_EXPORT_FOLDER: true,
  pickCampaignFiles: () => mockPick(),
  exportCampaignFolder: (...args: unknown[]) => mockExport(...args),
}));

import TestRenderer, { act } from 'react-test-renderer';
import { Alert as RNAlert } from 'react-native';
import PagesScreen from '../../app/dm/pages';
import PageScreen from '../../app/dm/page/[id]';
import { addPageFolder } from '../store/campaignPages';
import { useCampaignStore } from '../store/campaignStore';
import { useEncounterStore } from '../store/encounterStore';
import type { Campaign } from '../engine/types';

type Tree = TestRenderer.ReactTestRenderer;
const wordsIn = (node: unknown): string =>
  typeof node === 'string' ? node : ((node as { children?: unknown[] } | null)?.children ?? []).map(wordsIn).join('');
const textOf = (r: Tree): string => (Array.isArray(r.toJSON()) ? (r.toJSON() as unknown[]) : [r.toJSON()]).map(wordsIn).join('');
const byId = (r: Tree, id: string) => r.root.findAll(n => n.props.testID === id && (n.props.onPress || n.props.onChangeText))[0];
const press = (r: Tree, id: string) => act(async () => void (await byId(r, id).props.onPress()));
const type = (r: Tree, id: string, text: string) => act(async () => byId(r, id).props.onChangeText(text));
const links = (r: Tree) =>
  r.root
    .findAll(n => n.props.accessibilityRole === 'link' && typeof n.type !== 'string' && n.props.onPress)
    .filter((n, i, all) => all.indexOf(n) === i);

const mounted: Tree[] = [];
async function show(screen: React.ReactElement, params: Record<string, string> = {}): Promise<Tree> {
  mockParams.current = params;
  let r!: Tree;
  await act(async () => {
    r = TestRenderer.create(screen);
    await Promise.resolve();
  });
  mounted.push(r);
  return r;
}

const SELKA = { id: 'p1', kind: 'person', name: 'Selka', text: 'Serves **Harun-Va** in secret', forPlayers: 'A quiet rider', updatedAt: 1 };
const CITY = { id: 'p2', kind: 'place', name: 'Harun-Va', text: '', picture: 'map.png', updatedAt: 1 };
beforeEach(() => {
  jest.clearAllMocks();
  const campaign = {
    id: 'c1',
    name: 'Ember',
    notes: '',
    characterIds: [],
    quests: [{ id: 'q1', name: 'Find Selka', description: '', status: 'active' }],
    pages: [SELKA, CITY],
  } as unknown as Campaign;
  useCampaignStore.setState({ campaigns: [campaign], activeCampaign: campaign, isDm: true });
  useEncounterStore.setState({ encounters: [] });
});
afterEach(() => {
  for (const r of mounted.splice(0)) act(() => r.unmount());
});
jest.setTimeout(20000); // the first render compiles both screens

it('lists the pages by name, and the search finds what is written anywhere in the campaign', async () => {
  const r = await show(<PagesScreen />);
  expect(textOf(r)).toMatch(/Harun-VaPlace.*SelkaPerson/);
  await type(r, 'pages-search', 'secret');
  expect(textOf(r)).toContain('Serves Harun-Va in secret');
  await type(r, 'pages-search', 'selka');
  expect(textOf(r)).toMatch(/SelkaPage.*Find SelkaQuest/);
});

it('a page shows its links and where it is mentioned', async () => {
  const r = await show(<PageScreen />, { id: 'p1' });
  expect(textOf(r)).toContain('Serves Harun-Va in secret');
  expect(textOf(r)).toContain('Mentioned inFind SelkaQuest');
  await act(async () => links(r)[0].props.onPress());
  expect(mockPush).toHaveBeenCalledWith({ pathname: '/dm/page/[id]', params: { id: 'p2' } });
});

it('the players see the name and what they may know, and none of the rest', async () => {
  const r = await show(<PageScreen />, { id: 'p1' });
  await press(r, 'page-show');
  const shown = wordsIn({
    children: r.root
      .findAll(n => n.props.testID === 'shown-to-players' && typeof n.type === 'string')
      .flatMap(n =>
        n.children.map(function plain(c): unknown {
          return typeof c === 'string' ? c : { children: c.children.map(plain) };
        }),
      ),
  });
  expect(shown).toBe('SelkaA quiet riderClose');
});

it('a new page is saved and opened, and leaving one half written is asked about', async () => {
  const r = await show(<PageScreen />, { id: 'new', kind: 'place' });
  expect(mockPrevent).toHaveBeenLastCalledWith(false);
  await type(r, 'page-name', 'Dunmar');
  await type(r, 'page-also', 'the port, , Old Dunmar');
  expect(mockPrevent).toHaveBeenLastCalledWith(true);
  await press(r, 'page-save');
  const made = useCampaignStore.getState().activeCampaign?.pages?.[2];
  expect(made).toMatchObject({ kind: 'place', name: 'Dunmar', also: ['the port', 'Old Dunmar'] });
  expect(mockReplace).toHaveBeenCalledWith({ pathname: '/dm/page/[id]', params: { id: made?.id } });
  // the router may keep this screen and only change its id: then it shows the saved page, not the form it was made with
  mockParams.current = { id: made!.id };
  await act(async () => r.update(<PageScreen />));
  expect(byId(r, 'page-save')).toBeUndefined();
  expect(textOf(r)).toContain('DunmarPlace, also the port, Old Dunmar');
});

it('a document is split at its headings, a page is left out, and one already here stays as it is', async () => {
  mockPick.mockResolvedValue({
    documents: [{ title: 'Notes', text: '# Selka\nnew text\n# Dunmar\na port\n# Bodo\na friend' }],
    pictures: [],
  });
  const r = await show(<PagesScreen />);
  await press(r, 'pages-import');
  expect(textOf(r)).toContain('Here already, left as it is');
  expect(textOf(r)).toContain('Bring in 2 pages');
  const box = (name: string) =>
    r.root.findAll(
      n => n.props.accessibilityRole === 'checkbox' && n.props.onPress && n.findAll(c => c.children[0] === name).length > 0,
    )[0];
  await act(async () => box('Bodo').props.onPress());
  await press(r, 'import-go');
  expect(useCampaignStore.getState().activeCampaign?.pages?.map(p => [p.name, p.text])).toEqual([
    ['Selka', SELKA.text],
    ['Harun-Va', ''],
    ['Dunmar', 'a port'],
  ]);
});

const chip = (r: Tree, label: string) =>
  r.root.findAll(n => typeof n.type !== 'string' && n.props.onPress && n.findAll(c => c.children[0] === label).length > 0).at(-1)!;
const pressChip = (r: Tree, label: string) => act(async () => void (await chip(r, label).props.onPress()));
const pagesNow = () => useCampaignStore.getState().activeCampaign?.pages ?? [];

it('a folder is made on the list, a new page goes into it, and deleting it keeps the page', async () => {
  const alert = jest.spyOn(RNAlert, 'alert').mockImplementation(() => {});
  const r = await show(<PagesScreen />);
  expect(byId(r, 'folder-rename')).toBeUndefined();
  await press(r, 'folder-new');
  await type(r, 'name-input', 'Session 5');
  await press(r, 'name-save');
  expect(textOf(r)).toContain('Nothing in this folder yet.'); // it opens
  await press(r, 'pages-new');
  expect(mockPush).toHaveBeenLastCalledWith({ pathname: '/dm/page/[id]', params: { id: 'new', folder: 'Session 5' } });

  const editor = await show(<PageScreen />, { id: 'new', folder: 'Session 5' });
  await type(editor, 'page-name', 'Plan');
  await press(editor, 'page-save');
  expect(pagesNow()[2]).toMatchObject({ name: 'Plan', folder: 'Session 5' });
  expect(textOf(r)).toContain('Plan');
  expect(textOf(r)).not.toContain('Selka');

  await press(r, 'folder-rename');
  await type(r, 'name-input', 'Session 6');
  await press(r, 'name-save');
  expect(pagesNow()[2].folder).toBe('Session 6');
  expect(textOf(r)).toContain('Plan'); // still the open folder

  await press(r, 'folder-delete');
  expect(alert.mock.calls[0][1]).toContain('The page in it stays');
  await act(async () => alert.mock.calls[0][2]?.[1].onPress?.());
  expect(pagesNow()[2]).toMatchObject({ name: 'Plan', folder: '' });
  expect(textOf(r)).toMatch(/Harun-VaPlace.*PlanPerson.*SelkaPerson/);
  alert.mockRestore();
});

it('a page is moved to another folder, or into a new one, where it is written', async () => {
  await addPageFolder('c1', 'Factions');
  const r = await show(<PageScreen />, { id: 'p1' });
  await press(r, 'page-edit');
  await pressChip(r, 'Factions');
  await press(r, 'page-save');
  expect(pagesNow()[0].folder).toBe('Factions');
  expect(textOf(r)).toContain('Person, in Factions');
  await press(r, 'page-edit');
  await press(r, 'page-new-folder');
  await type(r, 'name-input', 'Session 5');
  await press(r, 'name-save');
  await press(r, 'page-save');
  expect(pagesNow()[0].folder).toBe('Session 5');
  await press(r, 'page-edit');
  await pressChip(r, 'No folder');
  await press(r, 'page-save');
  expect(pagesNow()[0].folder).toBe('');
});

it('the export asks what its new folder is called, with the name of the campaign to begin with', async () => {
  const alert = jest.spyOn(RNAlert, 'alert').mockImplementation(() => {});
  mockExport.mockResolvedValue('For Obsidian');
  const r = await show(<PagesScreen />);
  await press(r, 'pages-export');
  expect(byId(r, 'name-input').props.value).toBe('Ember');
  await type(r, 'name-input', 'For Obsidian');
  await press(r, 'name-save');
  expect(mockExport.mock.calls[0][0]).toBe('For Obsidian');
  expect(alert.mock.calls[0][1]).toContain('in the folder “For Obsidian”');
  alert.mockRestore();
});
