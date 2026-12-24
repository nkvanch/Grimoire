// Home's Roll Dice opens the same roller as the sheet's dice button (audit of 2026-12-24, 16): its own copy had no advantage, and its rolls
// were in no history.
jest.mock('expo-router', () => ({
  useRouter: () => ({ push: jest.fn(), back: jest.fn(), replace: jest.fn() }),
  useLocalSearchParams: () => ({}),
}));

jest.mock('../store/lastCharacterStore', () => {
  const state = { lastCharacterId: null, load: () => Promise.resolve() };
  return { useLastCharacterStore: Object.assign((pick: (s: typeof state) => unknown) => pick(state), { getState: () => state }) };
});
jest.mock('../db/campaignRepo', () => ({ ...jest.requireActual('../db/campaignRepo'), loadAllCampaigns: () => Promise.resolve([]) }));

import React from 'react';
import TestRenderer, { act } from 'react-test-renderer';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import HomeScreen from '../../app/(tabs)/index';
import { useDiceLogStore } from '../store/diceLogStore';

it('rolls with advantage and keeps the roll in the shared history', async () => {
  useDiceLogStore.setState({ history: [] });
  let r!: TestRenderer.ReactTestRenderer;
  await act(async () => {
    r = TestRenderer.create(
      <SafeAreaProvider
        initialMetrics={{ frame: { x: 0, y: 0, width: 400, height: 800 }, insets: { top: 0, left: 0, right: 0, bottom: 0 } }}
      >
        <HomeScreen />
      </SafeAreaProvider>,
    );
  });
  const press = (pick: (p: Record<string, unknown>) => boolean) => {
    void act(() => r.root.findAll(x => typeof x.props.onPress === 'function' && pick(x.props))[0].props.onPress());
  };
  press(p => p.testID === 'home-dice-roller');
  press(p => p.testID === 'dice-roll');
  expect(useDiceLogStore.getState().history).toHaveLength(1);
  const labels = r.root.findAll(x => typeof x.props.children === 'string').map(x => x.props.children as string);
  expect(labels).toContain('▲ Advantage');
  act(() => r.unmount());
});
