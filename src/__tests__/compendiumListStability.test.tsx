// Audit 2026-12-08, finding 20: the Compendium built its sort-option lists new on every render, so none of its filter memos ever
// hit and every tap filtered and sorted everything again; and when a search found nothing, the list was swapped for another
// component, which rebuilt the search box and closed the keyboard.
jest.mock('expo-router', () => ({
  useRouter: () => ({ push: jest.fn(), back: jest.fn(), replace: jest.fn() }),
  useLocalSearchParams: () => ({}),
}));
jest.mock('../store/favorites', () => ({
  ...jest.requireActual('../store/favorites'),
  loadFavorites: () => Promise.resolve(new Set<string>()),
  saveFavorites: () => Promise.resolve(),
}));

import React from 'react';
import { InteractionManager } from 'react-native';
import TestRenderer, { act } from 'react-test-renderer';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import CompendiumScreen from '../../app/(tabs)/compendium';
import { FlatList } from '../components/Lists';
import { useCompendiumModeStore } from '../store/compendiumModeStore';
import * as contentQuery from '../content/contentQuery';
import { BUNDLED_PACKS, installBundledPacks } from '../packs/bundledPacks';
import { resetOfficialPackService } from '../packs/officialPackService';
import { clearOfficialPacks } from '../content/officialPacks';

const metrics = { frame: { x: 0, y: 0, width: 400, height: 800 }, insets: { top: 0, left: 0, right: 0, bottom: 0 } };
const tree = () => (
  <SafeAreaProvider initialMetrics={metrics}>
    <CompendiumScreen />
  </SafeAreaProvider>
);

let r: TestRenderer.ReactTestRenderer;
beforeAll(async () => {
  // the Compendium lists what the installed packs hold
  resetOfficialPackService();
  clearOfficialPacks();
  await installBundledPacks(
    BUNDLED_PACKS.map(p => p.id),
    { save: async () => {}, load: async () => [], remove: async () => {} },
  );
});
beforeEach(() => {
  jest.spyOn(InteractionManager, 'runAfterInteractions').mockImplementation(((fn: () => void) => {
    fn();
    return { then: () => undefined, done: () => undefined, cancel: () => undefined };
  }) as never);
  useCompendiumModeStore.getState().setMode('official');
});
afterEach(() => {
  act(() => r.unmount());
  jest.restoreAllMocks();
});

/** The text on screen (the rendered tree has circular props, so it is walked rather than stringified). */
function shown(): string {
  const out: string[] = [];
  const walk = (n: unknown): void => {
    if (typeof n === 'string') out.push(n);
    else if (Array.isArray(n)) n.forEach(walk);
    else if (n && typeof n === 'object') ((n as { children?: unknown[] }).children ?? []).forEach(walk);
  };
  walk(r.toJSON());
  return out.join(' ');
}

async function open() {
  await act(async () => {
    r = TestRenderer.create(tree());
  });
}

it('a render that changes nothing does not filter and sort the content again', async () => {
  await open();
  const sorts = jest.spyOn(contentQuery, 'sortByOption');
  await act(async () => {
    r.update(tree());
  });
  expect(sorts).not.toHaveBeenCalled();
});

it('a search that finds nothing keeps the same list and search box (the keyboard stays open)', async () => {
  await open();
  expect(shown()).not.toContain('No results match your search.');
  expect(r.root.findAllByType(FlatList)).toHaveLength(1);
  const search = r.root.findAll(n => n.props.testID === 'compendium-search' && typeof n.props.onChangeText === 'function')[0];
  await act(async () => {
    search.props.onChangeText('zzqqxx no such thing');
  });
  expect(shown()).toContain('No results match your search.');
  expect(r.root.findAllByType(FlatList)).toHaveLength(1);
  const after = r.root.findAll(n => n.props.testID === 'compendium-search' && typeof n.props.onChangeText === 'function')[0];
  expect(after).toBe(search);
});
