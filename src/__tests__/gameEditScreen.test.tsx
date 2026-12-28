// Decision 6: a person builds a game and its DM side on the phone, sees what players see, and saves it as a "ruleset" record the
// desktop reads (the desktop's plan Task 6b).
const mockParams: { current: Record<string, string> } = { current: {} };
const mockBack = jest.fn();
jest.mock('expo-router', () => ({
  Stack: { Screen: () => null },
  useLocalSearchParams: () => mockParams.current,
  useRouter: () => ({ push: jest.fn(), back: jest.fn() }),
  useNavigation: () => ({ dispatch: jest.fn() }),
}));
jest.mock('expo-router/react-navigation', () => ({ usePreventRemove: () => undefined }));
jest.mock('../hooks/useSafeGoBack', () => ({ useSafeGoBack: () => mockBack }));
jest.mock('../db/contentCacheRepo', () => ({
  ...jest.requireActual('../db/contentCacheRepo'),
  saveHomebrewContentBatch: jest.fn(() => Promise.resolve()),
}));

import React from 'react';
import TestRenderer, { act } from 'react-test-renderer';
import GameEditScreen from '../../app/homebrew/game-edit';
import { useHomebrewStore } from '../store/homebrewStore';
import { d20Template } from '../engine/dmSide';

const texts = (node: unknown): string => {
  const out: string[] = [];
  const walk = (n: unknown) => {
    if (typeof n === 'string') return void out.push(n);
    if (!n || typeof n !== 'object') return;
    if (Array.isArray(n)) return n.forEach(walk);
    ((n as { children?: unknown[] }).children ?? []).forEach(walk);
  };
  walk(node);
  return out.join('');
};
const press = (r: TestRenderer.ReactTestRenderer, pick: (props: Record<string, unknown>) => boolean) =>
  act(async () => {
    await r.root.findAll(n => typeof n.props.onPress === 'function' && pick(n.props))[0].props.onPress();
  });
const type = (r: TestRenderer.ReactTestRenderer, label: string, value: string) =>
  act(async () => {
    r.root.findAll(n => n.props.accessibilityLabel === label && typeof n.props.onChangeText === 'function')[0].props.onChangeText(value);
  });
/** The lines of text inside the element with this testID. */
const linesIn = (r: TestRenderer.ReactTestRenderer, testID: string) =>
  r.root
    .findAll(n => n.props.testID === testID)[0]
    .findAll(n => n.type === ('Text' as never))
    .map(n => ([] as unknown[]).concat(n.props.children).join(''))
    .join('|');

let r!: TestRenderer.ReactTestRenderer;
afterEach(() => act(() => r.unmount()));
beforeEach(() => {
  mockBack.mockReset();
  mockParams.current = {};
  useHomebrewStore.setState({ generic: [] } as never);
});

it('a game made from the d20 template is saved as a ruleset record with a working DM side', async () => {
  await act(async () => {
    r = TestRenderer.create(<GameEditScreen />);
  });
  await type(r, 'Game name', 'Sea Dogs');
  await press(r, p => p.testID === 'game-save');
  expect(mockBack).toHaveBeenCalled();
  expect(useHomebrewStore.getState().generic).toEqual([
    {
      type: 'ruleset',
      id: 'sea_dogs',
      name: 'Sea Dogs',
      record: { id: 'sea_dogs', label: 'Sea Dogs', gameId: 'sea_dogs', dmSide: d20Template() },
    },
  ]);
});

it('the preview shows what players see, live as fields are switched', async () => {
  await act(async () => {
    r = TestRenderer.create(<GameEditScreen />);
  });
  const players = () => linesIn(r, 'game-preview-players');
  expect(players()).toContain('Hit points: healthy');
  expect(players()).not.toContain('Armor class');
  await press(r, p => p.accessibilityLabel === 'Hit points: Hidden');
  expect(players()).not.toContain('Hit points');
  await press(r, p => p.accessibilityLabel === 'Armor class: Shown');
  expect(players()).toContain('Armor class: 10');
});

it("refuses a DM side that cannot be used, in the desktop's words, and saves nothing", async () => {
  await act(async () => {
    r = TestRenderer.create(<GameEditScreen />);
  });
  await type(r, 'Game name', 'Sea Dogs');
  await type(r, 'Initiative die', 'd1');
  expect(texts(r.toJSON())).not.toContain('initiative die must be'); // not before a save is tried
  await press(r, p => p.testID === 'game-save');
  expect(mockBack).not.toHaveBeenCalled();
  expect(useHomebrewStore.getState().generic).toEqual([]);
  expect(texts(r.toJSON())).toContain('ruleset "sea_dogs": the initiative die must be d2 to d100 (/dmSide/initiativeDie).');
});

it('editing a game keeps every member the form does not touch, and a stand-in field can be added', async () => {
  const record = { id: 'sea_dogs', label: 'Sea Dogs', gameId: 'sea_dogs', terminology: { hp: 'Grit' }, dmSide: d20Template() };
  useHomebrewStore.setState({ generic: [{ type: 'ruleset', id: 'sea_dogs', name: 'Sea Dogs', record }] } as never);
  mockParams.current = { id: 'sea_dogs' };
  await act(async () => {
    r = TestRenderer.create(<GameEditScreen />);
  });
  await type(r, 'New stand-in field name', 'Morale');
  await press(r, p => p.testID === 'game-add-field');
  await press(r, p => p.accessibilityLabel === 'Morale: Hidden');
  await press(r, p => p.testID === 'game-save');
  const saved = useHomebrewStore.getState().generic[0].record as typeof record;
  expect(saved.terminology).toEqual({ hp: 'Grit' });
  expect(saved.dmSide.standIn.at(-1)).toEqual({ id: 'morale', label: 'Morale', kind: 'number', constraints: { default: 0 } });
  expect(saved.dmSide.hidden.combatant.at(-1)).toEqual({ field: 'morale', level: 'hidden' });
});
