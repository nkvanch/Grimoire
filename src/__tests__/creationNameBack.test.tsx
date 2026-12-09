// Character Basics, the first creation screen (audit 2026-12-08, finding 2): Back from the hub returns to this same mounted screen.
// It had read the draft once, when it opened and there was none, so a second Continue built an empty character over the draft and
// the race, class and scores chosen so far were gone.
const mockPush = jest.fn();
jest.mock('expo-router', () => ({
  useRouter: () => ({ push: mockPush, back: jest.fn(), replace: jest.fn() }),
  useLocalSearchParams: () => ({}),
}));
jest.mock('../db/customRuleProfileRepo', () => ({
  loadCustomRuleProfiles: () => Promise.resolve([]),
  saveCustomRuleProfile: jest.fn(),
  deleteCustomRuleProfile: jest.fn(),
}));

import React from 'react';
import { TextInput } from 'react-native';
import TestRenderer, { act } from 'react-test-renderer';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import NameScreen from '../../app/creation/name';
import { useCharacterStore } from '../store/characterStore';
import * as draftRepo from '../db/draftRepo';

let renderer: TestRenderer.ReactTestRenderer;

beforeEach(() => {
  jest.spyOn(draftRepo, 'saveDraftState').mockResolvedValue(undefined);
  useCharacterStore.setState({ draft: null });
});
afterEach(() => {
  act(() => {
    renderer.unmount();
  });
  jest.restoreAllMocks();
  useCharacterStore.setState({ draft: null });
});

const pressContinue = () => {
  const btn = renderer.root.findAll(
    n => typeof n.props.onPress === 'function' && n.findAll(c => c.children.includes('Continue')).length > 0,
  )[0];
  act(() => {
    btn.props.onPress();
  });
};
const typeName = (name: string) => {
  const input = renderer.root.findAllByType(TextInput)[0];
  act(() => {
    input.props.onChangeText(name);
  });
};
const draft = () => useCharacterStore.getState().draft!;

describe('Character Basics: Continue after coming back from the hub', () => {
  it('keeps what the later steps put on the draft', async () => {
    await act(async () => {
      renderer = TestRenderer.create(
        <SafeAreaProvider
          initialMetrics={{ frame: { x: 0, y: 0, width: 400, height: 800 }, insets: { top: 0, left: 0, right: 0, bottom: 0 } }}
        >
          <NameScreen />
        </SafeAreaProvider>,
      );
    });
    typeName('Mira');
    pressContinue();
    const firstId = draft().id;

    // what the hub's steps do: choices on the draft, and their own "visited" marks in the notes
    const notes = JSON.parse(draft().notes);
    useCharacterStore.getState().setDraft({
      ...draft(),
      identity: { ...draft().identity, raceId: 'elf', classId: 'wizard' },
      notes: JSON.stringify({ ...notes, rulesVisited: true }),
    });

    // Back, fix a typo in the name, Continue
    typeName('Mirra');
    pressContinue();

    expect(draft().id).toBe(firstId);
    expect(draft().identity).toMatchObject({ name: 'Mirra', raceId: 'elf', classId: 'wizard' });
    expect(JSON.parse(draft().notes)).toMatchObject({ targetLevel: 1, campaign: '', rulesVisited: true });
  });
});
