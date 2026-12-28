// Every page where a homebrew entry is read says where it comes from and opens that page (asked for 2026-12-26: "They should have
// links going on their full description pages"). Before, only the Homebrew library did, while the race page of an imported race
// said "its traits are on the linked page" and showed no link.
let mockParams: Record<string, string> = {};
jest.mock('expo-router', () => ({
  useRouter: () => ({ push: jest.fn(), back: jest.fn(), replace: jest.fn() }),
  useLocalSearchParams: () => mockParams,
}));
jest.mock('../hooks/useSafeGoBack', () => ({ useSafeGoBack: () => () => {} }));

import React from 'react';
import TestRenderer, { act } from 'react-test-renderer';
import { Alert, Linking } from 'react-native';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import RaceDetailScreen from '../../app/creation/race-detail';
import ClassDetailScreen from '../../app/creation/class-detail';
import MonstersScreen from '../../app/dm/monsters';
import { BackgroundDetail } from '../components/creation/background/BackgroundDetail';
import { FeatRow } from '../components/asiFeatPicker/FeatRow';
import { ItemRow } from '../components/sheet/ItemRow';
import { SourceLine } from '../components/SourceLine';
import { useCharacterStore } from '../store/characterStore';
import { useHomebrewStore } from '../store/homebrewStore';
import { useBrowseStateStore } from '../store/browseStateStore';
import { makeEmptyEntity, DEFAULT_RULES } from '../engine/defaults';

const link = 'https://example.org/wiki/Stoneling_(5e)';
const origin = { name: 'A Wiki', link };
const base = { id: 'stoneling', name: 'Stoneling', description: 'Made of stone.', features: [], origin };
const metrics = { frame: { x: 0, y: 0, width: 400, height: 800 }, insets: { top: 0, left: 0, right: 0, bottom: 0 } };

let r: TestRenderer.ReactTestRenderer;
async function show(page: React.ReactElement) {
  await act(async () => {
    r = TestRenderer.create(<SafeAreaProvider initialMetrics={metrics}>{page}</SafeAreaProvider>);
  });
}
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
const links = () => r.root.findAll(n => n.props.accessibilityRole === 'link' && typeof n.props.onPress === 'function', { deep: false });
const press = (words: string) =>
  act(() => {
    r.root
      .findAll(n => typeof n.props.onPress === 'function' && n.findAll(c => c.props.children === words).length > 0)
      .at(-1)!
      .props.onPress();
  });

let open: jest.SpyInstance;
beforeEach(() => {
  mockParams = { id: 'stoneling' };
  open = jest.spyOn(Linking, 'openURL').mockResolvedValue(true);
  useCharacterStore.setState({ draft: makeEmptyEntity('draft'), rules: DEFAULT_RULES });
});
afterEach(() => {
  act(() => r.unmount());
  open.mockRestore();
  useCharacterStore.setState({ draft: null });
  useHomebrewStore.setState({ races: [], classes: [], backgrounds: [], monsters: [] });
});

function expectSource() {
  expect(text()).toContain('Source: A Wiki');
  expect(links()).toHaveLength(1);
  act(() => void links()[0].props.onPress());
  expect(open).toHaveBeenCalledWith(link);
}

describe('the source line', () => {
  it('says when the page could not be opened', async () => {
    const said = jest.spyOn(Alert, 'alert').mockImplementation(() => undefined);
    open.mockRejectedValue(new Error('no browser'));
    await show(<SourceLine item={base} />);
    await act(async () => links()[0].props.onPress());
    expect(said).toHaveBeenCalledWith('Could not open the page', 'no browser', undefined);
    said.mockRestore();
  });

  it('is only words when the creator gave no web address, and nothing without a source', async () => {
    await show(<SourceLine item={{ origin: { name: 'A Book', link: 'file:///secret' } }} />);
    expect(text()).toBe('Source: A Book');
    expect(links()).toHaveLength(0);
    act(() => r.unmount());
    await show(<SourceLine item={{ id: 'x' }} />);
    expect(text()).toBe('');
  });
});

describe('the pages where an entry is read', () => {
  it('race', async () => {
    useHomebrewStore.setState({ races: [base] as never });
    await show(<RaceDetailScreen />);
    expect(text()).toContain('Made of stone.');
    expectSource();
  });

  it('class', async () => {
    useHomebrewStore.setState({ classes: [{ ...base, hitDie: 8 }] as never });
    await show(<ClassDetailScreen />);
    expect(text()).toContain('Made of stone.');
    expectSource();
  });

  it('background', async () => {
    useHomebrewStore.setState({ backgrounds: [base] as never });
    await show(<BackgroundDetail id="stoneling" />);
    expectSource();
  });

  it('feat, when it is picked', async () => {
    const entity = makeEmptyEntity('a');
    const none = () => undefined;
    await show(
      <FeatRow
        f={base as never}
        selected
        prereq={undefined}
        homebrewFeatIds={new Set(['stoneling'])}
        entity={entity}
        featAbility={null}
        setFeatAbility={none}
        featSkills={{}}
        setFeatSkills={none}
        effectiveStats={entity.stats}
        maxScore={20}
        canApply={() => true}
        onFeatTap={none}
        commitFeat={none}
      />,
    );
    expectSource();
  });

  it('item on the sheet, when it is opened', async () => {
    const item = {
      ...base,
      weight: 1,
      cost: '',
      properties: [],
      features: [{ id: 'f', name: 'Stoneling', description: 'Made of stone.', effects: [] }],
    };
    const none = () => undefined;
    await show(
      <ItemRow
        instance={{ id: 'i', itemId: 'stoneling', quantity: 1 } as never}
        equipped={false}
        allItems={[item as never]}
        onToggle={none}
        onRemove={none}
      />,
    );
    expect(links()).toHaveLength(0);
    press('Stoneling');
    expectSource();
  });

  it('monster, with the saving throws and skills its stat block has', async () => {
    const monster = {
      ...base,
      cr: 10,
      size: 'large',
      type: 'elemental',
      alignment: 'neutral',
      stats: { str: 21, dex: 9, con: 15, int: 18, wis: 15, cha: 18 },
      hp: { dice: '18d10+36', average: 135 },
      ac: { value: 17, source: '' },
      speed: 10,
      savingThrows: ['con', 'int'],
      skills: { history: 12, sleight_of_hand: -1 },
      senses: [],
      languages: [],
    };
    useHomebrewStore.setState({ monsters: [monster] as never });
    useBrowseStateStore.getState().setBrowseState('monster_library', { search: 'stoneling' });
    await show(<MonstersScreen />);
    press('Stoneling');
    expect(text()).toContain('Saving throws: CON +6, INT +8');
    expect(text()).toContain('Skills: History +12, Sleight of Hand -1');
    expect(text()).not.toContain('()'); // an armor class whose source nobody gave
    expectSource();
  });
});
