// Found 2026-12-08, fixed 2026-12-09: the house-rule screen called "half your level" the book for Hit Dice on a long rest, and showed
// it selected, but the 2024 book restores all of them (longRestRestoresAllHitDice), so a 2024 character saw the wrong book.
let mockParams: Record<string, string> = {};
jest.mock('expo-router', () => ({
  useRouter: () => ({ push: jest.fn(), back: jest.fn(), replace: jest.fn() }),
  useLocalSearchParams: () => mockParams,
}));
jest.mock('../hooks/useSafeGoBack', () => ({ useSafeGoBack: () => () => {} }));

import React from 'react';
import TestRenderer, { act, type ReactTestInstance } from 'react-test-renderer';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import { Text } from 'react-native';
import CreationRulesScreen from '../../app/creation/rules';
import { useCharacterStore } from '../store/characterStore';
import { makeEmptyEntity, DEFAULT_RULES } from '../engine/defaults';
import type { RulesetId } from '../engine/types';

const metrics = { frame: { x: 0, y: 0, width: 400, height: 800 }, insets: { top: 0, left: 0, right: 0, bottom: 0 } };
let r: TestRenderer.ReactTestRenderer;
afterEach(() => {
  mockParams = {};
  act(() => r.unmount());
  useCharacterStore.setState({ draft: null, rules: DEFAULT_RULES });
});

const textNode = (label: string): ReactTestInstance | undefined => r.root.findAll(n => n.type === Text && n.props.children === label)[0];
const selected = (label: string) => {
  const style = textNode(label)?.props.style as unknown[];
  return Boolean(style?.[1]);
};

async function openResting(rulesetId: RulesetId | null) {
  useCharacterStore.setState({ draft: rulesetId ? { ...makeEmptyEntity('draft'), rulesetId } : null, rules: DEFAULT_RULES });
  await act(async () => {
    r = TestRenderer.create(
      <SafeAreaProvider initialMetrics={metrics}>
        <CreationRulesScreen />
      </SafeAreaProvider>,
    );
  });
  let header: ReactTestInstance | null = textNode('RESTING') ?? null;
  while (header && typeof header.props.onPress !== 'function') header = header.parent;
  await act(async () => header!.props.onPress());
}

it('2024: the book restores all Hit Dice, and that side is selected', async () => {
  await openResting('dnd5e-2024' as RulesetId);
  expect(textNode('Half level (book)')).toBeUndefined();
  expect(textNode('All Hit Dice (book)')).toBeDefined();
  expect(selected('All Hit Dice (book)')).toBe(true);
  expect(selected('Half level')).toBe(false);
});

it('2014: the book restores half your level, and that side is selected', async () => {
  await openResting('dnd5e-2014' as RulesetId);
  expect(textNode('Half level (book)')).toBeDefined();
  expect(selected('Half level (book)')).toBe(true);
  expect(selected('All Hit Dice')).toBe(false);
});

// Found on the emulator: Character Basics opens this screen before Continue saves the picked rules to a draft, so it passes them along.
it('a new character: the rules picked on Character Basics, passed to the screen, decide the book', async () => {
  mockParams = { rulesetId: 'dnd5e-2024' };
  await openResting(null);
  expect(textNode('All Hit Dice (book)')).toBeDefined();
  expect(selected('All Hit Dice (book)')).toBe(true);
});
