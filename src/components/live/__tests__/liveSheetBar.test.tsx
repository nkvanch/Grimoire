// A live player plays from their own sheet: a live bar, and a pop-up for each DM request (2026-12-05 design, goal 1).
const mockPush = jest.fn();
const mockRespond = jest.fn();
let mockFocused = true;
jest.mock('expo-router', () => ({
  useRouter: () => ({ push: mockPush, back: jest.fn(), replace: jest.fn() }),
  useLocalSearchParams: () => ({}),
  // runs the effect only while "the sheet is the screen in front"
  useFocusEffect: (cb: () => void | (() => void)) => require('react').useEffect(() => (mockFocused ? cb() : undefined), [cb]),
}));
jest.mock('../../../store/sessionRuntime', () => ({ getSessionRuntime: () => ({ currentPeer: { respond: mockRespond } }) }));

import React from 'react';
import TestRenderer, { act } from 'react-test-renderer';
import { LiveSheetBar } from '../LiveSheetBar';
import { useSessionRuntime } from '../../../session/runtime';
import { emptyLiveState, ChangeRequest } from '../../../session/types';

const request = (id: string, label: string): ChangeRequest =>
  ({
    id,
    requesterId: 'dm',
    targetId: 'me',
    characterId: 'c1',
    label,
    baseRevision: 1,
    original: [{ kind: 'hp', delta: -5 }],
    status: 'PENDING',
    staleAgainst: null,
  }) as unknown as ChangeRequest;

function setLive(opts: { status?: 'connected' | 'disconnected'; ended?: boolean; requests?: ChangeRequest[] } = {}) {
  const view = emptyLiveState('s1');
  view.ended = !!opts.ended;
  view.participants.me = { id: 'me', nickname: 'Pat', capabilities: ['player'], connected: true, characterId: 'c1' };
  for (const r of opts.requests ?? []) view.requests[r.id] = r;
  useSessionRuntime.setState({
    mode: 'joined',
    status: opts.status ?? 'connected',
    capabilities: ['player'],
    participantId: 'me',
    view,
    address: '10.0.2.2:7743',
    roomCode: null,
    keyChange: false,
    error: null,
  });
}

let mounted: TestRenderer.ReactTestRenderer | null = null;

async function render(characterId: string) {
  let tree!: TestRenderer.ReactTestRenderer;
  await act(async () => {
    tree = TestRenderer.create(<LiveSheetBar characterId={characterId} />);
  });
  mounted = tree;
  const ids = () => tree.root.findAll(n => typeof n.props?.testID === 'string').map(n => n.props.testID as string);
  const text = () =>
    tree.root
      .findAll(n => typeof n.props?.children === 'string' || Array.isArray(n.props?.children))
      .flatMap(n => [n.props.children].flat())
      .filter(c => typeof c === 'string' || typeof c === 'number')
      .join('');
  const press = async (testID: string) => {
    await act(async () => {
      tree.root.find(n => n.props?.testID === testID && typeof n.props?.onPress === 'function').props.onPress();
    });
  };
  const disabled = (testID: string) => !!tree.root.find(n => n.props?.testID === testID && 'disabled' in n.props).props.disabled;
  return { tree, ids, text, press, disabled };
}

afterEach(async () => {
  await act(async () => mounted?.unmount());
  mounted = null;
  useSessionRuntime.setState({ mode: 'idle', status: 'disconnected', capabilities: [], participantId: null, view: null, address: null });
  mockPush.mockClear();
  mockFocused = true;
  mockRespond.mockClear();
});

describe('the live bar on the sheet', () => {
  it('stays off the sheet of a character this device does not play', async () => {
    setLive({ requests: [request('r1', 'Fireball')] });
    const { ids } = await render('other');
    expect(ids()).not.toContain('live-sheet-bar');
    expect(ids()).not.toContain('live-sheet-request');
  });

  it('stays off when no session is open', async () => {
    const { ids } = await render('c1');
    expect(ids()).not.toContain('live-sheet-bar');
  });

  it('shows the room, the connection and the waiting requests, and opens the Table screen', async () => {
    setLive({ requests: [request('r1', 'Fireball')] });
    const { ids, text, press } = await render('c1');
    expect(ids()).toContain('live-sheet-bar');
    expect(text()).toContain('connected');
    expect(text()).toContain('1 DM request');
    await press('live-sheet-bar');
    expect(mockPush).toHaveBeenCalledWith('/live/player');
  });

  it('pops a DM request up over the sheet, and Accept sends the answer', async () => {
    setLive({ requests: [request('r1', 'Fireball')] });
    const { ids, press } = await render('c1');
    expect(ids()).toContain('live-sheet-request');
    expect(ids()).toContain('player-request-Fireball');
    await press('player-accept-Fireball');
    expect(mockRespond).toHaveBeenCalledWith('r1', 'accept', {});
  });

  it('labels the amount of a damage request as an HP change, not "Heal" (seen on the emulator, 2026-12-06)', async () => {
    setLive({ requests: [request('r1', 'Fireball')] });
    const { text, press } = await render('c1');
    await press('player-modify-Fireball');
    expect(text()).toContain('HP change (minus is damage)');
    expect(text()).not.toContain('Heal');
  });

  it('cannot answer while offline', async () => {
    setLive({ status: 'disconnected', requests: [request('r1', 'Fireball')] });
    const { text, disabled } = await render('c1');
    expect(text()).toContain('offline');
    expect(disabled('player-accept-Fireball')).toBe(true);
  });

  it('Decide later moves on to the next request, and the bar still counts both', async () => {
    setLive({ requests: [request('r1', 'Fireball'), request('r2', 'Bless')] });
    const { ids, text, press } = await render('c1');
    expect(ids()).toContain('player-request-Fireball');
    await press('live-sheet-later');
    expect(ids()).not.toContain('player-request-Fireball');
    expect(ids()).toContain('player-request-Bless');
    expect(text()).toContain('2 DM requests');
  });

  it('pops nothing up while another screen is in front of the sheet (a native pop-up would show over it)', async () => {
    mockFocused = false;
    setLive({ requests: [request('r1', 'Fireball')] });
    const { ids } = await render('c1');
    expect(ids()).toContain('live-sheet-bar');
    expect(ids()).not.toContain('live-sheet-request');
  });

  it('a room that ended says so and pops nothing up', async () => {
    setLive({ status: 'disconnected', ended: true, requests: [request('r1', 'Fireball')] });
    const { ids, text } = await render('c1');
    expect(text()).toContain('session ended');
    expect(ids()).not.toContain('live-sheet-request');
  });
});
