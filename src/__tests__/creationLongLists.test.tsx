// The race, class and background pages draw the rows on screen, not every record: with the 2,112 races of a big pack the race page
// took 6.6 seconds to open (measured 2026-12-26), because the homebrew rows were all drawn at once under the official list.
jest.mock('expo-router', () => ({
  useRouter: () => ({ push: mockPush, back: jest.fn(), replace: jest.fn() }),
  useLocalSearchParams: () => mockParams,
  useFocusEffect: () => {},
}));
jest.mock('../hooks/useLeaveGuard', () => ({ useLeaveGuard: () => () => {} }));
const mockPush = jest.fn();
let mockParams: Record<string, string> = {};

import React from 'react';
import TestRenderer, { act } from 'react-test-renderer';
import { TextInput } from 'react-native';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import RaceScreen from '../../app/creation/race';
import ClassScreen from '../../app/creation/class';
import BackgroundScreen from '../../app/creation/background';
import SpellListBuilder from '../../app/homebrew/spell-list-builder';
import { LevelUpSection } from '../components/sheet/LevelUpSection';
import { DEFAULT_RULES, makeEmptyEntity } from '../engine/defaults';
import { useHomebrewStore } from '../store/homebrewStore';
import { useBrowseStateStore } from '../store/browseStateStore';

const metrics = { frame: { x: 0, y: 0, width: 400, height: 800 }, insets: { top: 0, left: 0, right: 0, bottom: 0 } };
const many = (name: string) =>
  Array.from({ length: 500 }, (_, i) => ({
    id: `${name}_${i}`,
    name: `${name} ${i}`,
    hitDie: 8,
    description: `About ${name} ${i}.`,
    features: [{ id: 'f', name: 'Thick Hide' }],
  }));

let r: TestRenderer.ReactTestRenderer;
const text = () => {
  const walk = (n: unknown): string =>
    typeof n === 'string'
      ? n
      : Array.isArray(n)
        ? n.map(walk).join('')
        : n && typeof n === 'object'
          ? walk((n as { children?: unknown[] }).children ?? [])
          : '';
  return walk(r.toJSON());
};
const press = (words: string) =>
  act(() => {
    r.root
      .findAll(n => typeof n.props.onPress === 'function' && n.findAll(c => c.props.children === words).length > 0)
      .at(-1)!
      .props.onPress({ stopPropagation: () => {} });
  });

afterEach(() => {
  act(() => r.unmount());
  mockParams = {};
  useHomebrewStore.setState({ races: [], classes: [], backgrounds: [], spellLists: [] });
});

describe.each([
  {
    page: 'race',
    Screen: RaceScreen,
    store: 'races',
    key: 'race_picker',
    none: 'No homebrew races yet.',
    opens: '/creation/race-detail?id=',
    more: 'Features: Thick Hide',
  },
  {
    page: 'class',
    Screen: ClassScreen,
    store: 'classes',
    key: 'class_picker',
    none: 'No homebrew classes yet.',
    opens: '/creation/class-detail?id=',
    more: 'About Stone 499.',
  },
  {
    page: 'background',
    Screen: BackgroundScreen,
    store: 'backgrounds',
    key: 'background_picker',
    none: 'No homebrew backgrounds yet.',
    opens: '/creation/background?detail=',
    more: null,
  },
])('the $page page', ({ Screen, store, key, none, opens, more }) => {
  async function show(records: unknown[], source: 'all' | 'homebrew') {
    useHomebrewStore.setState({ [store]: records } as never);
    useBrowseStateStore.getState().setBrowseState(key, { search: '', sort: 'name_asc', filters: { officialFilter: source } });
    await act(async () => {
      r = TestRenderer.create(
        <SafeAreaProvider initialMetrics={metrics}>
          <Screen />
        </SafeAreaProvider>,
      );
    });
  }

  it('draws the rows on screen, not all 500, and finds the last by its name', async () => {
    await show(many('Stone'), 'homebrew');
    expect(text()).toContain('Stone 0');
    expect((text().match(/Stone \d+/g) ?? []).length).toBeLessThan(60);
    act(() => void r.root.findByType(TextInput).props.onChangeText('stone 499'));
    expect(text()).toContain('Stone 499Homebrew');
    if (more) {
      press('▼');
      expect(text()).toContain(more);
    }
    press('Stone 499');
    expect(mockPush).toHaveBeenLastCalledWith(`${opens}Stone_499`);
  });

  it('keeps "+ Create new" when there are none', async () => {
    await show([], 'all');
    act(() => void r.root.findByType(TextInput).props.onChangeText('zzz'));
    // the background page says so for both lists at once
    expect(text()).toContain(key === 'background_picker' ? 'No backgrounds match your search.' : none);
    if (key !== 'background_picker') expect(text()).toContain('+ Create new');
  });
});

describe('other lists of every class', () => {
  it('the spell list builder shows the first classes, the one the list is for, and the rest when asked', async () => {
    mockParams = { editId: 'storm' };
    useHomebrewStore.setState({
      classes: many('Stone'),
      spellLists: [{ id: 'storm', name: 'Storm', spellIds: [], classId: 'Stone_400' }],
    } as never);
    await act(async () => {
      r = TestRenderer.create(
        <SafeAreaProvider initialMetrics={metrics}>
          <SpellListBuilder />
        </SafeAreaProvider>,
      );
    });
    expect(text()).toContain('Stone 400');
    expect(text()).not.toContain('Stone 499');
    press(text().match(/Show all \d+/)![0]);
    expect(text()).toContain('Stone 499');
  });

  it('Level Up draws the rows of "Add a Class" that are on screen', async () => {
    useHomebrewStore.setState({ classes: many('Stone') } as never);
    const empty = makeEmptyEntity('hero');
    const hero = {
      ...empty,
      identity: { ...empty.identity, classId: 'Stone_0', level: 1, classes: [{ classId: 'Stone_0', level: 1, subclassId: null }] },
    } as never;
    await act(async () => {
      r = TestRenderer.create(
        <SafeAreaProvider initialMetrics={metrics}>
          <LevelUpSection
            entity={hero}
            rules={{ ...DEFAULT_RULES, allowMulticlass: true }}
            onEntityUpdate={() => {}}
            onLeveled={() => {}}
          />
        </SafeAreaProvider>,
      );
    });
    press('+ Add a Class');
    expect(text()).not.toContain('No other classes available');
    expect((text().match(/Stone \d+/g) ?? []).length).toBeLessThan(60);
  });
});
