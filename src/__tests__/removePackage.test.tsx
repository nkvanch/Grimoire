// Compendium, Packages: removing a pack. It says in plain words what goes and what stays, and takes its records out in one go: one by
// one, each making the page again, a pack of 1,802 records took a quarter of an hour (measured 2026-12-27).
const mockInstalled: { current: unknown[] } = { current: [] };
const mockDeletePack = jest.fn((_id: string) => Promise.resolve());
const mockDeleteRecords = jest.fn((_refs: unknown[]) => Promise.resolve());
jest.mock('../db/packRegistryRepo', () => ({
  loadInstalledPacks: () => Promise.resolve(mockInstalled.current),
  deleteInstalledPack: (id: string) => mockDeletePack(id),
}));
jest.mock('../db/contentCacheRepo', () => ({ deleteHomebrewContent: (refs: unknown[]) => mockDeleteRecords(refs) }));
jest.mock('../utils/alert', () => ({ Alert: { alert: jest.fn() } }));
jest.mock('expo-router', () => ({
  useRouter: () => ({ push: jest.fn() }),
  useFocusEffect: (run: () => void) => jest.requireActual('react').useEffect(run, [run]),
}));
jest.mock('../components/compendium/OfficialPacksSection', () => ({ OfficialPacksSection: () => null }));
jest.mock('../components/ContentPacksPrompt', () => ({ ContentPacksPrompt: () => null }));

import React from 'react';
import TestRenderer, { act } from 'react-test-renderer';
import { InstalledPackagesView } from '../components/compendium/InstalledPackagesView';
import { useCompendiumModeStore } from '../store/compendiumModeStore';
import { useHomebrewStore } from '../store/homebrewStore';
import { Alert } from '../utils/alert';

const monster = (id: string) => ({ id, name: id }) as never;
const refs = (...ids: string[]) => ids.map(id => ({ type: 'monster', id }));
const pack = (id: string, ...ids: string[]) => ({ id, name: id, importedAt: 1, itemRefs: refs(...ids) });

async function askToRemove(id: string) {
  useCompendiumModeStore.getState().openPack(id);
  let r!: TestRenderer.ReactTestRenderer;
  await act(async () => {
    r = TestRenderer.create(<InstalledPackagesView />);
  });
  await act(async () => {
    r.root.findAll(n => n.props.accessibilityLabel === 'Remove pack' && typeof n.props.onPress === 'function')[0].props.onPress();
  });
  const [, question, buttons] = (Alert.alert as jest.Mock).mock.lastCall as [string, string, { text: string; onPress?: () => void }[]];
  return { question, remove: () => act(async () => buttons.find(b => b.text === 'Remove')!.onPress!()) };
}

beforeEach(() => {
  mockDeletePack.mockClear();
  mockDeleteRecords.mockClear();
  useHomebrewStore.setState({ monsters: ['goblin', 'wolf', 'owl'].map(monster) } as never);
});

it('takes its own records out in one go and leaves what another pack lists', async () => {
  mockInstalled.current = [pack('Forest', 'goblin', 'wolf', 'owl'), pack('Birds', 'owl')];
  const { question, remove } = await askToRemove('Forest');
  expect(question).toBe(
    'Remove "Forest" and all 2 items it installed? 1 more is also in another installed pack and will stay. This can\'t be undone.',
  );
  await remove();
  expect(mockDeleteRecords.mock.calls).toEqual([[refs('goblin', 'wolf')]]);
  expect(useHomebrewStore.getState().monsters.map(m => m.id)).toEqual(['owl']);
  expect(mockDeletePack).toHaveBeenCalledWith('Forest');
});

it('says that everything stays when another pack has all of it, instead of "all 0 items"', async () => {
  mockInstalled.current = [pack('Birds', 'owl', 'goblin'), pack('Forest', 'goblin', 'wolf', 'owl')];
  const { question, remove } = await askToRemove('Birds');
  expect(question).toBe('Remove "Birds"? All 2 of its items are also in another installed pack and will stay. This can\'t be undone.');
  await remove();
  expect(useHomebrewStore.getState().monsters).toHaveLength(3);
  expect(mockDeletePack).toHaveBeenCalledWith('Birds');
});
