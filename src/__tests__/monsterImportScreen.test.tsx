// Monsters out of a pasted text or a file, by the page itself: what it finds, what it says, and what is saved.
const mockReplace = jest.fn();
const mockPick = jest.fn();
jest.mock('expo-router', () => ({ useRouter: () => ({ replace: mockReplace }), useNavigation: () => ({ dispatch: jest.fn() }) }));
jest.mock('expo-router/react-navigation', () => ({ usePreventRemove: () => undefined }));
const mockBack = jest.fn();
jest.mock('../hooks/useSafeGoBack', () => ({ useSafeGoBack: () => mockBack }));
jest.mock('../io/monsterFile', () => ({ pickMonsterFile: (progress: unknown, stopped: unknown) => mockPick(progress, stopped) }));
jest.mock('../db/contentCacheRepo', () => ({
  ...jest.requireActual('../db/contentCacheRepo'),
  saveHomebrewContentBatch: jest.fn(() => Promise.resolve()),
}));

import React from 'react';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import TestRenderer, { act } from 'react-test-renderer';
import MonsterImportScreen from '../../app/homebrew/monster-import';
import { spawnMonster } from '../engine/monsterFactory';
import { useHomebrewStore } from '../store/homebrewStore';

const BLOCK = `Mire Stalker
Large monstrosity, unaligned
Armor Class 14 (natural armor)
Hit Points 45 (6d10 + 12)
Speed 30 ft.
STR DEX CON INT WIS CHA
16 (+3) 12 (+1) 14 (+2) 3 (-4) 12 (+1) 6 (-2)
Senses passive Perception 11
Languages -
Challenge 2 (450 XP)
Actions
Bite. Melee Weapon Attack: +5 to hit, reach 5 ft., one target. Hit: 8 (1d10 + 3) piercing damage.`;
const TWO = `${BLOCK}\n${BLOCK.replace('Mire Stalker', 'Bog Stalker').replace('45 (6d10', '99 (6d10')}`;

let r: TestRenderer.ReactTestRenderer;
const metrics = { frame: { x: 0, y: 0, width: 360, height: 800 }, insets: { top: 0, left: 0, right: 0, bottom: 0 } };
beforeEach(async () => {
  jest.clearAllMocks();
  useHomebrewStore.setState({ monsters: [] });
  await act(async () => {
    r = TestRenderer.create(
      <SafeAreaProvider initialMetrics={metrics}>
        <MonsterImportScreen />
      </SafeAreaProvider>,
    );
  });
});
afterEach(() => act(() => r.unmount()));
const says = () =>
  r.root
    .findAll(t => (t.type as unknown) === 'Text')
    .map(t =>
      [t.props.children]
        .flat(9)
        .filter(c => typeof c === 'string' || typeof c === 'number')
        .join(''),
    )
    .join('\n');
const by = (id: string) => r.root.findAll(n => n.props.testID === id)[0];
const paste = (text: string) => act(async () => by('monster-text').props.onChangeText(text));
const add = () => act(async () => by('monster-add').props.onPress());
const own = () => useHomebrewStore.getState().monsters;

it('one pasted monster is saved as the person’s own, stands in a fight and opens in the builder', async () => {
  await paste(BLOCK);
  expect(says()).toContain('Large monstrosity, CR 2, armor class 14, 45 hit points, 1 trait');
  await add();
  expect(own().map(m => [m.id, m.name, m.srd])).toEqual([['mire_stalker', 'Mire Stalker', undefined]]);
  expect(mockReplace).toHaveBeenCalledWith('/homebrew/monster-builder?editId=mire_stalker');
  expect(spawnMonster(own()[0]).resources.hp.maximum).toBe(45);
});

it('of several, what is not wanted is left out, and what does not fit is said', async () => {
  await paste(TWO);
  expect(says()).toContain('Check: 6d10+12 averages 45 hit points, the block says 99.');
  await act(async () =>
    r.root.findAll(n => n.props.accessibilityRole === 'checkbox' && typeof n.props.onPress === 'function')[0].props.onPress(),
  );
  await add();
  expect(own().map(m => m.name)).toEqual(['Bog Stalker']);
});

it('a file’s monsters name the file as their source', async () => {
  mockPick.mockResolvedValue({ title: 'Swamp book', text: TWO });
  await act(async () => by('monster-open').props.onPress());
  await add();
  expect(own().map(m => [m.name, m.origin])).toEqual([
    ['Mire Stalker', { name: 'Swamp book' }],
    ['Bog Stalker', { name: 'Swamp book' }],
  ]);
  expect(mockBack).toHaveBeenCalled();
});

it('a book is read with its page shown, and can be stopped', async () => {
  let stopped = () => false;
  let finish: (file: null) => void = () => undefined;
  mockPick.mockImplementation((progress: (page: number, pages: number) => void, isStopped: () => boolean) => {
    progress(40, 318);
    stopped = isStopped;
    return new Promise(resolve => (finish = resolve));
  });
  await act(async () => by('monster-open').props.onPress());
  expect(says()).toContain('Reading page 40 of 318');
  expect(stopped()).toBe(false);
  await act(async () => by('monster-stop').props.onPress());
  expect(stopped()).toBe(true);
  await act(async () => finish(null));
  expect(says()).not.toContain('Reading page');
});

it('of a book’s many monsters, all can be left out and one taken', async () => {
  await paste(TWO);
  await act(async () => by('monster-all').props.onPress());
  expect(by('monster-add').props.disabled).toBe(true);
  await act(async () =>
    r.root.findAll(n => n.props.accessibilityRole === 'checkbox' && typeof n.props.onPress === 'function')[0].props.onPress(),
  );
  await add();
  expect(own().map(m => m.name)).toEqual(['Mire Stalker']);
});

it('a file of data without a monster says which are read', async () => {
  await paste('{"spells": []}');
  expect(says()).toContain('This file holds no monster');
});

it('a text without a monster says what is needed', async () => {
  await paste('The mire is wide and cold.');
  expect(says()).toContain('No stat block found.');
  expect(by('monster-add').props.disabled).toBe(true);
});
