// A guest whose host ended the room is told so, and is not offered a reconnect that cannot work (2026-12-04, seen on the emulator).
jest.mock('expo-router', () => ({
  useRouter: () => ({ push: jest.fn(), back: jest.fn(), replace: jest.fn() }),
  useLocalSearchParams: () => ({}),
}));
jest.mock('react-native-qrcode-svg', () => ({ __esModule: true, default: () => null }));

import React from 'react';
import TestRenderer, { act } from 'react-test-renderer';
import { LiveSessionStatus } from '../LiveSessionStatus';
import { SESSION_ENDED_NOTICE } from '../LiveUi';
import { useSessionRuntime } from '../../../session/runtime';
import type { ViewState } from '../../../session/types';

const view = (ended: boolean) => ({ ended, revision: 3, participants: {}, characters: {}, encounters: {} }) as unknown as ViewState;

async function render(
  status: 'connected' | 'disconnected',
  ended: boolean,
  extra: Partial<ReturnType<typeof useSessionRuntime.getState>> = {},
): Promise<{ ids: string[]; text: string }> {
  useSessionRuntime.setState({
    mode: 'joined',
    status,
    capabilities: ['player'],
    view: view(ended),
    address: '10.0.2.2:7743',
    keyChange: false,
    error: null,
    ...extra,
  });
  let tree!: TestRenderer.ReactTestRenderer;
  await act(async () => {
    tree = TestRenderer.create(<LiveSessionStatus />);
  });
  const ids = tree.root.findAll(n => typeof n.props?.testID === 'string').map(n => n.props.testID as string);
  const text = tree.root
    .findAll(n => typeof n.props?.children === 'string' || Array.isArray(n.props?.children))
    .flatMap(n => [n.props.children].flat())
    .filter(c => typeof c === 'string')
    .join(' ');
  await act(async () => {
    tree.unmount();
  });
  useSessionRuntime.setState({
    mode: 'idle',
    status: 'disconnected',
    capabilities: [],
    view: null,
    address: null,
    participantId: null,
    keyChange: false,
  });
  return { ids, text };
}

describe('the session card of a room the host ended', () => {
  it('says the room ended and offers no reconnect', async () => {
    const { ids, text } = await render('disconnected', true);
    expect(text).toContain(SESSION_ENDED_NOTICE);
    expect(ids).not.toContain('live-reconnect');
    expect(text).not.toContain('Connected to');
  });

  it('still offers a reconnect when the connection was only lost, without claiming to be connected', async () => {
    const { ids, text } = await render('disconnected', false);
    expect(ids).toContain('live-reconnect');
    expect(text).not.toContain(SESSION_ENDED_NOTICE);
    expect(text).not.toContain('Connected to');
  });

  it('says where it is connected while connected', async () => {
    const { text } = await render('connected', false);
    expect(text).toContain('Connected to');
  });
});

// A saved room's view stays in memory while the room's key-change question is open; it is not this room (2026-12-05, log step 190).
const savedRoom = {
  ended: false,
  revision: 9,
  participants: {
    me: { id: 'me', nickname: 'Pat', capabilities: ['player'], connected: true, characterId: 'c1' },
    h: { id: 'h', nickname: 'Old Host', capabilities: ['host', 'dm'], connected: false, characterId: null },
  },
  characters: { me: { participantId: 'me', characterId: 'c1', summary: { name: 'Aria' } } },
  encounters: {},
} as unknown as ViewState;

describe('the session card while the room key question is open', () => {
  it('shows the warning and its buttons only, not the saved room', async () => {
    const { ids, text } = await render('disconnected', false, {
      keyChange: true,
      view: savedRoom,
      participantId: 'me',
      error: 'This room key changed.',
    });
    expect(ids).toContain('live-trust-room');
    expect(ids).toContain('live-leave');
    expect(text).toContain('This room key changed.');
    expect(text).not.toContain('participant');
    expect(text).not.toContain('Playing:');
    expect(text).not.toContain('Host:');
    expect(text).not.toContain('Session revision');
  });
});

describe('the host line on a joined device', () => {
  it('shows the host as connected while this device is connected to it', async () => {
    const { text } = await render('connected', false, { view: savedRoom, participantId: 'me' });
    expect(text).toMatch(/Host:\s+Old Host/);
    expect(text).not.toContain('(disconnected)');
  });
});
