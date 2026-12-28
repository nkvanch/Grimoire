// "Import a pack…" on the pages of character creation: it opens the one import there is, over the page, and what came in is in the list
// when the person is back, with the character being made as it was (backlog of 2026-12-28).
const mockRouter = { push: jest.fn(), back: jest.fn(), replace: jest.fn(), canGoBack: () => true };
let mockParams: Record<string, string> = {};
jest.mock('expo-router', () => ({
  useRouter: () => mockRouter,
  useLocalSearchParams: () => mockParams,
  useFocusEffect: () => {},
}));
jest.mock('../hooks/useLeaveGuard', () => ({ useLeaveGuard: () => () => {} }));

import React from 'react';
import TestRenderer, { act } from 'react-test-renderer';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import RaceScreen from '../../app/creation/race';
import RaceDetailScreen from '../../app/creation/race-detail';
import ClassScreen from '../../app/creation/class';
import SubclassScreen from '../../app/creation/subclass';
import BackgroundScreen from '../../app/creation/background';
import ImportPackageScreen from '../../app/homebrew/import-package';
import { globalContentDB } from '../content/classes/library';
import { acquireClass } from '../engine/leveling';
import { DEFAULT_RULES, makeEmptyEntity } from '../engine/defaults';
import { useBrowseStateStore } from '../store/browseStateStore';
import { useCharacterStore } from '../store/characterStore';
import { useHomebrewStore } from '../store/homebrewStore';

const metrics = { frame: { x: 0, y: 0, width: 400, height: 800 }, insets: { top: 0, left: 0, right: 0, bottom: 0 } };
let r: TestRenderer.ReactTestRenderer;
const open = (Screen: React.ComponentType) =>
  act(() => {
    r = TestRenderer.create(
      <SafeAreaProvider initialMetrics={metrics}>
        <Screen />
      </SafeAreaProvider>,
    );
  });
const press = (label: string) =>
  act(() => {
    r.root
      .findAll(n => typeof n.props.onPress === 'function' && n.findAll(c => c.props.children === label).length > 0)
      .at(-1)!
      .props.onPress();
  });
const shows = (words: string) => r.root.findAll(n => n.props.children === words).length > 0;
// only the rows that fit a screen are drawn: a search leaves the homebrew part of the list in sight
const searched = (page: string) => useBrowseStateStore.getState().setBrowseState(page, { search: 'wave', sort: 'name_asc', filters: {} });

const cleric = () =>
  acquireClass(
    makeEmptyEntity('draft'),
    globalContentDB.classes.find(c => c.id === 'cleric')!,
    DEFAULT_RULES,
  );

afterEach(() => {
  act(() => r.unmount());
  jest.clearAllMocks();
  mockParams = {};
  useHomebrewStore.setState({ races: [], classes: [] });
  useCharacterStore.setState({ draft: null });
});

it.each([
  ['race', RaceScreen, {}],
  ['subrace', RaceDetailScreen, { id: 'elf' }],
  ['class', ClassScreen, {}],
  ['subclass', SubclassScreen, {}],
  ['background', BackgroundScreen, {}],
])('the %s page opens the import over itself', (_, Screen, params) => {
  mockParams = params;
  useCharacterStore.setState({ draft: cleric() });
  ['race_picker', 'class_picker', 'background_picker'].forEach(searched);
  open(Screen);
  press('Import a pack…');
  expect(mockRouter.push).toHaveBeenCalledWith('/homebrew/import-package');
});

it('a race and a class that came in are in the lists, and the character being made is as it was', () => {
  const draft = cleric();
  useCharacterStore.setState({ draft });
  ['race_picker', 'class_picker'].forEach(searched);
  open(RaceScreen);
  expect(shows('Wave Folk')).toBe(false);
  act(() =>
    useHomebrewStore.setState({
      races: [{ id: 'wave_folk', name: 'Wave Folk', features: [] }],
      classes: [{ id: 'wave_caller', name: 'Wave Caller', hitDie: 8, savingThrows: ['wis'], features: [] }],
    } as never),
  );
  expect(shows('Wave Folk')).toBe(true);
  act(() => r.unmount());
  open(ClassScreen);
  expect(shows('Wave Caller')).toBe(true);
  expect(useCharacterStore.getState().draft).toBe(draft);
});

it('Back on the import page returns to the page it was opened from, with nothing brought in', () => {
  const before = useHomebrewStore.getState().races;
  open(ImportPackageScreen);
  press('← Back');
  expect(mockRouter.back).toHaveBeenCalled();
  expect(mockRouter.replace).not.toHaveBeenCalled();
  expect(useHomebrewStore.getState().races).toBe(before);
});
