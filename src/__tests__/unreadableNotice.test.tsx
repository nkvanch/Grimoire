// What a list says about the saved things it could not open (audit of 2026-12-24, 12), and that the lists of campaigns and fights say it.
jest.mock('expo-router', () => ({
  useRouter: () => ({ push: jest.fn(), back: jest.fn(), replace: jest.fn() }),
  useLocalSearchParams: () => ({}),
}));

import React from 'react';
import TestRenderer, { act } from 'react-test-renderer';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import { UnreadableNotice } from '../components/UnreadableNotice';
import { NoCampaignView } from '../components/campaign/NoCampaignView';
import EncounterLibraryScreen from '../../app/dm/encounters';
import { useCampaignStore } from '../store/campaignStore';
import { useEncounterStore } from '../store/encounterStore';

function textOf(screen: React.ReactElement): string {
  let r!: TestRenderer.ReactTestRenderer;
  act(() => {
    r = TestRenderer.create(
      <SafeAreaProvider
        initialMetrics={{ frame: { x: 0, y: 0, width: 400, height: 800 }, insets: { top: 0, left: 0, right: 0, bottom: 0 } }}
      >
        {screen}
      </SafeAreaProvider>,
    );
  });
  const out: string[] = [];
  const walk = (x: unknown) => {
    if (typeof x === 'string') out.push(x);
    else if (Array.isArray(x)) x.forEach(walk);
    else if (x && typeof x === 'object') ((x as { children?: unknown[] }).children ?? []).forEach(walk);
  };
  walk(r.toJSON());
  act(() => r.unmount());
  return out.join(' | ');
}

afterEach(() => {
  useCampaignStore.setState({ unreadable: 0 });
  useEncounterStore.setState({ unreadable: 0 });
});

it('counts them, says when none could be read, and is silent when all is well', () => {
  expect(textOf(<UnreadableNotice unreadable={1} what="campaign" />)).toContain(
    '1 campaign could not be opened. It is still saved on this device.',
  );
  expect(textOf(<UnreadableNotice unreadable={2} what="campaign" />)).toContain(
    '2 campaigns could not be opened. They are still saved on this device.',
  );
  expect(textOf(<UnreadableNotice unreadable="all" what="campaign" />)).toContain('Your campaigns could not be read');
  expect(textOf(<UnreadableNotice unreadable={0} what="campaign" />)).toBe('');
});

it('the campaigns page and the list of prepared fights show it', () => {
  useCampaignStore.setState({ unreadable: 'all' });
  useEncounterStore.setState({ unreadable: 1 });
  const none = () => {};
  expect(textOf(<NoCampaignView nickname="" onNicknameChange={none} onCreate={none} onOpenExisting={none} onJoinLive={none} />)).toContain(
    'Your campaigns could not be read',
  );
  expect(textOf(<EncounterLibraryScreen />)).toContain('1 prepared fight could not be opened');
});
