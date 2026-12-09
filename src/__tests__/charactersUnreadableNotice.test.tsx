// The Characters tab says how many saved characters could not be opened (audit 2026-12-08, finding 1): before, they were
// simply absent and the tab could read "No characters yet" over a full database.
jest.mock('expo-router', () => ({
  useRouter: () => ({ push: jest.fn(), back: jest.fn(), replace: jest.fn() }),
  useLocalSearchParams: () => ({}),
}));

import React from 'react';
import TestRenderer, { act } from 'react-test-renderer';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import CharactersScreen from '../../app/(tabs)/characters';
import { useCharacterStore } from '../store/characterStore';
import { makeEmptyEntity } from '../engine/defaults';
import * as entityRepo from '../db/entityRepo';

let renderer: TestRenderer.ReactTestRenderer;

async function show() {
  await act(async () => {
    renderer = TestRenderer.create(
      <SafeAreaProvider
        initialMetrics={{ frame: { x: 0, y: 0, width: 400, height: 800 }, insets: { top: 0, left: 0, right: 0, bottom: 0 } }}
      >
        <CharactersScreen />
      </SafeAreaProvider>,
    );
  });
  // every string on the screen (the tree itself holds props that cannot be turned into JSON)
  const out: string[] = [];
  const walk = (n: unknown) => {
    if (typeof n === 'string') {
      out.push(n);
      return;
    }
    if (Array.isArray(n)) {
      n.forEach(walk);
      return;
    }
    if (n && typeof n === 'object') ((n as { children?: unknown[] }).children ?? []).forEach(walk);
  };
  walk(renderer.toJSON());
  return out.join(' | ');
}

beforeEach(() => {
  jest.spyOn(entityRepo, 'loadAllEntityMeta').mockResolvedValue([]);
});
afterEach(() => {
  act(() => {
    renderer.unmount();
  });
  jest.restoreAllMocks();
  useCharacterStore.setState({ characters: [], unreadableCharacters: 0 });
});

describe('Characters tab: characters that could not be opened', () => {
  it('says so above an empty list', async () => {
    useCharacterStore.setState({ characters: [], unreadableCharacters: 2, isLoading: false });
    const text = await show();
    expect(text).toContain('2 characters could not be opened. They are still saved on this device.');
  });

  it('says so above the characters that did open', async () => {
    const mira = makeEmptyEntity('mira', 'character');
    useCharacterStore.setState({
      characters: [{ ...mira, identity: { ...mira.identity, name: 'Mira' } }],
      unreadableCharacters: 1,
      isLoading: false,
    });
    const text = await show();
    expect(text).toContain('1 character could not be opened. It is still saved on this device.');
    expect(text).toContain('Mira');
  });

  it('says nothing when every character opened', async () => {
    useCharacterStore.setState({ characters: [], unreadableCharacters: 0, isLoading: false });
    expect(await show()).not.toContain('could not be opened');
  });
});
