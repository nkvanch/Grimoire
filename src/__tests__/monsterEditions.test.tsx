// A fight is run by the campaign's rules, so the monsters a DM picks from start on that edition: with both SRD packs installed the
// two lists hold the same names (two Aboleths, two Zombies) with different numbers. The other edition stays one tap away.
jest.mock('expo-router', () => ({
  useRouter: () => ({ push: jest.fn(), back: jest.fn(), replace: jest.fn() }),
  useLocalSearchParams: () => ({}),
}));
jest.mock('../hooks/useSafeGoBack', () => ({ useSafeGoBack: () => () => {} }));

import React from 'react';
import TestRenderer, { act } from 'react-test-renderer';
import { TextInput } from 'react-native';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import MonstersScreen from '../../app/dm/monsters';
import { AddMonsterModal } from '../components/dm/encounterBuilder/AddMonsterModal';
import { useBrowseStateStore } from '../store/browseStateStore';
import { useCampaignStore } from '../store/campaignStore';
import { useHomebrewStore } from '../store/homebrewStore';
import { officialMonsters } from '../content/runtimeRules';

const metrics = { frame: { x: 0, y: 0, width: 400, height: 800 }, insets: { top: 0, left: 0, right: 0, bottom: 0 } };
const campaign = (id: string, rulesetId?: string) => ({ id, name: id, rulesetId }) as never;

let r: TestRenderer.ReactTestRenderer;
const text = () => {
  const walk = (n: unknown): string =>
    typeof n === 'string'
      ? n
      : Array.isArray(n)
        ? n.map(walk).join('|')
        : n && typeof n === 'object'
          ? walk((n as { children?: unknown[] }).children ?? [])
          : '';
  return walk(r.toJSON());
};
const press = (words: string) =>
  act(() => {
    r.root
      .findAll(n => typeof n.props.onPress === 'function' && n.findAll(c => [c.props.children].flat().join('') === words).length > 0)
      .at(-1)!
      .props.onPress();
  });
/** The rows' names that a search for goblins leaves. */
const goblins = () => ['Goblin', 'Goblin Warrior', 'Goblin of Mine'].filter(name => text().split('|').includes(name));

async function show(page: React.ReactElement) {
  await act(async () => {
    r = TestRenderer.create(<SafeAreaProvider initialMetrics={metrics}>{page}</SafeAreaProvider>);
  });
  act(() => {
    r.root.findAllByType(TextInput)[0].props.onChangeText('goblin');
  });
}

beforeEach(() => {
  const own = { ...officialMonsters()[0], id: 'my_goblin', name: 'Goblin of Mine', rulesetId: undefined };
  useHomebrewStore.setState({ monsters: [own] });
});
afterEach(() => {
  act(() => r.unmount());
  useHomebrewStore.setState({ monsters: [] });
  useCampaignStore.setState({ activeCampaign: null });
  useBrowseStateStore.setState({ states: {} });
});

describe('the DM’s monster library', () => {
  const open = (rulesetId?: string, id = 'c1') => {
    useCampaignStore.setState({ activeCampaign: campaign(id, rulesetId) });
    return show(<MonstersScreen />);
  };

  it('lists the monsters of the campaign’s edition, and homebrew of no edition', async () => {
    await open('dnd5e-2024');
    expect(goblins()).toEqual(['Goblin Warrior', 'Goblin of Mine']);
    act(() => r.unmount());
    await open('dnd5e-2014', 'c2');
    expect(goblins()).toEqual(['Goblin', 'Goblin of Mine']);
  });

  it('shows the other edition when its filter is taken off, and says which row is which', async () => {
    await open('dnd5e-2024');
    expect(text()).not.toContain('5e · 2014');
    press('D&D 5e (2024) ×');
    expect(goblins()).toEqual(['Goblin', 'Goblin Warrior', 'Goblin of Mine']);
    expect(text()).toContain('5e · 2014');
    expect(text()).toContain('5.5e · 2024');
  });

  it('starts again on the rules of another campaign', async () => {
    await open('dnd5e-2024');
    press('D&D 5e (2024) ×');
    act(() => r.unmount());
    await open('dnd5e-2024');
    expect(goblins()).toContain('Goblin');
    act(() => r.unmount());
    await open('dnd5e-2024', 'c2');
    expect(goblins()).not.toContain('Goblin');
  });

  it('starts on everything when the campaign has no rules set, or rules no monster is installed for', async () => {
    await open(undefined);
    expect(goblins()).toEqual(['Goblin', 'Goblin Warrior', 'Goblin of Mine']);
    act(() => r.unmount());
    await open('pf2e', 'c2');
    expect(goblins()).toEqual(['Goblin', 'Goblin Warrior', 'Goblin of Mine']);
  });
});

it('the monster picker of a prepared encounter does the same', async () => {
  await show(<AddMonsterModal visible campaign={campaign('c1', 'dnd5e-2024')} onClose={() => {}} onPick={() => {}} />);
  expect(goblins()).toEqual(['Goblin Warrior', 'Goblin of Mine']);
  press('D&D 5e (2014)');
  expect(goblins()).toEqual(['Goblin', 'Goblin of Mine']);
  press('D&D 5e (2014)');
  expect(goblins()).toEqual(['Goblin', 'Goblin Warrior', 'Goblin of Mine']);
  expect(text()).toMatch(/humanoid.*5e · 2014/);
});
